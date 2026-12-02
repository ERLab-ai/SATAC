"""Package the pinned USGS province report as offline candidate reference shards."""
import argparse
from collections import defaultdict
import hashlib
import json
from pathlib import Path

PIN="80c9f2de3053eaf748680112e9b185c0817302dff9df31cfd54a998544212645"
SOURCE="bcdb41047b9fd3f2a84cbf143bc5a916017f74feac9fcd9898cd091ecc50f3d1"
DATASET="satac-geologic-provinces-reference-v1"
EXPECTED={"4":4011,"5":27452}
MAX_BYTES=512*1024


def write(path,value):
    raw=(json.dumps(value,sort_keys=True,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n").encode()
    if len(raw)>MAX_BYTES: raise ValueError("asset size limit")
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_bytes(raw)
    return {"path":path.name,"bytes":len(raw),"sha256":hashlib.sha256(raw).hexdigest()}


def package(report,output):
    report=Path(report); output=Path(output)
    if not 0<report.stat().st_size<=32*1024*1024: raise ValueError("report size limit")
    raw=report.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=PIN: raise ValueError("report digest mismatch")
    d=json.loads(raw)
    flags=("complete_cell_coverage_asserted","historical_extent_asserted","bedrock_type_asserted","resource_quantity_asserted")
    if d["format"]!="satac-h3-geologic-provinces-candidate-v1" or d["source"]["geojson_sha256"]!=SOURCE or d["publication_decision"] is not None or any(d[k] is not False for k in flags):
        raise ValueError("report contract")
    if output.exists(): raise ValueError("output must be new")
    root=output/"physical/h3-geologic-provinces/v1"
    metadata={str(v["source_object_id"]):v for v in d["source_inventory"] if v["status"]=="retained"}
    if len(metadata)!=41: raise ValueError("source inventory")
    manifest={"format":"satac-h3-geologic-provinces-index-v1","dataset_id":DATASET,"report_sha256":PIN,"source":d["source"],"attribution":d["attribution"],"study_window_lonlat":d["study_window_lonlat"],"sample_spacing_degrees":d["sample_spacing_degrees"],"publication_decision":None,"files":[],"levels":{}}
    for res,expected in EXPECTED.items():
        rows=d["levels"][res]["rows"]
        if len(rows)!=expected or len({r["cell_id"] for r in rows})!=expected: raise ValueError("cell inventory")
        groups=defaultdict(dict)
        for row in rows:
            c=row["cell_id"]; groups[c[:6]][c]=row
        for prefix,profiles in sorted(groups.items()):
            ids={str(m["source_object_id"]) for r in profiles.values() for m in r["province_memberships"]}
            shard={"format":"satac-h3-geologic-provinces-shard-v1","dataset_id":DATASET,"resolution":int(res),"prefix":prefix,"source_report_sha256":PIN,"source_geojson_sha256":SOURCE,"attribution":d["attribution"],"reference_asset_only":True,**{k:False for k in flags},"profiles":profiles,"provinces":{i:metadata[i] for i in sorted(ids)}}
            manifest["files"].append(write(root/f"r{res}-{prefix}.json",shard))
        manifest["levels"][res]={"cells":expected,"shards":len(groups)}
    write(root/"index.json",manifest)
    print(json.dumps({"levels":manifest["levels"],"shards":len(manifest["files"]),"largest_shard_bytes":max(f["bytes"] for f in manifest["files"]),"total_shard_bytes":sum(f["bytes"] for f in manifest["files"]),"report_sha256":PIN}))
    return manifest


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--report",type=Path,required=True); p.add_argument("--output",type=Path,required=True)
    a=p.parse_args(); package(a.report,a.output)


if __name__=="__main__": main()
