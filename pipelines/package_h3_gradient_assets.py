"""Package an independently recomputed ETOPO gradient reference report."""
import argparse
from collections import defaultdict
import hashlib
import json
import math
from pathlib import Path
import h3
from pipelines.package_h3_physical_assets import write

PIN="9ce59077bf970f268cee24a9380cf7b73255aac0325fd169be527c5b446047e8"
DATASET="satac-gradient-reference-v1"
EXPECTED={"4":4003,"5":27403}

def load(report):
    p=Path(report)
    if p.stat().st_size>32*1024*1024:
        raise ValueError("gradient report too large")
    raw=p.read_bytes()
    d=json.loads(raw)
    if d["format"]!="satac-h3-surface-gradient-v1" or d["source"]["sha256"]!=PIN or d["study_window_lonlat"]!=[34,12,60,34] or d["interior_sample_count"]!=2053444 or d["source_sample_count"]!=2059200 or d["excluded_outer_sample_count"]!=5756:
        raise ValueError("gradient identity mismatch")
    if d["publication_decision"] is not None or d["surface_includes_submerged_terrain"] is not True or any(d[k] is not False for k in ("land_only_slope_asserted","complete_cell_coverage_asserted","historical_extent_asserted")) or d["flat_threshold_deg"]!=.1 or d["minimum_direction_resultant"]!=.1:
        raise ValueError("unsupported inference")
    return d,hashlib.sha256(raw).hexdigest()

def validate(row,res):
    c=row["cell_id"]
    if not h3.is_valid_cell(c) or h3.get_resolution(c)!=int(res):
        raise ValueError("invalid cell")
    n,v,d,f=(row[k] for k in ("sample_count","valid_gradient_samples","directional_samples","flat_samples"))
    if any(type(x) is not int for x in (n,v,d,f)) or not 0<=d<=v==n or n<=0 or f!=v-d:
        raise ValueError("invalid gradient counts")
    a,b=(row[k] for k in ("sampled_area_km2","valid_sampled_area_km2"))
    low,mean,high,sd=(row[k] for k in ("min_slope_deg","mean_slope_deg","max_slope_deg","stddev_slope_deg"))
    if not all(math.isfinite(x) for x in (a,b,low,mean,high,sd)) or not 0<b<=a or not 0<=low<=mean<=high<90 or sd<0:
        raise ValueError("invalid gradient values")
    bearing,resultant=row["mean_downslope_bearing_deg"],row["direction_resultant"]
    if d==0:
        if bearing is not None or resultant is not None:
            raise ValueError("direction without samples")
    elif resultant is None or not math.isfinite(resultant) or not 0<=resultant<=1:
        raise ValueError("invalid direction concentration")
    if bearing is not None and (resultant is None or resultant<.1 or not math.isfinite(bearing) or not 0<=bearing<360):
        raise ValueError("invalid bearing")
    if resultant is not None and resultant>.100001 and bearing is None:
        raise ValueError("missing supported bearing")

def package(report,output):
    d,sha=load(report)
    output=Path(output)
    if output.exists(): raise ValueError("output must not exist")
    root=output/"physical/h3-gradient/v1"
    m={"format":"satac-h3-gradient-index-v1","dataset_id":DATASET,"source_sha256":PIN,"report_sha256":sha,"files":[],"levels":{},"publication_decision":None}
    if set(d["levels"])!=set(EXPECTED): raise ValueError("unexpected levels")
    for res,n in EXPECTED.items():
        rows=d["levels"][res]["rows"]
        cells={p["cell_id"] for p in rows}
        if len(rows)!=n or len(cells)!=n or sum(p["sample_count"] for p in rows)!=2053444 or sum(p["directional_samples"] for p in rows)!=1678230:
            raise ValueError("gradient inventory mismatch")
        groups=defaultdict(dict)
        for row in rows:
            validate(row,res)
            c=row["cell_id"]
            groups[c[:6]][c]=row
        for prefix,group in sorted(groups.items()):
            value={"format":"satac-h3-gradient-shard-v1","dataset_id":DATASET,"resolution":int(res),"prefix":prefix,"profiles":group,"source_report_sha256":sha,"reference_asset_only":True,"surface_includes_submerged_terrain":True,"land_only_slope_asserted":False,"historical_extent_asserted":False,"complete_cell_coverage_asserted":False}
            m["files"].append(write(root/f"r{res}-{prefix}.json",value))
        m["levels"][res]={"cells":n,"shards":len(groups)}
    write(root/"index.json",m)
    print(json.dumps({k:v for k,v in m.items() if k!="files"}))
    return m

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--report",type=Path,required=True)
    p.add_argument("--output",type=Path,required=True)
    a=p.parse_args()
    package(a.report,a.output)

if __name__=="__main__": main()
