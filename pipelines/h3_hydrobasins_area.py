"""Sample HydroBASINS v1c level-5 polygon membership within the study window.

No river permanence, flow, water availability, national or historical inference.
Retain unassigned and ambiguous sample mass separately.
"""
import argparse
from collections import Counter, defaultdict
import hashlib
import io
import json
import math
from pathlib import Path
import zipfile

import h3
import numpy as np
import shapefile
from shapely import make_valid, points, STRtree, prepare, contains
from shapely.geometry import box, shape

BOUNDS=(34.,12.,60.,34.)
STEP=.025
RADIUS=6371.007180918475
REGIONS=("af","as","eu")
LEVELS=(4,5)
MAX_ARCHIVE=96*1024*1024
MAX_RAW=350*1024*1024
ROOT="https://data.hydrosheds.org/file/hydrobasins/standard/"
ATTRIBUTION="HydroBASINS v1c, HydroSHEDS; Lehner, B., Grill, G. (2013), Hydrological Processes 27:2171–2186, doi:10.1002/hyp.9740"


def load_archives(folder):
    geometries=[]
    metadata=[]
    sources=[]
    seen=set()
    window=box(*BOUNDS)
    for region in REGIONS:
        stem="hybas_"+region+"_lev05_v1c"
        path=Path(folder)/(stem+".zip")
        if path.stat().st_size>MAX_ARCHIVE:
            raise ValueError("archive too large")
        raw=path.read_bytes()
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            names={}
            for ext in ("shp","shx","dbf","prj"):
                hits=[n for n in z.namelist() if Path(n).name.lower()==stem+"."+ext]
                if len(hits)!=1:
                    raise ValueError("missing or duplicate shapefile component")
                names[ext]=hits[0]
            if sum(z.getinfo(n).file_size for n in names.values())>MAX_RAW:
                raise ValueError("uncompressed source too large")
            crs=z.read(names["prj"]).decode("ascii")
            if not ("WGS" in crs and "1984" in crs and "GEOGCS" in crs):
                raise ValueError("unexpected CRS")
            retained=0
            with shapefile.Reader(shp=io.BytesIO(z.read(names["shp"])),shx=io.BytesIO(z.read(names["shx"])),dbf=io.BytesIO(z.read(names["dbf"]))) as reader:
                for rec in reader.iterShapeRecords():
                    shp=rec.shape
                    if shp.shapeType not in (5,15,25):
                        raise ValueError("unexpected source geometry")
                    if not box(*shp.bbox).intersects(window):
                        continue
                    geom=make_valid(shape(shp.__geo_interface__)).intersection(window)
                    if geom.is_empty or geom.area<=0:
                        continue
                    data=rec.record.as_dict()
                    ident=str(int(data["HYBAS_ID"]))
                    if ident in seen or len(ident)!=10:
                        raise ValueError("invalid or duplicate basin ID")
                    seen.add(ident)
                    geometries.append(geom)
                    metadata.append({"basin_id":ident,"source_region":region,
                        "pfaf_id":str(int(data["PFAF_ID"])),
                        "next_down":str(int(data["NEXT_DOWN"])),
                        "endo_code":int(data["ENDO"]),
                        "source_sub_area_km2":float(data["SUB_AREA"])})
                    retained+=1
            sources.append({"region":region,"url":ROOT+path.name,
                "archive_sha256":hashlib.sha256(raw).hexdigest(),"archive_bytes":len(raw),
                "polygons_intersecting_window":retained})
    if not geometries:
        raise ValueError("no source basins intersect study window")
    return geometries,metadata,sources


def interior_hits(tree, geometries, sample_points):
    """BBox candidates refined with prepared contains (inverse of within)."""
    i,j=tree.query(sample_points)
    keep=contains(geometries[j],sample_points[i])
    return i[keep],j[keep]


