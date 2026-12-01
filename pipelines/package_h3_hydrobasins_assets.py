"""Package the pinned real-source candidate; never install or publish assets."""
import argparse
from collections import defaultdict
import hashlib
import json
from pathlib import Path

REPORT_SHA="3252345db85fcb23eca26cad2f0848b613966fc6e23dccbaef74196b6af43e39"
DATASET="satac-hydrobasins-reference-v1"
EXPECTED={"4":4011,"5":27452}
MAX_BYTES=512*1024


def load(report):
    p=Path(report)
    if p.stat().st_size>32*1024*1024:
        raise ValueError("report size limit")
    raw=p.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=REPORT_SHA:
        raise ValueError("unrecognized HydroBASINS report digest")
    d=json.loads(raw)
    if (d["format"]!="satac-h3-hydrobasins-sampled-v1" or d["publication_decision"] is not None
        or d["hydrobasins_level"]!=5 or d["study_window_lonlat"]!=[34,12,60,34]
        or d["sample_spacing_degrees"]!=.025 or set(d["levels"])!=set(EXPECTED)
        or any(d[k] is not False for k in ("water_presence_asserted","historical_extent_asserted","complete_cell_coverage_asserted"))):
        raise ValueError("report contract mismatch")
    return d


def write(path,value):
    raw=(json.dumps(value,sort_keys=True,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n").encode()
    if len(raw)>MAX_BYTES:
        raise ValueError("asset size limit")
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_bytes(raw)
    return {"path":path.name,"bytes":len(raw),"sha256":hashlib.sha256(raw).hexdigest()}


def package(report,output):
    d=load(report)
    output=Path(output)
    if output.exists():
        raise ValueError("output must not exist")
    root=output/"physical/h3-hydrobasins/v1"
    metadata={b["basin_id"]:b for b in d["basins"]}
    if len(metadata)!=len(d["basins"]):
        raise ValueError("duplicate basin metadata")
    manifest={"format":"satac-h3-hydrobasins-index-v1","dataset_id":DATASET,"report_sha256":REPORT_SHA,
              "sources":d["sources"],"attribution":d["attribution"],"terms":d["terms"],"levels":{},"files":[],"publication_decision":None}
    for res,expected in EXPECTED.items():
        rows=d["levels"][res]["rows"]
        if len(rows)!=expected or len({r["cell_id"] for r in rows})!=expected:
            raise ValueError("unexpected cell inventory")
        groups=defaultdict(dict)
        for row in rows:
            c=row["cell_id"]
            groups[c[:6]][c]=row
        for prefix,group in sorted(groups.items()):
            ids={p["basin_id"] for row in group.values() for p in row["basin_memberships"]}
            shard={"format":"satac-h3-hydrobasins-shard-v1","dataset_id":DATASET,"resolution":int(res),"prefix":prefix,
                   "profiles":group,"basins":{i:metadata[i] for i in sorted(ids)},"source_report_sha256":REPORT_SHA,
                   "reference_asset_only":True,"complete_cell_coverage_asserted":False,"water_presence_asserted":False,"historical_extent_asserted":False}
            manifest["files"].append(write(root/f"r{res}-{prefix}.json",shard))
        manifest["levels"][res]={"cells":expected,"shards":len(groups)}
    write(root/"index.json",manifest)
    print(json.dumps({"levels":manifest["levels"],"shards":len(manifest["files"]),"largest_shard_bytes":max(f["bytes"] for f in manifest["files"]),"total_shard_bytes":sum(f["bytes"] for f in manifest["files"]),"report_sha256":REPORT_SHA}))
    return manifest


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--report",type=Path,required=True)
    p.add_argument("--output",type=Path,required=True)
    a=p.parse_args()
    package(a.report,a.output)


if __name__=="__main__":
    main()
