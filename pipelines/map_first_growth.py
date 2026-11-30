"""Map-first discovery planning using inherited Saudi settlement references.

A point is a research hint, not a verified local or historical claim.
This is a candidate queue, not authority to dispatch or publish.
"""
import argparse
from collections import Counter
import json

from pipelines.article_catalog import ROOT
from pipelines.h3_foundation import build_sparse, cell_info
from pipelines.h3_growth import build, task, digest
from pipelines.h3_directory_hints import names


def plan_cells(index, sparse, directory, limit=12):
    if type(limit) is not int or not 1 <= limit <= 24:
        raise ValueError("limit must be 1..24")
    res = sparse["resolution"]
    centers = {row["cell_id"] for row in sparse["legacy_center_links"]}
    anchored = {row["cell_id"] for row in sparse["article_anchors"] if row["cell_id"]}
    modern = {cell: sorted((r for r in entries if r["collection"] == "modern"),
                           key=lambda r: str(r["record_id"]))
              for cell, entries in directory.items()}
    modern = {cell: rows for cell, rows in modern.items() if rows}
    # No geographical mask is inferred from the legacy grid. Domestic reference
    # candidates are restricted to the existing Saudi settlement directory.
    gap = sorted(set(modern) - anchored)
    definitions = sorted((d for d in index["registry"]["definitions"]
                          if d["parents"] and "cell" in d["spatial_scopes"]),
                         key=lambda d: d["id"])
    if not definitions:
        raise ValueError("no applicable definitions")
    selected = []
    for i, cell in enumerate(gap[:limit]):
        hint = modern[cell][0]
        d = definitions[i % len(definitions)]
        terms = list(dict.fromkeys(t for t in (hint["name"], hint["name_en"]) if t))
        p = task(index, cell, d["id"], "cell", d["temporal_scope"], terms)
        selected.append({"cell_id":cell,"reference_hint":hint,
                         "article_anchor_count":0,"plan":p,
                         "query_ar":" ".join([terms[0],p["terms"]["ar"][0],"السعودية"]),
                         "query_en":" ".join([hint["name_en"] or terms[0],p["terms"]["en"][0],"Saudi Arabia"]),
                         "dispatch_status":"candidate_requires_scope_admission",
                         "executed":False,"publication_decision":None})
    return {"version":"satac-map-first-v1","resolution":res,
            "catalog_fingerprint":index["catalog_fingerprint"],
            "registry_fingerprint":index["registry_fingerprint"],
            "legacy_center_cells":len(centers),
            "legacy_cells_without_article_anchors":len(centers-anchored),
            "saudi_directory_reference_cells":len(modern),
            "saudi_directory_cells_without_article_anchors":len(gap),
            "saudi_directory_cells_with_article_anchors":len(set(modern)&anchored),
            "saudi_directory_gap_cells":gap,
            "gap_cells_without_direct_directory_hint":len((centers-anchored)-set(modern)),
            "selected":selected,"deferred_named_cells":len(gap)-len(selected),
            "selection_policy":"named_saudi_directory_cells_without_article_anchors_first; cell_id order; rotating definitions",
            "coverage_basis":"reference points, not national coverage or absence of knowledge",
            "executed_searches":0,"canonical_writes":0,"publication_decision":None}


def report(resolution=4, limit=12, root=ROOT):
    return plan_cells(build(root), build_sparse(resolution,root), names(resolution,root), limit)


if __name__ == "__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--resolution",type=int,default=4,choices=range(16))
    p.add_argument("--limit",type=int,default=12)
    a=p.parse_args()
    print(json.dumps(report(a.resolution,a.limit),ensure_ascii=False,indent=2,sort_keys=True))
