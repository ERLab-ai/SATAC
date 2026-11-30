"""Replay discovery history and plan a bounded next cycle; no network or publication."""
import argparse
import json
import unicodedata
from pathlib import Path
from urllib.parse import urlsplit

from pipelines.article_catalog import ROOT
from pipelines.h3_growth import build, queue, digest, task
from pipelines.h3_discovery_replay import MANIFEST as BUKHARA, replay as bukhara_replay
from pipelines.h3_regional_discovery import MANIFEST as REGIONAL, replay as regional_replay
from pipelines.h3_external_discovery import SAMPLE, report as external_report
from pipelines.h3_directory_hints import report as directory_report

COAST = Path(__file__).resolve().parents[1] / "data/discovery/h3-san-francisco-coasts.v1.json"


def normalized(text):
    # Conservative text equivalence, not semantic equivalence or entity resolution.
    return " ".join(unicodedata.normalize("NFKC", text).casefold().split())


def query_key(plan, query):
    if not isinstance(query,str) or not normalized(query):
        raise ValueError("empty query")
    return digest({"scope_task_id":plan["task_id"],
                   "catalog_fingerprint":plan["catalog_fingerprint"],
                   "registry_fingerprint":plan["registry_fingerprint"],
                   "query":normalized(query)})


def record(ledger, original_id, plan, run_id, date, queries, disposition):
    if plan["spatial_scope"] != "regional" or not queries or not run_id.strip() or not date.strip():
        raise ValueError("invalid recorded search")
    keys = [query_key(plan,q) for q in queries]
    existing = {k for row in ledger for k in row["query_keys"]}
    if len(set(keys)) != len(keys) or set(keys) & existing:
        raise ValueError("duplicate recorded scoped query; reconcile history")
    if any(row["regional_task_id"] == plan["task_id"] and row["run_id"] == run_id for row in ledger):
        raise ValueError("duplicate task/run link")
    ledger.append({"run_id":run_id,"date":date,"original_task_id":original_id,
                   "regional_task_id":plan["task_id"],"definition_id":plan["definition_id"],
                   "cell_id":plan["cell_id"],"temporal_scope":plan["temporal_scope"],
                   "place_terms":plan["place_terms"],"query_keys":keys,"queries":queries,
                   "coverage":"partial","disposition":disposition,
                   "local_coverage":"not_explored"})


