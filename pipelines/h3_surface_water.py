"""Sample lake polygons and mapped drainage centerlines, not water availability.

Natural Earth 1:10m generalised source. No inference of perennial flow,
historical extent, catchment membership, or completeness of mapped waters.
"""
import argparse
from collections import defaultdict
import hashlib
import io
import json
import math
from pathlib import Path
import zipfile

import h3
import numpy as np
import shapefile
from shapely import make_valid, prepare, union_all
from shapely.geometry import box, shape
from pipelines.h3_land_area import BOUNDS, LEVELS, RADIUS_KM, sample

ROOT="https://naturalearth.s3.amazonaws.com/10m_physical/"
LAKES="ne_10m_lakes"
LINES="ne_10m_rivers_lake_centerlines"
STEP=.005

def parts(g,kind):
    if g.is_empty:
        return
    if g.geom_type==kind:
        yield g
    elif hasattr(g,"geoms"):
        for child in g.geoms:
            yield from parts(child,kind)

def load(folder,stem,kind):
    p=Path(folder)/(stem+".zip")
    if p.stat().st_size>16*1024*1024:
        raise ValueError("archive too large")
    raw=p.read_bytes()
    out=[]
    window=box(*BOUNDS)
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        names=[stem+"."+ext for ext in ("shp","shx","dbf","prj")]
        if sum(z.getinfo(n).file_size for n in names)>100*1024*1024:
            raise ValueError("source too large")
        crs=z.read(names[3]).decode("ascii")
        if not ("WGS" in crs and "1984" in crs and "GEOGCS" in crs):
            raise ValueError("unexpected CRS")
        with shapefile.Reader(shp=io.BytesIO(z.read(names[0])),shx=io.BytesIO(z.read(names[1])),dbf=io.BytesIO(z.read(names[2]))) as reader:
            for rec in reader.iterShapes():
                if not box(*rec.bbox).intersects(window):
                    continue
                g=make_valid(shape(rec.__geo_interface__)).intersection(window)
                out.extend(parts(g,kind))
    return out,{"url":ROOT+p.name,"archive_sha256":hashlib.sha256(raw).hexdigest(),
                "archive_bytes":len(raw),"clipped_parts":len(out),"scale":"1:10m","license":"public domain"}

def distance(a,b):
    x,y=map(math.radians,a)
    xx,yy=map(math.radians,b)
    t=math.sin((yy-y)/2)**2+math.cos(y)*math.cos(yy)*math.sin((xx-x)/2)**2
    return 2*RADIUS_KM*math.asin(min(1.,math.sqrt(t)))

def line_inventory(lines,step=STEP):
    if not math.isfinite(step) or not 0<step<=.025:
        raise ValueError("invalid segment spacing")
    grouped={res:defaultdict(lambda:[0,0.]) for res in LEVELS}
    total=0.
    segments=0
    for line in lines:
        coords=list(line.coords)
        for a,b in zip(coords,coords[1:]):
            if a==b:
                continue
            dx,dy=b[0]-a[0],b[1]-a[1]
            n=max(1,math.ceil(max(abs(dx),abs(dy))/step))
            for i in range(n):
                start=(a[0]+dx*i/n,a[1]+dy*i/n)
                end=(a[0]+dx*(i+1)/n,a[1]+dy*(i+1)/n)
                length=distance(start,end)
                x,y=(start[0]+end[0])/2,(start[1]+end[1])/2
                total+=length
                segments+=1
                for res in LEVELS:
                    row=grouped[res][h3.latlng_to_cell(y,x,res)]
                    row[0]+=1
                    row[1]+=length
    results={}
    for res,g in grouped.items():
        assert abs(sum(v[1] for v in g.values())-total)<1e-6*max(1,total)
        assert sum(v[0] for v in g.values())==segments
        results[str(res)]={"cells":len(g),"segments":segments,"mapped_centerline_km":round(total,6),
            "rows":[{"cell_id":c,"segment_count":v[0],"mapped_centerline_km":round(v[1],6)} for c,v in sorted(g.items())]}
    return results

def run(folder):
    lakes,ls=load(folder,LAKES,"Polygon")
    lines,rs=load(folder,LINES,"LineString")
    if not lakes or not lines:
        raise ValueError("no clipped water source features")
    mask=union_all(lakes)
    prepare(mask)
    lake_levels=sample(mask,.025)
    # Reuse the same polygon center-sampling kernel as land, but rename
    # fields to avoid conflating lake polygons with land. Inspect kernel shape.
    return lake_levels,line_inventory(lines),ls,rs

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--archive-dir",type=Path,required=True)
    p.add_argument("--output",type=Path,required=True)
    a=p.parse_args()
    from pipelines.h3_foundation import load_spec
    load_spec()
    lake,lines,ls,rs=run(a.archive_dir)
    # Explicit source-layer labeling; no generic land fields in water output.
    def rename(value):
        if isinstance(value,list):
            return [rename(x) for x in value]
        if isinstance(value,dict):
            return {k.replace("land","lake_polygon"):rename(v) for k,v in value.items()}
        if isinstance(value,str):
            return value.replace("land","lake_polygon")
        return value
    lake=rename(lake)
    report={"format":"satac-h3-surface-water-v1","sources":{"lake_polygons":ls,"drainage_centerlines":rs},
        "terms":"https://www.naturalearthdata.com/about/terms-of-use/","study_window_lonlat":BOUNDS,
        "polygon_sample_step_degrees":.025,"line_max_segment_step_degrees":STEP,
        "line_method":"clipped_densified_spherical_segment_length_assigned_by_midpoint",
        "lake_method":"unioned_polygon_center_sample_spherical_area_weights",
        "lake_polygon_memberships":lake,"mapped_drainage_centerlines":lines,
        "river_only_length_asserted":False,"perennial_flow_asserted":False,"complete_inventory_asserted":False,
        "historical_extent_asserted":False,"publication_decision":None}
    a.output.write_text(json.dumps(report,sort_keys=True,allow_nan=False)+"\n")
    def compact(v):
        if isinstance(v,dict): return {k:compact(x) for k,x in v.items() if k!="rows"}
        if isinstance(v,list): return [compact(x) for x in v]
        return v
    print(json.dumps(compact(report)))

if __name__=="__main__":
    main()
