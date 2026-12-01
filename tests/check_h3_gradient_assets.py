"""Compare every packaged gradient value and shard digest to verified report."""
import hashlib
import json
from pathlib import Path
import sys
import h3

def main(report,output):
    raw=Path(report).read_bytes()
    d=json.loads(raw)
    root=Path(output)/"physical/h3-gradient/v1"
    m=json.loads((root/"index.json").read_text())
    assert m["report_sha256"]==hashlib.sha256(raw).hexdigest()
    assert m["publication_decision"] is None
    found={"4":{},"5":{}}
    assert {p.name for p in root.glob("*.json")}=={"index.json",*(x["path"] for x in m["files"])}
    for f in m["files"]:
        raw=(root/f["path"]).read_bytes()
        assert len(raw)==f["bytes"] and hashlib.sha256(raw).hexdigest()==f["sha256"]
        s=json.loads(raw)
        assert s["source_report_sha256"]==m["report_sha256"] and s["reference_asset_only"]
        r=str(s["resolution"])
        for c,p in s["profiles"].items():
            assert c not in found[r] and c.startswith(s["prefix"]) and h3.get_resolution(c)==int(r)
            found[r][c]=p
    for r,rows in found.items():
        assert rows=={p["cell_id"]:p for p in d["levels"][r]["rows"]}
    print(json.dumps({"verified_gradient_profiles":sum(map(len,found.values())),"levels":m["levels"],"report_sha256":m["report_sha256"]}))

if __name__=="__main__": main(*sys.argv[1:])
