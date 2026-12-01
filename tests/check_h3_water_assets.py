"""Check every packaged cell against the reproducible source report."""
import hashlib
import json
from pathlib import Path
import sys
import h3
from pipelines.package_h3_water_assets import load

def main(folder,output):
    d,sha=load(folder)
    root=Path(output)/"physical/h3-water/v1"
    m=json.loads((root/"index.json").read_text())
    assert m["report_sha256"]==sha and m["publication_decision"] is None
    assert {p.name for p in root.glob("*.json")}=={"index.json",*(x["path"] for x in m["files"])}
    found={"4":{},"5":{}}
    for item in m["files"]:
        raw=(root/item["path"]).read_bytes()
        assert hashlib.sha256(raw).hexdigest()==item["sha256"] and len(raw)==item["bytes"]
        shard=json.loads(raw)
        r=str(shard["resolution"])
        assert shard["source_report_sha256"]==sha and shard["reference_asset_only"]
        for c,p in shard["profiles"].items():
            assert c.startswith(shard["prefix"]) and c not in found[r] and h3.get_resolution(c)==int(r)
            found[r][c]=p
    for r,rows in found.items():
        lake={p["cell_id"]:p for p in d["lake_polygon_memberships"]["levels"][r]["rows"]}
        lines={p["cell_id"]:p for p in d["mapped_drainage_centerlines"][r]["rows"]}
        assert set(rows)==set(lake)|set(lines)
        for c,p in rows.items():
            assert p=={"cell_id":c,"lake_samples":lake.get(c),"mapped_centerlines":lines.get(c)}
    print(json.dumps({"verified_water_profiles":sum(map(len,found.values())),"levels":m["levels"],"report_sha256":sha}))

if __name__=="__main__": main(*sys.argv[1:])