def sample(geometries,metadata,bounds=BOUNDS,step=STEP):
    if len(geometries)!=len(metadata) or len(geometries)==0:
        raise ValueError("invalid basin index")
    geometries=np.asarray(geometries,dtype=object)
    prepare(geometries)
    tree=STRtree(geometries)
    w,s,e,n=bounds
    nx,ny=round((e-w)/step),round((n-s)/step)
    xs=w+(np.arange(nx)+.5)*step
    groups={res:defaultdict(lambda:{"samples":0,"area":0.,"unassigned":0,"unassigned_area":0.,"ambiguous":0,"ambiguous_area":0.,"basins":defaultdict(lambda:[0,0.])}) for res in LEVELS}
    for row in range(ny):
        y=s+(row+.5)*step
        hits=interior_hits(tree,geometries,points(xs,np.full(nx,y)))
        matched=defaultdict(set)
        for i,j in zip(*hits):
            matched[int(i)].add(metadata[int(j)]["basin_id"])
        weight=RADIUS**2*math.radians(step)*(math.sin(math.radians(y+step/2))-math.sin(math.radians(y-step/2)))
        for i,x in enumerate(xs):
            ids=matched.get(i,set())
            for res in LEVELS:
                v=groups[res][h3.latlng_to_cell(float(y),float(x),res)]
                v["samples"]+=1
                v["area"]+=weight
                if not ids:
                    v["unassigned"]+=1
                    v["unassigned_area"]+=weight
                elif len(ids)>1:
                    v["ambiguous"]+=1
                    v["ambiguous_area"]+=weight
                else:
                    a=v["basins"][next(iter(ids))]
                    a[0]+=1
                    a[1]+=weight
    levels={}
    for res,g in groups.items():
        rows=[]
        for c,v in sorted(g.items()):
            parts=[{"basin_id":ident,"sample_count":a[0],"sampled_area_km2":round(a[1],6),
                    "sampled_fraction":round(a[1]/v["area"],8)} for ident,a in sorted(v["basins"].items())]
            assigned=sum(a["sample_count"] for a in parts)
            assert assigned+v["unassigned"]+v["ambiguous"]==v["samples"]
            rows.append({"cell_id":c,"sample_count":v["samples"],"sampled_area_km2":round(v["area"],6),
                "assigned_samples":assigned,"unassigned_samples":v["unassigned"],"ambiguous_samples":v["ambiguous"],
                "unassigned_area_km2":round(v["unassigned_area"],6),"ambiguous_area_km2":round(v["ambiguous_area"],6),
                "basin_memberships":parts})
        assert sum(r["sample_count"] for r in rows)==nx*ny
        levels[str(res)]={"cells":len(rows),"cells_with_basin_samples":sum(r["assigned_samples"]>0 for r in rows),
            "cells_with_multiple_basins":sum(len(r["basin_memberships"])>1 for r in rows),
            "assigned_samples":sum(r["assigned_samples"] for r in rows),
            "unassigned_samples":sum(r["unassigned_samples"] for r in rows),
            "ambiguous_samples":sum(r["ambiguous_samples"] for r in rows),
            "distinct_sampled_basins":len({a["basin_id"] for r in rows for a in r["basin_memberships"]}),"rows":rows}
    return levels


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--archive-dir",type=Path,required=True)
    p.add_argument("--output",type=Path,required=True)
    a=p.parse_args()
    from pipelines.h3_foundation import load_spec
    load_spec()
    geometries,metadata,sources=load_archives(a.archive_dir)
    levels=sample(geometries,metadata)
    report={"format":"satac-h3-hydrobasins-sampled-v1","sources":sources,
        "attribution":ATTRIBUTION,"terms":"https://www.hydrosheds.org/products/hydrobasins",
        "hydrobasins_level":5,"study_window_lonlat":BOUNDS,"sample_spacing_degrees":STEP,
        "method":"polygon_interior_center_sample_spherical_bin_area_weights_direct_h3",
        "complete_cell_coverage_asserted":False,"water_presence_asserted":False,
        "historical_extent_asserted":False,"publication_decision":None,
        "basins":metadata,"levels":levels}
    a.output.write_text(json.dumps(report,sort_keys=True,allow_nan=False)+"\n")
    print(json.dumps({**{k:v for k,v in report.items() if k not in ("basins","levels")},
        "source_basins":len(metadata),"levels":{r:{k:v for k,v in d.items() if k!="rows"} for r,d in levels.items()}}))


if __name__=="__main__":
    main()
