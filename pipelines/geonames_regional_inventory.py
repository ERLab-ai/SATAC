"""Reconcile the seven original country archives from one CI run.

Counts are source points, not proof of geographic completeness or legal boundaries.
"""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path

from pipelines.geonames_bulk_map import COUNTRIES, LEVELS, read_country, summarize
from pipelines.h3_growth import build
from pipelines.import_geonames_natural import load as load_initial


def reconcile(root):
    root=Path(root)
    rows={}
    sources={}
    catalog=build()
    initial,_=load_initial()
    known={r["id"] for r in initial["records"]}
    for country in COUNTRIES:
        folder=root/("geonames-"+country+"-candidate-snapshot")
        archive=folder/"geonames"/(country+".zip")
        report=json.loads((folder/"map-preview"/(country+".report.json")).read_text(encoding="utf-8"))
        candidates,source=read_country(archive,country)
        candidate_file=folder/"map-preview"/(country+".candidates.jsonl")
        # Independently reproduce the exact JSONL bytes, rather than accepting
        # an artifact and its own self-reported hash as sufficient evidence.
        expected_hash=hashlib.sha256()
        for candidate in candidates:
            expected_hash.update((json.dumps(candidate,ensure_ascii=False,sort_keys=True)+"\n").encode("utf-8"))
        if (report["source"]!=source or report["catalog_fingerprint"]!=catalog["catalog_fingerprint"]
            or report["records"]!=len(candidates)
            or report["candidate_sha256"]!=expected_hash.hexdigest()
            or report["candidate_sha256"]!=hashlib.sha256(candidate_file.read_bytes()).hexdigest()):
            raise ValueError("artifact mismatch: "+country)
        sources[country]=source
        for item in candidates:
            key=item["source_id"]
            if key in rows:
                raise ValueError("duplicate GeoNames source ID across countries: "+str(key))
            rows[key]=item
    report=summarize(list(rows.values()),catalog,known)
    return {"format":"satac-geonames-regional-inventory-v1",
            "sources":sources,"catalog_fingerprint":catalog["catalog_fingerprint"],
            "cross_country_source_ids_unique":True,**report}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--artifacts",type=Path,required=True)
    p.add_argument("--output",type=Path,required=True)
    a=p.parse_args()
    report=reconcile(a.artifacts)
    a.output.write_text(json.dumps(report,ensure_ascii=False,indent=2,sort_keys=True)+"\n",encoding="utf-8")
    print(json.dumps({"records":report["records"],"cross_country_source_ids_unique":True,
        "levels":{level:{k:v for k,v in report["levels"][level].items() if k!="candidate_cells_without_article_anchors"} for level in map(str,LEVELS)},
        "publication_decision":None},ensure_ascii=False))


if __name__=="__main__":
    main()