def historical_report(root=ROOT, limit=6, coast_path=COAST):
    if type(limit) is not int or not 1 <= limit <= 24:
        raise ValueError("limit must be 1..24")
    index = build(root)
    base = queue(index,4,6,root)
    originals = {t["task_id"]:t for t in base["tasks"]}
    b = bukhara_replay(root)
    w = regional_replay(root)
    ext = external_report(root)
    bm = json.loads(BUKHARA.read_bytes())
    wm = json.loads(REGIONAL.read_bytes())
    geo = json.loads(SAMPLE.read_bytes())
    ledger = []
    record(ledger,bm["queue"]["selected_task_id"],b["regional_task"],b["run_id"],
           bm["executed_date"],bm["queries"],"editorial_enrichment_candidate")
    for run in w["recorded_runs"]:
        for derived in run["derived_tasks"]:
            record(ledger,derived["original_task_id"],derived["regional_task"],run["run_id"],
                   wm["date"],run["recorded_queries"],run["disposition"])
    c = json.loads(Path(coast_path).read_bytes())
    if (c["version"] != "h3-growth-record-v1" or c["scope"] != "regional" or
        c["coverage"] != "partial" or c["disposition"] != "regional_observation_candidate" or
        c["local_presence_asserted"] or c["temporal_extent_asserted"] or
        c["publication_decision"] is not None or not c["observation"].strip() or
        not c["scope_note"].strip() or not c["sources"]):
        raise ValueError("invalid regional observation")
    for s in c["sources"]:
        if (urlsplit(s["url"]).scheme != "https" or
            not all(s[k].strip() for k in ("title","locator","published","access"))):
            raise ValueError("invalid observation source")
    deferred = next(t for t in ext["deferred_tasks"] if t["original_task_id"] == c["original_task_id"])
    matches = [r for r in deferred["assessments"] if r["key"] == c["external_reference_key"]
               and r["eligible_search_hint"]]
    if len(matches) != 1 or deferred["definition_id"] != "coasts":
        raise ValueError("coastal reference not eligible")
    row = matches[0]
    plan = next(p for p in deferred["regional_plans"] if p["place_terms"] == [row["label_ar"],row["name"]])
    record(ledger,c["original_task_id"],plan,c["run_id"],c["date"],c["queries"],c["disposition"])
    if any(r["original_task_id"] not in originals for r in ledger):
        raise ValueError("unknown original task")
    addressed = {r["original_task_id"] for r in ledger}
    used = {k for r in ledger for k in r["query_keys"]}
    used_plan_ids = {r["regional_task_id"] for r in ledger}
    # Retain open local tasks even when a related regional query has run.
    gaps = [{"original_task_id":t["task_id"],"cell_id":t["cell_id"],
             "definition_id":t["definition_id"],"local_coverage":t["coverage"],
             "regional_runs":sorted({r["run_id"] for r in ledger if r["original_task_id"]==t["task_id"]})}
            for t in base["tasks"]]
    candidates = []
    for t in ext["deferred_tasks"]:
        for p in t["regional_plans"]:
            query = " ".join([p["place_terms"][-1],p["terms"]["en"][0]])
            ref = next(r for r in t["assessments"] if r["eligible_search_hint"]
                       and p["place_terms"] == [r["label_ar"],r["name"]])
            candidates.append({"original_task_id":t["original_task_id"],"plan":p,"query":query,
                "reference":{"kind":"external_geographic_reference","key":ref["key"],
                             "source_url":ref["source_url"],"relation":ref["relation"],
                             "snapshot_fingerprint":ext["source_snapshot_fingerprint"]},
                "priority":0 if t["original_task_id"] not in addressed else 1,
                "reason":"unaddressed_regional_gap" if t["original_task_id"] not in addressed else "regional_followup"})
    # Expand within the existing sparse selection without changing original task identities.
    expanded = directory_report(4,24,root)
    expanded_tasks = {t["task_id"]:t for t in queue(index,4,24,root)["tasks"]}
    for h in expanded["tasks"]:
        ident = h["task_id"]
        if ident in originals:
            continue
        original = expanded_tasks[ident]
        # Use directory labels only; article titles are not geographic identifiers.
        refs = h["direct_directory_hints"] or h["neighbor_directory_hints"]
        if not refs:
            continue
        r = sorted(refs,key=lambda x:(x["collection"],str(x["record_id"])))[0]
        terms = [r["name"]] + ([r["name_en"]] if r["name_en"] else [])
        p = task(index,h["cell_id"],h["definition_id"],"regional",original["temporal_scope"],terms)
        query = " ".join([terms[0],p["terms"]["ar"][0]])
        candidates.append({"original_task_id":ident,"plan":p,"query":query,"priority":2,
                           "reason":"new_sparse_task_directory_hint",
                           "reference":{"kind":"directory_reference","collection":r["collection"],
                                        "record_id":r["record_id"],"blob":r["blob"],"file":r["file"],
                                        "source_point_cell":r["source_point_cell"],
                                        "relation":"same_cell_reference_point" if h["direct_directory_hints"] else "neighbor_reference_point"}})
    selected, suppressed, budget_deferred = [], [], []
    seen = set(used)
    for candidate in sorted(candidates,key=lambda r:(r["priority"],r["original_task_id"],r["plan"]["task_id"])):
        p = candidate["plan"]
        k = query_key(p,candidate["query"])
        if k in seen or p["task_id"] in used_plan_ids:
            suppressed.append({"regional_task_id":p["task_id"],"query_key":k,
                               "reason":"prior_scoped_plan" if p["task_id"] in used_plan_ids else "duplicate_query"})
            continue
        seen.add(k)
        if len(selected)<limit:
            selected.append({**candidate,"query_key":k,"executed":False})
        else:
            budget_deferred.append({"regional_task_id":p["task_id"],"query_key":k})
    return {"version":"h3-growth-cycle-v1","planning_status":"historical_replay_only","catalog_fingerprint":index["catalog_fingerprint"],
            "registry_fingerprint":index["registry_fingerprint"],"history":ledger,
            "history_fingerprint":digest(ledger),"unique_research_runs":len({r["run_id"] for r in ledger}),
            "regional_original_tasks_addressed":len(addressed),
            "original_gaps":gaps,"geographic_lookup_queries":geo["queries"],
            "coastal_observation":c,"selected":selected,"suppressed":suppressed,
            "candidate_count":len(candidates),"limit":limit,"budget_deferred":budget_deferred,
            "unaddressed_original_task_ids":sorted(set(originals)-addressed),
            "recorded_distinct_query_texts":len({normalized(q) for r in ledger for q in r["queries"]}),
            "recorded_scoped_query_links":sum(len(r["query_keys"]) for r in ledger),
            "priority_policy":"unaddressed_regional_then_followup_then_new_directory_hint",
            "local_tasks_completed":0,"new_searches_executed_by_planner":0,
            "canonical_writes":0,"publication_decision":None}


def report(root=ROOT, limit=6, resolution=4):
    """Active discovery: topic-bound scope and recorded domestic research (E9)."""
    from pipelines.h3_domestic_discovery import next_cycle
    return next_cycle(root=root, limit=limit, resolution=resolution)


if __name__ == "__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--limit",type=int,default=6)
    p.add_argument("--resolution",type=int,default=4)
    p.add_argument("--historical-replay",action="store_true",help="Audit legacy E6 history; never dispatch its plans")
    a=p.parse_args()
    if a.historical_replay and a.resolution != 4:
        p.error("historical replay uses resolution 4")
    result=historical_report(limit=a.limit) if a.historical_replay else report(limit=a.limit,resolution=a.resolution)
    print(json.dumps(result,ensure_ascii=False,indent=2,sort_keys=True))
