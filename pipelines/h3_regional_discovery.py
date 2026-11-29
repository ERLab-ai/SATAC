"""Replay actual regional discovery without re-executing web searches or publishing."""
import json
from pathlib import Path

from pipelines.article_catalog import ROOT, iter_catalog
from pipelines.discovery_pilot import source_key
from pipelines.h3_directory_hints import report as directory_report
from pipelines.h3_growth import build, task
from pipelines.h3_discovery_replay import replay as prior_replay

MANIFEST = Path(__file__).resolve().parents[1] / "data/discovery/h3-regional-wasit-hatra.v1.json"


def replay(root=ROOT, path=MANIFEST):
    m = json.loads(Path(path).read_bytes())
    if m["version"] != "h3-regional-discovery-v1":
        raise ValueError("unsupported discovery record")
    prior = prior_replay(root)
    if m["prior_run"] != prior["run_id"]:
        raise ValueError("prior discovery mismatch")
    hints = directory_report(m["resolution"], m["limit"], root)
    tasks = {t["task_id"]:t for t in hints["tasks"]}
    index = build(root)
    definitions = {d['id']: d for d in index['registry']['definitions']}
    seen = set()
    candidates = []
    articles = {}
    source_articles = {}
    for _, data, rows in iter_catalog(root):
        for a in rows:
            articles[a["id"]] = (a, data["sources"])
            for k in a["sources"]:
                source_articles.setdefault(source_key(data["sources"][k][1]), set()).add(a["id"])
    previews = {}
    for run in m["runs"]:
        if (run["scope"] != "regional" or run["local_presence_asserted"] or
                run["temporal_extent_asserted"] or run["publication_decision"] is not None or
                run["coverage"] != "partial" or not run["queries"] or not run["scope_note"].strip()):
            raise ValueError("unsupported regional scope")
        for s in run["sources"].values():
            if not all(s[k].strip() for k in ("title","url","published","locator","access")):
                raise ValueError("source metadata missing")
        derived = []
        for t in run["tasks"]:
            ident = t["task_id"]
            h = tasks[ident]
            if ident in seen or (h["cell_id"],h["definition_id"]) != (t["cell_id"],t["definition_id"]):
                raise ValueError("duplicate or inconsistent task")
            if not (any(x["record_id"] == t["hint"] for x in h["neighbor_directory_hints"])
                    or any(x["article_id"] == t["hint"] for x in h["article_anchor_hints"])):
                raise ValueError("unmatched name hint")
            seen.add(ident)
            original = task(index,t["cell_id"],t["definition_id"],"cell",
                            definitions[t["definition_id"]]["temporal_scope"])
            if original["task_id"] != ident:
                raise ValueError("original task identity mismatch")
            regional = task(index,t["cell_id"],t["definition_id"],"regional",
                            original["temporal_scope"],run["place_terms"])
            derived.append({"original_task_id":ident,"regional_task":regional,
                            "local_coverage":h["coverage"]})
        entry = {"run_id":run["run_id"],"derived_tasks":derived,"regional_coverage":"partial",
                 "scope_note":run["scope_note"],"recorded_queries":run["queries"],
                 "disposition":run["disposition"],
                 "source_url_matches":{k:sorted(source_articles.get(source_key(s["url"]),set()))
                                       for k,s in run["sources"].items()}}
        if "patch" in run:
            p = run["patch"]
            a, bib = articles[p["article_id"]]
            if (p["article_id"] not in {t["hint"] for t in run["tasks"]} or
                    p["title"] in {s["title"] for s in a["sections"]} or
                    not p["text"].strip() or not p["source_ids"] or
                    not set(p["source_ids"]) <= run["sources"].keys()):
                raise ValueError("invalid article patch")
            bibliography = {k:bib[k] for k in a["sources"]}
            source_ids = list(a["sources"])
            for k in p["source_ids"]:
                s = run["sources"][k]
                if any(source_key(v[1]) == source_key(s["url"]) for v in bibliography.values()):
                    continue
                new = "h3_" + p["article_id"] + "_" + k
                if new in bibliography:
                    raise ValueError("bibliography identifier collision")
                bibliography[new] = [s["title"],s["url"]]
                source_ids.append(new)
            preview = {**a,"sections":[*a["sections"],{"title":p["title"],"text":p["text"]}],
                       "sources":source_ids}
            previews[p["article_id"]] = {"article_preview":preview,"bibliography_preview":bibliography,
                "sections_before":len(a["sections"]),"sections_after":len(preview["sections"]),
                "new_source_count":len(source_ids)-len(a["sources"])}
        else:
            for o in run["observations"]:
                if (o["definition_id"] not in {t["definition_id"] for t in run["tasks"]} or
                        not o["text"].strip() or not o["source_ids"] or
                        not set(o["source_ids"]) <= run["sources"].keys()):
                    raise ValueError("invalid regional observation")
            entry["observations"] = run["observations"]
        candidates.append(entry)
    deferred = {t["task_id"] for t in m["unexecuted"]}
    prior_id = next(t["task_id"] for t in tasks.values()
                    if t["cell_id"] == prior["regional_task"]["cell_id"]
                    and t["definition_id"] == prior["regional_task"]["definition_id"])
    if seen & deferred or prior_id in seen | deferred or seen | deferred | {prior_id} != tasks.keys():
        raise ValueError("incomplete or overlapping queue dispositions")
    return {"recorded_runs":candidates,"article_previews":previews,
            "catalog_articles_compared_for_url_identity":len(articles),
            "regional_tasks_addressed":len(seen),"unexecuted":m["unexecuted"],
            "prior_run":m["prior_run"],"local_tasks_completed":0,
            "canonical_writes":0,"publication_decision":None}


if __name__ == "__main__":
    print(json.dumps(replay(),ensure_ascii=False,indent=2,sort_keys=True))
