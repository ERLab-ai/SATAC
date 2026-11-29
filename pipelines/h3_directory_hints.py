"""Resolve search-name hints from immutable directory records, not cell centers."""
import argparse
import hashlib
import json

from pipelines.article_catalog import ROOT
from pipelines.h3_foundation import point_cell, cell_info
from pipelines.h3_growth import build, queue

DIRECTORY = (
    ("historical", "gazetteer.v0.13.json", "e824287cd8db93d93675745784254a52fd760f4f", 190),
    ("modern", "settlements.v0.13.json", "7bf8ef310e1af9b8b908d8ab8cb9183e8d3bf77e", 323),
)


def names(res, root=ROOT):
    index = {}
    for collection, filename, blob, count in DIRECTORY:
        raw = (root / filename).read_bytes()
        if hashlib.sha1(b"blob " + str(len(raw)).encode() + b"\0" + raw).hexdigest() != blob:
            raise ValueError("directory source changed")
        data = json.loads(raw)
        records = data if collection == "historical" else data["records"]
        if len(records) != count or len({r["id"] for r in records}) != count:
            raise ValueError("directory inventory differs")
        for r in records:
            point = [r["lon"], r["lat"]]
            cell = point_cell(point, res)
            entry = {"collection":collection,"file":filename,"blob":blob,
                     "record_id":r["id"],"name":r["name"],"name_en":r.get("en"),
                     "source_point_lonlat":point,"source_point_cell":cell,
                     "role":"directory_reference_hint_only",
                     "local_presence_asserted":False,"temporal_extent_asserted":False}
            index.setdefault(cell, []).append(entry)
    return index


def report(res=4, limit=6, root=ROOT):
    growth = build(root)
    tasks = queue(growth,res,limit,root)["tasks"]
    lookup = names(res,root)
    rows = []
    for t in tasks:
        cell = t["cell_id"]
        direct = lookup.get(cell, [])
        neighbors = [entry for n in cell_info(cell)["neighbor_ids"] for entry in lookup.get(n,[])]
        anchors = [{"article_id": a,"title":growth["rows"][a]["title"],
                    "role":"article_reference_hint_only"}
                   for a in growth["by_cell"].get(cell,[])]
        rows.append({"task_id":t["task_id"],"cell_id":cell,"definition_id":t["definition_id"],
                     "direct_directory_hints":direct,"neighbor_directory_hints":neighbors,
                     "article_anchor_hints":anchors,
                     "name_resolution":"reference_hints_available" if direct or anchors else
                         "neighbor_context_only" if neighbors else "unresolved",
                     "coverage":t["coverage"],"executed":False,"publication_decision":None})
    return {"resolution":res,"source_records_indexed":sum(map(len,lookup.values())),
            "tasks":rows,"executed_external_searches":0,
            "local_presence_asserted":False,"temporal_extent_asserted":False}


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--resolution", type=int, default=4, choices=range(16))
    p.add_argument("--limit",type=int,default=6)
    a = p.parse_args()
    print(json.dumps(report(a.resolution,a.limit),ensure_ascii=False,indent=2,sort_keys=True))
