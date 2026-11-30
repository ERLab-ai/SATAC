"""Bounded, attributed geographic discovery and deferred-task planning.

Reference points are not feature extents. No network, canonical writes, factual
local attribution, or publication. Preserve original queue and earlier runs.
"""
import argparse
import json
from pathlib import Path
from urllib.parse import urlsplit

from pipelines.article_catalog import ROOT
from pipelines.h3_foundation import point_cell, cell_info
from pipelines.h3_growth import build, task, digest
from pipelines.h3_directory_hints import report as directory_report
from pipelines.h3_regional_discovery import replay as regional_replay

SAMPLE = Path(__file__).resolve().parents[1] / "data/discovery/geonames-reference-sample.v1.json"
KINDS = {"architecture": {"populated_place"}, "coasts": {"waterway"}}


def load(path=SAMPLE):
    data = json.loads(Path(path).read_bytes())
    if (data["version"] != "geonames-reference-sample-v1" or data["provider"] != "GeoNames"
            or data["license"] != "CC BY 4.0" or data["crs"] != "EPSG:4326"
            or not data["attribution"].strip() or not data["queries"]
            or not data["retrieved_date"].strip()):
        raise ValueError("invalid geographic source metadata")
    keys, ids = set(), set()
    for row in data["records"]:
        key, ident = row["key"], row["provider_id"]
        url = urlsplit(row["source_url"])
        if (not key.strip() or key in keys or (ident is not None and
                (type(ident) is not int or ident <= 0 or ident in ids))
                or url.scheme != "https" or url.hostname != "www.geonames.org"
                or row["feature_kind"] not in {"waterway","populated_place"}
                or any(not row[k].strip() for k in ("name","label_ar","country","region","locator"))):
            raise ValueError("invalid or duplicate geographic record")
        point_cell(row["point"],4)
        keys.add(key)
        if ident is not None:
            ids.add(ident)
    return data


def assess(record, target, definition, res):
    cell = point_cell(record["point"],res)
    relation = ("same_cell_reference_point" if cell == target else
                "neighbor_reference_point" if cell in cell_info(target)["neighbor_ids"] else
                "outside_search_neighborhood")
    eligible = (relation != "outside_search_neighborhood" and
                record["feature_kind"] in KINDS.get(definition,set()))
    return {**record,"source_point_cell":cell,"relation":relation,"eligible_search_hint":eligible,
            "local_presence_asserted":False,"temporal_extent_asserted":False}


def report(root=ROOT, path=SAMPLE):
    data = load(path)
    prior = regional_replay(root)
    index = build(root)
    res = 4
    queue = {t["task_id"]:t for t in directory_report(res,6,root)["tasks"]}
    defs = {d["id"]:d for d in index["registry"]["definitions"]}
    deferred = []
    for pending in prior["unexecuted"]:
        t = queue[pending["task_id"]]
        definition = t["definition_id"]
        if definition not in KINDS:
            raise ValueError("unconfigured deferred definition")
        original = task(index,t["cell_id"],definition,"cell",defs[definition]["temporal_scope"])
        if original["task_id"] != t["task_id"]:
            raise ValueError("original task identity mismatch")
        rows = [assess(r,t["cell_id"],definition,res) for r in data["records"]]
        eligible = sorted((r for r in rows if r["eligible_search_hint"]),
                          key=lambda r:(r["relation"] != "same_cell_reference_point",r["key"]))
        plans = [task(index,t["cell_id"],definition,"regional",
                      original["temporal_scope"],[r["label_ar"],r["name"]]) for r in eligible]
        deferred.append({"original_task_id":t["task_id"],"cell_id":t["cell_id"],
                         "definition_id":definition,"prior_deferral_reason":pending["reason"],
                         "local_coverage":t["coverage"],"assessments":rows,
                         "eligible_reference_keys":[r["key"] for r in eligible],
                         "regional_plans":plans,"state":"planned" if plans else "unresolved"})
    return {"version":"h3-external-discovery-v1","resolution":res,
            "catalog_fingerprint":index["catalog_fingerprint"],"registry_fingerprint":index["registry_fingerprint"],
            "source_snapshot_fingerprint":digest(data),"source_records":len(data["records"]),
            "attribution":data["attribution"],"license_url":data["license_url"],
            "previous_regional_tasks_addressed":prior["regional_tasks_addressed"]+1,
            "deferred_tasks":deferred,"deferred_tasks_with_hints":sum(bool(t["regional_plans"]) for t in deferred),
            "geographic_lookup_recorded":True,"new_knowledge_searches_executed":0,
            "local_tasks_completed":0,"canonical_writes":0,"publication_decision":None}


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.parse_args()
    print(json.dumps(report(),ensure_ascii=False,indent=2,sort_keys=True))
