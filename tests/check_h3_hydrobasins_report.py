"""Independently check the HydroBASINS report against the local source archives.

No source redistribution or publication. Checks conservation, provenance and schema;
does not independently prove geometric classification correctness.
"""
import argparse
from collections import Counter
import hashlib
import json
import math
from pathlib import Path
import h3

REGIONS=("af","as","eu")
COUNTS={"4":4011,"5":27452}
TOTAL=915200
AREA=6371.007180918475**2*math.radians(26)*(math.sin(math.radians(34))-math.sin(math.radians(12)))

def require(condition,message):
    if not condition:
        raise ValueError(message)

def count(x):
    require(type(x) is int and x>=0,"invalid sample count")
    return x

def area(x):
    require(type(x) in (int,float) and math.isfinite(x) and x>=0,"invalid area")
    return x

def verify(report,folder):
    require(report["format"]=="satac-h3-hydrobasins-sampled-v1","format")
    require(report["study_window_lonlat"]==[34,12,60,34] and report["sample_spacing_degrees"]==.025 and report["hydrobasins_level"]==5,"sampling contract")
    require(report["publication_decision"] is None and all(report[k] is False for k in ("complete_cell_coverage_asserted","water_presence_asserted","historical_extent_asserted")),"publication/interpretation")
    sources=report["sources"]
    require(len(sources)==3 and {s["region"] for s in sources}==set(REGIONS),"source regions")
    metadata=report["basins"]
    ids={m["basin_id"] for m in metadata}
    require(len(ids)==len(metadata) and all(len(i)==10 and i.isascii() and i.isdigit() for i in ids),"basin identifiers")
    regions=Counter(m["source_region"] for m in metadata)
    require(set(regions)<=set(REGIONS),"metadata region")
    for s in sources:
        region=s["region"]
        path=Path(folder)/f"hybas_{region}_lev05_v1c.zip"
        require(path.stat().st_size<=96*1024*1024,"archive size limit")
        with path.open("rb") as f:
            digest=hashlib.file_digest(f,"sha256").hexdigest()
        require(s["archive_sha256"]==digest and s["archive_bytes"]==path.stat().st_size,"archive identity")
        require(s["polygons_intersecting_window"]==regions[region],"source basin count")
    require(set(report["levels"])==set(COUNTS),"levels")
    results={}
    for res,expected in COUNTS.items():
        level=report["levels"][res]
        rows=level["rows"]
        cells={row["cell_id"] for row in rows}
        require(len(cells)==len(rows)==expected==level["cells"],"cell inventory size")
        totals=Counter()
        sampled=set()
        covered=multiple=0
        for row in rows:
            c=row["cell_id"]
            require(h3.is_valid_cell(c) and h3.get_resolution(c)==int(res),"invalid cell")
            n=count(row["sample_count"])
            a=area(row["sampled_area_km2"])
            require(n>0 and a>0,"empty sampled cell")
            ns=[count(row[k]) for k in ("assigned_samples","unassigned_samples","ambiguous_samples")]
            require(sum(ns)==n,"cell sample conservation")
            parts=row["basin_memberships"]
            part_ids={p["basin_id"] for p in parts}
            require(len(part_ids)==len(parts) and part_ids<=ids,"duplicate or unknown basin membership")
            require(sum(count(p["sample_count"]) for p in parts)==ns[0],"assigned sample conservation")
            pa=[area(p["sampled_area_km2"]) for p in parts]
            for p,v in zip(parts,pa):
                f=p["sampled_fraction"]
                require(count(p["sample_count"])>0 and v>0 and type(f) in (float,int) and 0<f<=1 and abs(f-v/a)<=2e-8+1e-6/a,"membership area fraction")
            u=area(row["unassigned_area_km2"])
            amb=area(row["ambiguous_area_km2"])
            require((u==0)==(ns[1]==0) and (amb==0)==(ns[2]==0),"unassigned or ambiguous area mismatch")
            require(abs(math.fsum(pa+[u,amb])-a)<=(len(parts)+3)*.000001,"cell area conservation")
            sampled.update(part_ids)
            covered+=bool(parts)
            multiple+=len(parts)>1
            for key,v in zip(("assigned_samples","unassigned_samples","ambiguous_samples"),ns):
                totals[key]+=v
        require(sum(totals.values())==TOTAL and all(totals[k]==level[k] for k in totals),"regional sample conservation")
        require(abs(math.fsum(row["sampled_area_km2"] for row in rows)-AREA)<=len(rows)*.000001,"regional area conservation")
        require(covered==level["cells_with_basin_samples"] and multiple==level["cells_with_multiple_basins"] and len(sampled)==level["distinct_sampled_basins"],"regional membership summaries")
        results[res]={"verified_cells":len(rows),**totals,"sampled_basins":len(sampled)}
    require(all(results["4"][k]==results["5"][k] for k in ("assigned_samples","unassigned_samples","ambiguous_samples","sampled_basins")),"cross-resolution conservation")
    return results

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--report",type=Path,required=True)
    p.add_argument("--archive-dir",type=Path,required=True)
    a=p.parse_args()
    print(json.dumps({"hydrobasins_report_verified":verify(json.loads(a.report.read_text()),a.archive_dir)}))

if __name__=="__main__":
    main()
