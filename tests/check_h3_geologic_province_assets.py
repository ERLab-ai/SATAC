"""Compare every candidate shard and its source metadata to the pinned report."""
import hashlib
import json
from pathlib import Path
import sys
import h3

PIN="80c9f2de3053eaf748680112e9b185c0817302dff9df31cfd54a998544212645"


def require(ok,message):
    if not ok: raise ValueError(message)


def verify(report,output):
    raw=Path(report).read_bytes(); require(hashlib.sha256(raw).hexdigest()==PIN,"report digest")
    d=json.loads(raw); root=Path(output)/"physical/h3-geologic-provinces/v1"
    m=json.loads((root/"index.json").read_text())
    require(m["format"]=="satac-h3-geologic-provinces-index-v1" and m["dataset_id"]=="satac-geologic-provinces-reference-v1" and m["report_sha256"]==PIN and m["publication_decision"] is None,"manifest identity")
    require(all(m[k]==d[k] for k in ("source","attribution","study_window_lonlat","sample_spacing_degrees")),"manifest provenance")
    names=[f["path"] for f in m["files"]]
    require(len(names)==len(set(names)) and {p.name for p in root.iterdir()}=={"index.json",*names},"file inventory")
    metadata={str(v["source_object_id"]):v for v in d["source_inventory"] if v["status"]=="retained"}
    found={"4":{},"5":{}}; shards={"4":0,"5":0}
    for f in m["files"]:
        name=f["path"]; require(Path(name).name==name,"path")
        raw=(root/name).read_bytes(); require(len(raw)==f["bytes"]<=512*1024 and hashlib.sha256(raw).hexdigest()==f["sha256"],"shard digest")
        s=json.loads(raw); r=str(s["resolution"])
        require(r in found and name==f"r{r}-{s['prefix']}.json" and len(s["prefix"])==6 and s["format"]=="satac-h3-geologic-provinces-shard-v1" and s["dataset_id"]==m["dataset_id"] and s["source_report_sha256"]==PIN and s["source_geojson_sha256"]==d["source"]["geojson_sha256"] and s["attribution"]==d["attribution"] and s["reference_asset_only"] is True,"shard identity")
        require(all(s[k] is False for k in ("complete_cell_coverage_asserted","historical_extent_asserted","bedrock_type_asserted","resource_quantity_asserted")),"unsupported assertion")
        ids=set(); require(bool(s["profiles"]),"empty shard")
        for c,p in s["profiles"].items():
            require(c==p["cell_id"] and c not in found[r] and c[:6]==s["prefix"] and h3.is_valid_cell(c) and h3.get_resolution(c)==int(r),"cell identity")
            found[r][c]=p; ids.update(str(v["source_object_id"]) for v in p["province_memberships"])
        require(s["provinces"]=={i:metadata[i] for i in ids},"province metadata")
        shards[r]+=1
    require(set(m["levels"])==set(found),"manifest levels")
    for r,rows in found.items():
        require(rows=={p["cell_id"]:p for p in d["levels"][r]["rows"]},"profile mismatch")
        require(m["levels"][r]=={"cells":len(rows),"shards":shards[r]},"level inventory")
    result={"verified_profiles":sum(map(len,found.values())),"verified_shards":sum(shards.values()),"levels":m["levels"],"report_sha256":PIN}
    print(json.dumps(result)); return result


if __name__=="__main__": verify(*sys.argv[1:])
