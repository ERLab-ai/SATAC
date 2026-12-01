"""Package verified Natural Earth water reference measurements, never publish.

An absent line row is not proof of no water; no historical or full-cell inference.
"""
import argparse
from collections import defaultdict
import hashlib
import json
import math
from pathlib import Path
import h3
from pipelines.package_h3_physical_assets import write

DATASET="satac-water-reference-v1"
PINS={"ne_10m_lakes.zip":"0803a06f9c3cb4671d89b68c48b142aad9366ba40f665245e12a913fbc61722a",
      "ne_10m_rivers_lake_centerlines.zip":"ded71b01870855ccfe19b51f2ec14c9bb48fae23c0e9f3c11974d426433b5c38"}
EXPECTED={"4":(4011,23,106),"5":(27452,69,288)}

def load(folder):
    folder=Path(folder)
    for name,expected in PINS.items():
        p=folder/name
        if p.stat().st_size>16*1024*1024 or hashlib.sha256(p.read_bytes()).hexdigest()!=expected:
            raise ValueError("source archive mismatch: "+name)
    p=folder/"h3-surface-water.json"
    if p.stat().st_size>32*1024*1024:
        raise ValueError("report exceeds size limit")
    raw=p.read_bytes()
    d=json.loads(raw)
    if d["format"]!="satac-h3-surface-water-v1" or d["study_window_lonlat"]!=[34,12,60,34] or d["polygon_sample_step_degrees"]!=.025 or d["line_max_segment_step_degrees"]!=.005 or d["publication_decision"] is not None:
        raise ValueError("report identity mismatch")
    if any(d[k] is not False for k in ("river_only_length_asserted","perennial_flow_asserted","complete_inventory_asserted","historical_extent_asserted")):
        raise ValueError("unsupported inference")
    if d["sources"]["lake_polygons"]["archive_sha256"]!=PINS["ne_10m_lakes.zip"] or d["sources"]["drainage_centerlines"]["archive_sha256"]!=PINS["ne_10m_rivers_lake_centerlines.zip"]:
        raise ValueError("report source mismatch")
    return d,hashlib.sha256(raw).hexdigest()

def index(rows,res):
    result={}
    for row in rows:
        c=row["cell_id"]
        if c in result or not h3.is_valid_cell(c) or h3.get_resolution(c)!=int(res):
            raise ValueError("invalid/duplicate cell")
        result[c]=row
    return result

def profiles(d,res):
    lake=d["lake_polygon_memberships"]["levels"][res]
    lines=d["mapped_drainage_centerlines"][res]
    a=index(lake["rows"],res)
    b=index(lines["rows"],res)
    positive=0
    for row in a.values():
        n,k=row["sample_count"],row["lake_polygon_samples"]
        total,value,fraction=(row[x] for x in ("sampled_area_km2","sampled_lake_polygon_km2","sampled_lake_polygon_fraction"))
        if type(n) is not int or type(k) is not int or not 0<=k<=n or n<=0 or not all(math.isfinite(x) for x in (total,value,fraction)) or total<=0 or not 0<=value<=total or not 0<=fraction<=1 or abs(value/total-fraction)>2e-8+1e-6/total:
            raise ValueError("invalid lake sampling")
        if (k==0)!=(value==0):
            raise ValueError("invalid lake area")
        positive+=k>0
    for row in b.values():
        if type(row["segment_count"]) is not int or row["segment_count"]<=0 or not math.isfinite(row["mapped_centerline_km"]) or row["mapped_centerline_km"]<=0:
            raise ValueError("invalid mapped length")
    if (len(a),positive,len(b))!=EXPECTED[res] or sum(x["sample_count"] for x in a.values())!=915200 or sum(x["segment_count"] for x in b.values())!=8480:
        raise ValueError("unexpected water inventory")
    if abs(math.fsum(x["sampled_lake_polygon_km2"] for x in a.values())-6601.786)>.03 or abs(math.fsum(x["mapped_centerline_km"] for x in b.values())-4344.493287)>.001:
        raise ValueError("water totals mismatch")
    return {c:{"cell_id":c,"lake_samples":a.get(c),"mapped_centerlines":b.get(c)} for c in sorted(a.keys()|b.keys())}

def package(folder,output):
    d,report_sha=load(folder)
    output=Path(output)
    if output.exists(): raise ValueError("output must not exist")
    root=output/"physical/h3-water/v1"
    manifest={"format":"satac-h3-water-index-v1","dataset_id":DATASET,"archive_sha256":PINS,"report_sha256":report_sha,"files":[],"levels":{},"publication_decision":None}
    for res in EXPECTED:
        rows=profiles(d,res)
        groups=defaultdict(dict)
        for c,p in rows.items(): groups[c[:6]][c]=p
        for prefix,group in sorted(groups.items()):
            value={"format":"satac-h3-water-shard-v1","dataset_id":DATASET,"resolution":int(res),"prefix":prefix,"profiles":group,"source_report_sha256":report_sha,"reference_asset_only":True,"historical_extent_asserted":False,"complete_inventory_asserted":False,"perennial_flow_asserted":False}
            manifest["files"].append(write(root/f"r{res}-{prefix}.json",value))
        manifest["levels"][res]={"cells":len(rows),"lake_positive_cells":EXPECTED[res][1],"mapped_line_cells":EXPECTED[res][2],"shards":len(groups)}
    write(root/"index.json",manifest)
    print(json.dumps({k:v for k,v in manifest.items() if k!="files"}))
    return manifest

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--archive-dir",type=Path,required=True)
    p.add_argument("--output",type=Path,required=True)
    a=p.parse_args()
    package(a.archive_dir,a.output)

if __name__=="__main__": main()
