"""Build a reproducible, bounded GeoNames country snapshot for map discovery.

Input is an official country ZIP acquired separately. Outputs are internal
candidate data, never release writes or an assertion of geographical completeness.
"""
import argparse
from collections import Counter, defaultdict
from datetime import date
import hashlib
import io
import json
import math
from pathlib import Path
import zipfile

from pipelines.h3_foundation import point_cell
from pipelines.h3_growth import build
from pipelines.import_geonames_natural import load as load_initial

COUNTRIES = ("SA","YE","OM","AE","QA","BH","KW")
CLASSES = frozenset("HTVU")
LEVELS = (4,5,6,7)
MAX_ZIP = 32 * 1024 * 1024
MAX_TEXT = 160 * 1024 * 1024
MAX_ROWS = 500000
LICENSE = "https://creativecommons.org/licenses/by/4.0/"


def read_country(path, country):
    if country not in COUNTRIES:
        raise ValueError("unsupported country")
    path = Path(path)
    if path.stat().st_size > MAX_ZIP:
        raise ValueError("archive exceeds limit")
    raw = path.read_bytes()
    rows = []
    seen = set()
    excluded = Counter()
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        member = z.getinfo(country + ".txt")
        if member.file_size > MAX_TEXT:
            raise ValueError("text exceeds limit")
        with z.open(member) as binary, io.TextIOWrapper(binary, encoding="utf-8", errors="strict") as stream:
            for line_no, line in enumerate(stream, 1):
                if line_no > MAX_ROWS:
                    raise ValueError("row limit exceeded")
                fields = line.rstrip("\r\n").split("\t")
                if len(fields) != 19:
                    raise ValueError(f"invalid row {line_no}")
                ident = int(fields[0])
                if ident <= 0 or ident in seen:
                    raise ValueError("invalid or duplicate source identity")
                seen.add(ident)
                if fields[8] != country:
                    excluded["other_primary_country"] += 1
                    continue
                cls, code = fields[6:8]
                if cls not in CLASSES:
                    excluded["other_feature_class"] += 1
                    continue
                lat, lon = float(fields[4]), float(fields[5])
                if not (math.isfinite(lat) and math.isfinite(lon) and -90 <= lat <= 90 and -180 <= lon <= 180):
                    raise ValueError("invalid coordinate")
                if not fields[1].strip() or not code.strip():
                    raise ValueError("missing feature name or code")
                modified = date.fromisoformat(fields[18]).isoformat()
                # The convenience alternates do not provide language or preferred-name flags.
                def arabic_hint(v):
                    return any("\u0600" <= c <= "\u06ff" and c.isalpha() for c in v)
                variants = sorted(set(v for v in [fields[1], *fields[3].split(",")] if arabic_hint(v)))
                rows.append({"source_id":ident,"source_url":"https://www.geonames.org/"+str(ident),
                    "country":country,"source_name":fields[1],"ascii_name":fields[2],
                    "arabic_name_candidates":variants,"arabic_name_status":"unreviewed_source_variants",
                    "feature_code":cls+"."+code,"location":[lon,lat],
                    "modified":modified,"source_line":line_no,
                    "h3_cells":{str(res):point_cell([lon,lat],res) for res in LEVELS},
                    "role":"source_reference_point_not_extent"})
    if not rows:
        raise ValueError("no eligible geographic records")
    return sorted(rows,key=lambda r:r["source_id"]), {
        "country":country,"source_url":"https://download.geonames.org/export/dump/"+country+".zip",
        "archive_sha256":hashlib.sha256(raw).hexdigest(),"archive_bytes":len(raw),
        "input_rows":len(seen),"excluded":dict(excluded)}


def summarize(rows, index, existing_ids):
    results = {}
    for res in LEVELS:
        counts = Counter(r["h3_cells"][str(res)] for r in rows)
        gap = sorted(set(counts)-set(index["by_cell"]))
        results[str(res)] = {"distinct_candidate_cells":len(counts),
                             "cells_without_article_anchors":len(gap),
                             "records_in_cells_without_article_anchors":sum(counts[k] for k in gap),
                             "candidate_cells_without_article_anchors":gap}
    return {"records":len(rows),
            "already_in_initial_batch":sum(r["source_id"] in existing_ids for r in rows),
            "feature_counts":dict(sorted(Counter(r["feature_code"] for r in rows).items())),
            "records_with_arabic_name_candidates":sum(bool(r["arabic_name_candidates"]) for r in rows),
            "levels":results,
            "coverage_basis":"source reference points and article anchors; not national mask or knowledge completeness",
            "publication_decision":None}


def run(path,country,output):
    rows, source = read_country(path,country)
    initial,_ = load_initial()
    index=build()
    result={"version":"satac-geonames-bulk-v1","source":source,
            "attribution":"GeoNames (https://www.geonames.org/), CC BY 4.0; selected fields and H3 indices adapted by SATAC",
            "license":LICENSE,"catalog_fingerprint":index["catalog_fingerprint"],
            **summarize(rows,index,{r["id"] for r in initial["records"]})}
    output=Path(output)
    output.mkdir(parents=True,exist_ok=True)
    target=output/(country+".candidates.jsonl")
    with target.open("x",encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r,ensure_ascii=False,sort_keys=True)+"\n")
    result["candidate_sha256"]=hashlib.sha256(target.read_bytes()).hexdigest()
    (output/(country+".report.json")).write_text(json.dumps(result,ensure_ascii=False,indent=2,sort_keys=True)+"\n",encoding="utf-8")
    return result


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--country",choices=COUNTRIES,default="SA")
    p.add_argument("--archive",required=True,type=Path)
    p.add_argument("--output",required=True,type=Path)
    a=p.parse_args()
    result=run(a.archive,a.country,a.output)
    print(json.dumps({k:v for k,v in result.items() if k!="levels"} | {"levels":{k:{x:y for x,y in v.items() if x!="candidate_cells_without_article_anchors"} for k,v in result["levels"].items()}},ensure_ascii=False,indent=2))
