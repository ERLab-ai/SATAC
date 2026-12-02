"""Independently compare packaged climate profiles and native records with pinned inputs."""
import argparse
import hashlib
import json
from pathlib import Path
import h3

PIN="4ec799a3e59a9ab8c8c4ce8bdd23a9da2656a68d9768025fa847081ee2638b59"
SOURCE="bd86a1315c8076aa158fe6c8783b9ee00c702f3f16ce005012023853558600df"
META=("attribution","source_endpoint","period","time_standard","units","months","source_grid_spacing_lonlat_degrees","study_window_lonlat","sample_spacing_degrees","assignment_semantics","aggregation_semantics","decimal_places","links_sha256","source_report_sha256")
FLAGS=("fine_resolution_claimed","historical_climate_asserted","complete_cell_coverage_asserted","precipitation_total_asserted")


def require(ok,msg):
    if not ok: raise ValueError(msg)


def load(path,pin):
    b=Path(path).read_bytes();require(hashlib.sha256(b).hexdigest()==pin,"input hash")
    return json.loads(b)


def verify(report,source,output):
    d=load(report,PIN);s=load(source,SOURCE)
    root=Path(output)/"physical/h3-climate/v1";i=json.loads((root/"index.json").read_bytes())
    common={"dataset_id":"satac-h3-climate-reference-v1","profile_report_sha256":PIN,"reference_asset_only":True,**{k:d[k] for k in META},**{k:False for k in FLAGS}}
    require(i["format"]=="satac-h3-climate-index-v1" and i["publication_decision"] is None and all(i[k]==v for k,v in common.items()),"index contract")
    names=[f["path"] for f in i["files"]];require(len(names)==len(set(names))==1228 and {p.name for p in root.iterdir()}=={"index.json",*names},"file inventory")
    expected={r:{p["cell_id"]:p for p in l["rows"]} for r,l in d["levels"].items()}
    native={r["source_id"]:r for r in s["rows"]};seen={"4":set(),"5":set()};shards={"4":0,"5":0};native_seen=set()
    for f in i["files"]:
        n=f["path"];require(Path(n).name==n,"path")
        b=(root/n).read_bytes();require(0<len(b)==f["bytes"]<=512*1024 and hashlib.sha256(b).hexdigest()==f["sha256"],"shard bytes")
        v=json.loads(b);res=str(v["resolution"])
        require(res in expected and n==f"r{res}-{v['prefix']}.json" and v["format"]=="satac-h3-climate-shard-v1" and all(v[k]==x for k,x in common.items()),"shard identity")
        ids=set()
        for c,p in v["profiles"].items():
            require(c not in seen[res] and h3.is_valid_cell(c) and h3.get_resolution(c)==int(res) and c[:6]==v["prefix"] and p==expected[res][c],"profile mismatch")
            seen[res].add(c);ids.update(m["source_id"] for m in p["source_memberships"])
        require(bool(ids) and v["native_centers"]=={k:native[k] for k in ids},"native source mismatch")
        native_seen.update(ids);shards[res]+=1
    for r in expected:
        require(seen[r]==set(expected[r]) and i["levels"][r]=={"cells":len(seen[r]),"shards":shards[r]},"level inventory")
    print(json.dumps({"verified_profiles":sum(map(len,seen.values())),"verified_shards":sum(shards.values()),"native_centers_used":len(native_seen),"verified_value_slots":sum(map(len,seen.values()))*26,"publication_decision":None}))


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    for n in ("report","source","output"):p.add_argument("--"+n,type=Path,required=True)
    a=p.parse_args();verify(a.report,a.source,a.output)
