"""Replay an evidence-bearing batch and prepare noncanonical editorial candidates.

No network execution, claim creation, release writes, or semantic uniqueness claim.
"""
import argparse
import json
import re
from collections import defaultdict
from pathlib import Path

from pipelines.article_catalog import ROOT, iter_catalog
from pipelines.discovery_pilot import source_key
from pipelines.h3_external_discovery import report as external_report
from pipelines.h3_growth_cycle import historical_report as cycle_report, record, normalized
from pipelines.h3_growth import digest

MANIFEST = Path(__file__).resolve().parents[1] / "data/discovery/h3-batch-kut-sediment.v1.json"


def tokens(text):
    return re.findall(r"[^\W_]+", normalized(text), flags=re.UNICODE)


def has_phrase(text, phrase):
    a, b = tokens(text), tokens(phrase)
    return bool(b) and any(a[i:i+len(b)] == b for i in range(len(a)-len(b)+1))


def catalog_index(root):
    articles, links = {}, defaultdict(set)
    for _, data, rows in iter_catalog(root):
        for a in rows:
            articles[a["id"]] = a
            for k in a["sources"]:
                links[source_key(data["sources"][k][1])].add(a["id"])
    return articles, links


def compare(run, articles, links):
    # Whole token-sequence match; lexical triage only, never a uniqueness verdict.
    aliases = run["place_aliases"]
    text = " ".join([run["title"], *[s["text"] for s in run["sections"]]])
    query = set(tokens(text))
    matches = []
    for ident, a in articles.items():
        heading = " ".join([a["title"],a.get("subtitle",""),a.get("keywords","")])
        body = " ".join([heading,a.get("summary",""),*[s["text"] for s in a["sections"]]])
        found = [alias for alias in aliases if has_phrase(body,alias)]
        if found:
            terms = set(tokens(body))
            score = len(query & terms)/len(query | terms) if query | terms else 0
            matches.append({"article_id":ident,"matched_aliases":found,
                            "heading_match":any(has_phrase(heading,x) for x in found),
                            "token_jaccard":round(score,6)})
    return {"catalog_articles_compared":len(articles),
            "alias_matches":sorted(matches,key=lambda x:(not x["heading_match"],-x["token_jaccard"],x["article_id"])),
            "source_url_matches":{s["id"]:sorted(links.get(source_key(s["url"]),set())) for s in run["sources"]},
            "semantic_novelty":"not_assessed","identity_decision":None}


def validate_run(run):
    if (run["local_presence_asserted"] is not False or run["temporal_extent_asserted"] is not False
        or run["publication_decision"] is not None or not run["queries"] or not run["sources"]
        or not run["sections"] or not run["scope_note"].strip() or not run["comparison_note"].strip()
        or not run["title"].strip() or not run["place_aliases"]
        or any(not isinstance(a,str) or not tokens(a) for a in run["place_aliases"])):
        raise ValueError("invalid candidate scope or content")
    source_ids, urls = set(), set()
    for s in run["sources"]:
        url = source_key(s["url"])
        if (s["id"] in source_ids or url in urls or not s["id"].strip()
            or not all(s[k].strip() for k in ("title","locator","access"))
            or s["access"] not in {"readable_abstract","readable_institutional_report"}):
            raise ValueError("duplicate or incomplete source")
        source_ids.add(s["id"])
        urls.add(url)
    titles, used = set(), set()
    for section in run["sections"]:
        if (not section["title"].strip() or section["title"] in titles or not section["text"].strip()
            or not section["source_ids"] or not set(section["source_ids"])<=source_ids):
            raise ValueError("invalid candidate section")
        titles.add(section["title"])
        used.update(section["source_ids"])
    if used != source_ids:
        raise ValueError("unused source")


