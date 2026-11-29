"""Replay a recorded H3 discovery; compare bibliography and preview an editorial patch.
No external search replay, canonical writes, release writes or new publication gate.
"""
import argparse
import copy
import json
from pathlib import Path

from pipelines.article_catalog import ROOT, iter_catalog
from pipelines.discovery_pilot import source_key
from pipelines.h3_growth import build, queue, task
from pipelines.spatial_knowledge_index import review_state

MANIFEST = Path(__file__).resolve().parents[1] / "data/discovery/h3-bukhara.v1.json"


def replay(root=ROOT,path=MANIFEST):
    m=json.loads(Path(path).read_bytes())
    index=build(root)
    if (m["catalog_fingerprint"]!=index["catalog_fingerprint"]
        or m["registry_fingerprint"]!=index["registry_fingerprint"]):
        raise ValueError("baseline changed; compare again before applying this recorded patch")
    q=queue(index,m["queue"]["resolution"],m["queue"]["limit"],root)
    tasks={t["task_id"]:t for t in q["tasks"]}
    selected=tasks[m["queue"]["selected_task_id"]]
    if set(m["queue"]["unexecuted_task_ids"])!=set(tasks)-{selected["task_id"]}:
        raise ValueError("queue scope mismatch")
    a=index["rows"][m["anchor_article_id"]]
    if (selected["cell_id"]!=m["cell_id"] or selected["definition_id"]!=m["definition_id"]
        or a["anchor"]!=m["anchor"] or a["direct_level_cells"][selected["resolution"]]!=m["cell_id"]
        or m["spatial_scope"]!="regional" or not m["executed"] or not m["queries"]):
        raise ValueError("recorded task differs from grounded search")
    plan=task(index,m["cell_id"],m["definition_id"],m["spatial_scope"],
              m["temporal_scope"],m["place_terms"])
    coverage=review_state(m["coverage"]["status"],reason=m["coverage"]["reason"],search_ref=m["run_id"])
    # This coverage is for the recorded regional search only; local queue item remains not_explored.
    all_articles={}
    by_url={}
    for _,data,rows in iter_catalog(root):
        for article in rows:
            all_articles[article["id"]]=(article,data["sources"])
            for k in article["sources"]:
                by_url.setdefault(source_key(data["sources"][k][1]),set()).add(article["id"])
    patch=m["proposed_patch"]
    original,bib=all_articles[patch["article_id"]]
    if (patch["article_id"]!=m["anchor_article_id"] or patch["operation"]!="append_sections_and_sources"
        or patch["spatial_role"]!="regional_context" or patch["local_presence_asserted"]
        or patch["temporal_extent_asserted"] or patch["publication_decision"] is not None
        or patch["disposition"]!="editorial_enrichment_candidate"):
        raise ValueError("invalid editorial patch scope")
    defs={d["id"] for d in index["registry"]["definitions"]}
    if not set(m["horizontal_definition_ids"])<=defs or not set(m["comparison"]["compared_articles"])<=all_articles.keys():
        raise ValueError("unknown comparison reference")
    if m["comparison"]["catalog_semantic_novelty"]!="not_assessed":
        raise ValueError("unsubstantiated catalog-wide novelty")
    preview=copy.deepcopy(original)
    bibliography={k:bib[k] for k in original["sources"]}
    matches={}
    for key,s in m["sources"].items():
        if s["access"] not in ("readable_institutional_report","readable_publisher_sections") or not all(s[x].strip() for x in ("title","locator","published")):
            raise ValueError("missing source access/locator")
        matches[key]=sorted(by_url.get(source_key(s["url"]),set()))
        newkey="h3_bukhara_"+key
        if newkey in bibliography:
            raise ValueError("duplicate bibliography key")
        bibliography[newkey]=[s["title"],s["url"]]
        preview["sources"].append(newkey)
    seen={s["title"] for s in original["sections"]}
    used=set()
    for s in patch["sections"]:
        if (not s["title"].strip() or s["title"] in seen or not s["text"].strip()
            or not s["source_ids"] or not set(s["source_ids"])<=m["sources"].keys()
            or not set(s["definition_ids"])<=defs or not s["temporal_note"].strip()):
            raise ValueError("invalid section patch")
        seen.add(s["title"])
        used.update(s["source_ids"])
        preview["sections"].append({"title":s["title"],"text":s["text"]})
    if used!=set(m["sources"]):
        raise ValueError("unused proposed reference")
    return {"run_id":m["run_id"],"recorded_queries":len(m["queries"]),
            "regional_task":plan,"regional_coverage":coverage,
            "local_coverage":selected["coverage"],"unexecuted_queue_tasks":len(tasks)-1,
            "catalog_articles_compared_for_url_identity":len(all_articles),
            "catalog_source_url_matches":matches,"target_article":original["id"],
            "target_sections_before":len(original["sections"]),
            "target_sections_after":len(preview["sections"]),"proposed_sections":len(patch["sections"]),
            "catalog_semantic_novelty":"not_assessed","article_preview":preview,
            "bibliography_preview":bibliography,"publication_decision":None,
            "new_published_articles":0,"canonical_writes":0}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output",type=Path)
    a=p.parse_args()
    raw=json.dumps(replay(),ensure_ascii=False,indent=2,sort_keys=True)+"\n"
    if a.output:
        a.output.parent.mkdir(parents=True,exist_ok=True)
        a.output.write_text(raw,encoding="utf-8")
    else:
        print(raw,end="")


if __name__=="__main__":
    main()
