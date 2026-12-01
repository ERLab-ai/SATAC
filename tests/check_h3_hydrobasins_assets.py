"""Independently compare every candidate shard row and metadata entry to the pinned report."""
import hashlib
import json
from pathlib import Path
import sys
import h3

PIN="3252345db85fcb23eca26cad2f0848b613966fc6e23dccbaef74196b6af43e39"


def require(ok,message):
    if not ok:
        raise ValueError(message)


def verify(report,output):
    raw=Path(report).read_bytes()
    require(hashlib.sha256(raw).hexdigest()==PIN,"report identity")
    d=json.loads(raw)
    root=Path(output)/"physical/h3-hydrobasins/v1"
    m=json.loads((root/"index.json").read_text())
    require(m["format"]=="satac-h3-hydrobasins-index-v1" and m["dataset_id"]=="satac-hydrobasins-reference-v1" and m["report_sha256"]==PIN and m["publication_decision"] is None,"manifest contract")
    require(all(m[k]==d[k] for k in ("sources","attribution","terms")),"source attribution")
    names=[f["path"] for f in m["files"]]
    require(len(names)==len(set(names)) and {p.name for p in root.iterdir()}=={"index.json",*names},"asset inventory")
    metadata={b["basin_id"]:b for b in d["basins"]}
    found={"4":{},"5":{}}
    shards={"4":0,"5":0}
    for f in m["files"]:
        name=f["path"]
        require(Path(name).name==name,"invalid shard path")
        raw=(root/name).read_bytes()
        require(len(raw)==f["bytes"]<=512*1024 and hashlib.sha256(raw).hexdigest()==f["sha256"],"shard digest")
        s=json.loads(raw)
        r=str(s["resolution"])
        require(r in found and name==f"r{r}-{s['prefix']}.json" and s["format"]=="satac-h3-hydrobasins-shard-v1" and s["dataset_id"]==m["dataset_id"] and s["source_report_sha256"]==PIN and s["reference_asset_only"] is True and all(s[k] is False for k in ("complete_cell_coverage_asserted","water_presence_asserted","historical_extent_asserted")),"shard contract")
        ids=set()
        for c,p in s["profiles"].items():
            require(c==p["cell_id"] and c not in found[r] and c[:6]==s["prefix"] and h3.is_valid_cell(c) and h3.get_resolution(c)==int(r),"cell identity")
            found[r][c]=p
            ids.update(b["basin_id"] for b in p["basin_memberships"])
        require(s["basins"]=={i:metadata[i] for i in ids},"basin metadata mismatch")
        shards[r]+=1
    for r,rows in found.items():
        require(rows=={p["cell_id"]:p for p in d["levels"][r]["rows"]},"profile mismatch")
        require(m["levels"][r]=={"cells":len(rows),"shards":shards[r]},"level counts")
    result={"verified_profiles":sum(map(len,found.values())),"verified_shards":sum(shards.values()),"levels":m["levels"],"report_sha256":PIN}
    print(json.dumps(result))
    return result


if __name__=="__main__":
    verify(*sys.argv[1:])
