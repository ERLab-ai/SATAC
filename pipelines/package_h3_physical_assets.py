"""Build optional static reference assets from the exact verified physical reports.

The existing /physical/ gateway enforces access on every request. This
command only packages an offline candidate; it never installs or publishes it.
"""
import argparse
from collections import defaultdict
import hashlib
import json
import math
from pathlib import Path

from pipelines.h3_physical_profiles import build

DATASET="satac-physical-reference-v1"
PINS={
    "land_report":"8111297a189f9f3358768103abd5dc4f21aad782b893103121fb7c7f5d07d4e5",
    "relief_report":"651e5d7d9eb3230222f03b781c215b142baf8b76a87ed49b44ae900b9cfc4e0c",
    "land_archive":"e547d749445eaa0964aba76738090ec88f5e63c4585122170f98c67a7ea922dc",
    "relief_archive":"9ce59077bf970f268cee24a9380cf7b73255aac0325fd169be527c5b446047e8",
}
EXPECTED={"4":(4013,4011),"5":(27476,27452)}
PREFIX_LENGTH=6
MAX_SHARD_BYTES=512*1024


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def validate_row(row):
    for layer in ("land_samples","relief_samples"):
        value=row[layer]
        if value is None:
            continue
        if value["cell_id"]!=row["cell_id"] or not isinstance(value["sample_count"],int) or value["sample_count"]<=0:
            raise ValueError("invalid sampled cell")
        if not math.isfinite(value["sampled_area_km2"]) or value["sampled_area_km2"]<=0:
            raise ValueError("invalid sampled area")
    a=row["land_samples"]
    if a is not None:
        if not 0<=a["land_samples"]<=a["sample_count"] or not 0<=a["sampled_land_fraction"]<=1:
            raise ValueError("invalid land fraction")
        if a["sample_class"]!=("all_sampled_land" if a["land_samples"]==a["sample_count"] else "no_sampled_land" if not a["land_samples"] else "mixed_samples"):
            raise ValueError("invalid land class")
    b=row["relief_samples"]
    if b is not None:
        if not 0<b["valid_samples"]<=b["sample_count"] or not b["min_m"]<=b["mean_m"]+.001<=b["max_m"]+.002:
            raise ValueError("invalid relief range")


def write(path,value):
    raw=(json.dumps(value,sort_keys=True,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n").encode()
    if len(raw)>MAX_SHARD_BYTES:
        raise ValueError("asset exceeds size bound")
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_bytes(raw)
    return {"path":path.name,"bytes":len(raw),"sha256":hashlib.sha256(raw).hexdigest()}


def package(land_report,relief_report,land_archive,relief_archive,output):
    for key,path in (("land_report",land_report),("relief_report",relief_report),
                     ("land_archive",land_archive),("relief_archive",relief_archive)):
        if digest(path)!=PINS[key]:
            raise ValueError("source digest mismatch: "+key)
    report=build(land_report,relief_report)
    output=Path(output)
    if output.exists():
        raise ValueError("output must be a new directory")
    root=output/"physical"/"h3-profiles"/"v1"
    manifest={"format":"satac-h3-physical-asset-manifest-v1","dataset_id":DATASET,
              "source_pins":PINS,"source_reports":report["sources"],
              "study_window_lonlat":report["study_window_lonlat"],"levels":{},"files":[],
              "publication_decision":None}
    for res,counts in EXPECTED.items():
        level=report["levels"][res]
        if (level["cells"],level["both_layers"])!=counts:
            raise ValueError("unexpected profile count")
        groups=defaultdict(dict)
        for row in level["profiles"]:
            validate_row(row)
            c=row["cell_id"]
            groups[c[:PREFIX_LENGTH]][c]=row
        for prefix,profiles in sorted(groups.items()):
            name="r"+res+"-"+prefix+".json"
            value={"format":"satac-h3-physical-shard-v1","dataset_id":DATASET,
                   "resolution":int(res),"prefix":prefix,"profiles":profiles,
                   "study_window_lonlat":report["study_window_lonlat"],
                   "sources":report["sources"],"complete_cell_coverage_asserted":False,
                   "historical_extent_asserted":False,"reference_asset_only":True}
            item=write(root/name,value)
            manifest["files"].append(item)
        manifest["levels"][res]={"cells":counts[0],"both_layers":counts[1],"shards":len(groups)}
    write(root/"index.json",manifest)
    print(json.dumps({"dataset_id":DATASET,"levels":manifest["levels"],
                      "assets":len(manifest["files"]),"largest_shard_bytes":max(x["bytes"] for x in manifest["files"]),
                      "total_shard_bytes":sum(x["bytes"] for x in manifest["files"]),
                      "publication_decision":None},ensure_ascii=False))
    return manifest


def main():
    p=argparse.ArgumentParser(description=__doc__)
    for name in ("land-report","relief-report","land-archive","relief-archive","output"):
        p.add_argument("--"+name,type=Path,required=True)
    a=p.parse_args()
    package(a.land_report,a.relief_report,a.land_archive,a.relief_archive,a.output)


if __name__=="__main__":
    main()
