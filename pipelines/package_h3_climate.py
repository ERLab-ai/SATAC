"""Package pinned H3 climate profiles and native center records, without publication."""
import argparse
from collections import defaultdict
import hashlib
import json
from pathlib import Path

PIN="4ec799a3e59a9ab8c8c4ce8bdd23a9da2656a68d9768025fa847081ee2638b59"
SOURCE="bd86a1315c8076aa158fe6c8783b9ee00c702f3f16ce005012023853558600df"
ROOT="physical/h3-climate/v1"
FLAGS=("fine_resolution_claimed","historical_climate_asserted","complete_cell_coverage_asserted","precipitation_total_asserted")
META=("attribution","source_endpoint","period","time_standard","units","months","source_grid_spacing_lonlat_degrees","study_window_lonlat","sample_spacing_degrees","assignment_semantics","aggregation_semantics","decimal_places","links_sha256","source_report_sha256")


def read(path,pin):
    path=Path(path)
    if not 0<path.stat().st_size<=32*1024*1024: raise ValueError("input size")
    raw=path.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=pin: raise ValueError("input digest")
    return json.loads(raw)


def write(path,value):
    raw=(json.dumps(value,sort_keys=True,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n").encode()
    if len(raw)>512*1024: raise ValueError("asset size")
    path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(raw)
    return {"path":path.name,"bytes":len(raw),"sha256":hashlib.sha256(raw).hexdigest()}


def package(report,source,output):
    d=read(report,PIN);s=read(source,SOURCE);output=Path(output)
    if output.exists(): raise ValueError("output must be new")
    if d["format"]!="satac-h3-climate-profiles-candidate-v1" or d["source_report_sha256"]!=SOURCE or d["publication_decision"] is not None or any(d[k] is not False for k in FLAGS): raise ValueError("report contract")
    native={r["source_id"]:r for r in s["rows"]}
    if len(native)!=1935: raise ValueError("native inventory")
    root=output/ROOT
    common={"dataset_id":"satac-h3-climate-reference-v1","profile_report_sha256":PIN,"reference_asset_only":True,**{k:d[k] for k in META},**{k:False for k in FLAGS}}
    index={**common,"format":"satac-h3-climate-index-v1","publication_decision":None,"files":[],"levels":{}}
    for res,n in (("4",4011),("5",27452)):
        rows=d["levels"][res]["rows"]
        if len(rows)!=n or len({r["cell_id"] for r in rows})!=n: raise ValueError("cell inventory")
        groups=defaultdict(dict)
        for r in rows: groups[r["cell_id"][:6]][r["cell_id"]]=r
        for prefix,profiles in sorted(groups.items()):
            ids={m["source_id"] for r in profiles.values() for m in r["source_memberships"]}
            shard={**common,"format":"satac-h3-climate-shard-v1","resolution":int(res),"prefix":prefix,"profiles":profiles,"native_centers":{k:native[k] for k in sorted(ids)}}
            index["files"].append(write(root/f"r{res}-{prefix}.json",shard))
        index["levels"][res]={"cells":n,"shards":len(groups)}
    write(root/"index.json",index)
    print(json.dumps({"levels":index["levels"],"shards":len(index["files"]),"largest_shard_bytes":max(f["bytes"] for f in index["files"]),"total_shard_bytes":sum(f["bytes"] for f in index["files"])}))
    return index


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    for n in ("report","source","output"):p.add_argument("--"+n,type=Path,required=True)
    a=p.parse_args();package(a.report,a.source,a.output)