def replay(root=ROOT, path=MANIFEST):
    batch = json.loads(Path(path).read_bytes())
    if (batch["version"]!="h3-discovery-batch-v1" or batch["scope"]!="regional"
        or not batch["runs"] or not batch["batch_id"].strip() or not batch["date"].strip()):
        raise ValueError("invalid batch")
    cycle = cycle_report(root)
    ext = external_report(root)
    articles, links = catalog_index(root)
    history = list(cycle["history"])
    prior_runs = {r["run_id"] for r in history}
    addressed = {r["original_task_id"] for r in history}
    selected = {r["plan"]["task_id"] for r in cycle["selected"]}
    original_gaps = {r["original_task_id"]:r for r in cycle["original_gaps"]}
    known_queries = {normalized(q) for r in history for q in r["queries"]}
    results = []
    for run in batch["runs"]:
        validate_run(run)
        if run["run_id"] in prior_runs:
            raise ValueError("duplicate run identity")
        prior_runs.add(run["run_id"])
        q = {normalized(s) for s in run["queries"]}
        if not all(q) or len(q)!=len(run["queries"]) or q & known_queries:
            raise ValueError("duplicate batch query text")
        known_queries.update(q)
        original = run["original_task_id"]
        if original_gaps[original]["definition_id"] != run["definition_id"]:
            raise ValueError("definition mismatch")
        pending = next(t for t in ext["deferred_tasks"] if t["original_task_id"]==original)
        ref = next(r for r in pending["assessments"] if r["key"]==run["reference_key"])
        if run["intent"]=="priority_gap" and original not in addressed:
            if run["binding_policy"]!="bind_only_if_eligible_otherwise_unlinked_context":
                raise ValueError("unexpected binding policy")
        elif run["intent"]=="explicit_followup" and original in addressed and run["followup_reason"].strip():
            if run["binding_policy"]!="require_eligible":
                raise ValueError("unexpected followup binding policy")
        else:
            raise ValueError("invalid research intent")
        plan = None
        if ref["eligible_search_hint"]:
            plan = next(p for p in pending["regional_plans"]
                        if p["place_terms"]==[ref["label_ar"],ref["name"]])
            binding = "selected_plan" if plan["task_id"] in selected else "eligible_regional_context"
            if run["intent"]=="explicit_followup":
                binding = "explicit_followup"
            record(history,original,plan,run["run_id"],batch["date"],run["queries"],"editorial_draft_candidate")
        else:
            if run["binding_policy"]=="require_eligible":
                raise ValueError("required geographic binding not eligible")
            binding = "unlinked_regional_context"
        # Candidate identity is a content fingerprint, not a canonical Work ID.
        draft = {"title":run["title"],"sections":run["sections"],"sources":run["sources"],
                 "publication_decision":None,"canonical_article_id":None}
        if run["intent"]=="explicit_followup":
            old = cycle["coastal_observation"]
            old_sources = [{**s,"id":"prior_coast_"+str(i+1)} for i,s in enumerate(old["sources"])]
            draft = {**draft,"sections":[{"title":"دوران المياه والخلط","text":old["observation"],
                         "source_ids":[s["id"] for s in old_sources]},*draft["sections"]],
                     "sources":[*old_sources,*draft["sources"]],"prior_observation_run_id":old["run_id"]}
        candidate = compare({**run,"sections":draft["sections"],"sources":draft["sources"]},articles,links)
        results.append({"run_id":run["run_id"],"binding":binding,"reference_key":ref["key"],
                        "regional_task_id":plan["task_id"] if plan else None,
                        "original_task_id":original if plan else None,
                        "draft_id":digest(draft),"draft":draft,"comparison":candidate,
                        "scope_note":run["scope_note"],"comparison_note":run["comparison_note"]})
    completed = {r["original_task_id"] for r in history}
    used_plans = {r["regional_task_id"] for r in history}
    remaining = [p for p in cycle["selected"] if p["plan"]["task_id"] not in used_plans]
    gaps = [{**g,"regional_runs":sorted({r["run_id"] for r in history
                                         if r["original_task_id"]==g["original_task_id"]})}
            for g in cycle["original_gaps"]]
    from pipelines.h3_scoped_growth import POLICY, read
    reviews = {r["run_id"]:r for r in read(POLICY)["historical_runs"]}
    for row in results:
        row["scope_review"] = reviews[row["run_id"]]
        row["eligible_for_active_discovery"] = False
    return {"planning_status":"historical_replay_only","batch_id":batch["batch_id"],"baseline_history_fingerprint":cycle["history_fingerprint"],
            "history":history,"history_fingerprint":digest(history),"results":results,
            "batch_research_runs":len(results),"unique_linked_research_runs":len({r["run_id"] for r in history}),
            "regional_original_tasks_addressed":len(completed),
            "unaddressed_original_task_ids":sorted(set(original_gaps)-completed),
            "remaining_selected_plans":[],"historical_remaining_selected_plans":remaining,"original_gaps":gaps,
            "local_tasks_completed":0,"canonical_writes":0,"publication_decision":None}


if __name__ == "__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output",type=Path)
    a=p.parse_args()
    raw=json.dumps(replay(),ensure_ascii=False,indent=2,sort_keys=True)+"\n"
    if a.output:
        a.output.write_text(raw,encoding="utf-8")
    else:
        print(raw,end="")
