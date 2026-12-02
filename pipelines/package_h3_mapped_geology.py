"""Package pinned mapped geology reference shards; never install or publish."""
import argparse
from collections import defaultdict
import hashlib
import json
from pathlib import Path

PIN="24960c8169891e3d2e5fb8ea8b12356970791c1ebd2269a3307c01505371b965"
SOURCE="bae8d5fdca79ead2918126cbe54db85cb6486eafaf3ee9cee18f9ad5c2902a0b"
DATASET="satac-mapped-geology-reference-v1"
FLAGS=("complete_cell_coverage_asserted","age_normalization_performed","present_water_presence_asserted","resource_quantity_asserted","historical_extent_asserted","geometry_repair_performed")
EXPECTED={"4":4011,"5":27452}
ROOT="physical/h3-mapped-geology/v1"


def write(path,value):
    raw=(json.dumps(value,sort_keys=True,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n").encode()
    if len(raw)>512*1024: raise ValueError("asset size limit")
    path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(raw)
    return {"path":path.name,"bytes":len(raw),"sha256":hashlib.sha256(raw).hexdigest()}


def package(report,output):
    report=Path(report);output=Path(output)
    if not 0<report.stat().st_size<=32*1024*1024: raise ValueError("report size")
    raw=report.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=PIN: raise ValueError("report digest")
    d=json.loads(raw)
    if d["format"]!="satac-h3-mapped-geology-candidate-v1" or d["source_discovery_sha256"]!=SOURCE or d["publication_decision"] is not None or any(d[k] is not False for k in FLAGS): raise ValueError("report contract")
    if output.exists(): raise ValueError("output must be new")
    root=output/ROOT
    manifest={"format":"satac-h3-mapped-geology-index-v1","dataset_id":DATASET,"report_sha256":PIN,"source_discovery_sha256":SOURCE,"publication_decision":None,"files":[],"levels":{},**{k:d[k] for k in ("source_layer","attribution","study_window_lonlat","sample_spacing_degrees","source_legend","membership_semantics")}}
    for res,n in EXPECTED.items():
        rows=d["levels"][res]["rows"]
        if len(rows)!=n or len({p["cell_id"] for p in rows})!=n: raise ValueError("cell inventory")
        groups=defaultdict(dict)
        for p in rows: groups[p["cell_id"][:6]][p["cell_id"]]=p
        for prefix,profiles in sorted(groups.items()):
            codes={m["glg"] for p in profiles.values() for m in p["code_memberships"]}
            shard={"format":"satac-h3-mapped-geology-shard-v1","dataset_id":DATASET,"resolution":int(res),"prefix":prefix,"source_report_sha256":PIN,"source_discovery_sha256":SOURCE,"attribution":d["attribution"],"reference_asset_only":True,**{k:False for k in FLAGS},"profiles":profiles,"legend":{k:d["source_legend"][k] for k in sorted(codes)}}
            manifest["files"].append(write(root/f"r{res}-{prefix}.json",shard))
        manifest["levels"][res]={"cells":n,"shards":len(groups)}
    write(root/"index.json",manifest)
    print(json.dumps({"levels":manifest["levels"],"shards":len(manifest["files"]),"largest_shard_bytes":max(f["bytes"] for f in manifest["files"]),"total_shard_bytes":sum(f["bytes"] for f in manifest["files"]),"report_sha256":PIN}))
    return manifest


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("--report",type=Path,required=True);p.add_argument("--output",type=Path,required=True)
    a=p.parse_args();package(a.report,a.output)


if __name__=="__main__": main()
