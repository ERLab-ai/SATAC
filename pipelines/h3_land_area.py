"""Area-weighted sampled Natural Earth land-mask inventory on H3.

The rectangular study window is not an Arabian Peninsula or national boundary.
Fractions describe sampled area inside the window, not complete cell polygons.
No historical, legal or water availability inference; no database writes.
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
from shapely import contains_xy, make_valid, prepare, union_all
from shapely.geometry import box, shape

SOURCE="https://naturalearth.s3.amazonaws.com/10m_physical/ne_10m_land.zip"
BOUNDS=(34.,12.,60.,34.)
RADIUS_KM=6371.007180918475
MAX_ARCHIVE=16*1024*1024
LEVELS=(4,5)
STEPS=(0.05,0.025)


def load_land(path):
    path=Path(path)
    if path.stat().st_size>MAX_ARCHIVE:
        raise ValueError("archive too large")
    raw=path.read_bytes()
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        names=set(z.namelist())
        required={"ne_10m_land.shp","ne_10m_land.shx","ne_10m_land.dbf","ne_10m_land.prj"}
        if not required<=names:
            raise ValueError("invalid Natural Earth archive")
        if sum(z.getinfo(n).file_size for n in required)>100*1024*1024:
            raise ValueError("uncompressed archive too large")
        crs=z.read("ne_10m_land.prj").decode("ascii")
        if not ("WGS" in crs and "1984" in crs and "GEOGCS" in crs):
            raise ValueError("unexpected CRS")
        with shapefile.Reader(shp=io.BytesIO(z.read("ne_10m_land.shp")),
                              shx=io.BytesIO(z.read("ne_10m_land.shx")),
                              dbf=io.BytesIO(z.read("ne_10m_land.dbf"))) as reader:
            window=box(*BOUNDS)
            polys=[]
            for record in reader.iterShapes():
                if record.shapeType not in (5,15,25):
                    raise ValueError("nonpolygon source geometry")
                if not box(*record.bbox).intersects(window):
                    continue
                g=make_valid(shape(record.__geo_interface__))
                clipped=g.intersection(window)
                if not clipped.is_empty:
                    polys.append(clipped)
            if not polys:
                raise ValueError("no land in source window")
            land=union_all(polys)
            prepare(land)
    return land,{"url":SOURCE,"archive_sha256":hashlib.sha256(raw).hexdigest(),
                 "archive_bytes":len(raw),"scale":"1:10m","license":"public domain",
                 "terms":"https://www.naturalearthdata.com/about/terms-of-use/"}


def sample(land,step):
    if step not in STEPS:
        raise ValueError("unsupported grid spacing")
    w,s,e,n=BOUNDS
    nx=round((e-w)/step)
    ny=round((n-s)/step)
    xs=w+(np.arange(nx)+.5)*step
    groups={res:defaultdict(lambda:[0,0,0.,0.]) for res in LEVELS}
    for row in range(ny):
        y=s+(row+.5)*step
        ys=np.full(nx,y)
        mask=contains_xy(land,xs,ys)
        # Exact spherical area of a lon/lat sampling bin; assign it to
        # its center's H3 cell and use center land membership only.
        weight=RADIUS_KM**2*math.radians(step)*(math.sin(math.radians(y+step/2))-math.sin(math.radians(y-step/2)))
        for x,is_land in zip(xs,mask):
            for res in LEVELS:
                cell=h3.latlng_to_cell(float(y),float(x),res)
                v=groups[res][cell]
                v[0]+=1
                v[2]+=weight
                if is_land:
                    v[1]+=1
                    v[3]+=weight
    levels={}
    for res,group in groups.items():
        rows=[]
        for cell,(count,land_count,total,land_area) in sorted(group.items()):
            fraction=land_area/total
            kind="all_sampled_land" if land_count==count else "no_sampled_land" if land_count==0 else "mixed_samples"
            rows.append({"cell_id":cell,"sample_count":count,"land_samples":land_count,
                         "sampled_area_km2":round(total,6),"sampled_land_km2":round(land_area,6),
                         "sampled_land_fraction":round(fraction,8),"sample_class":kind,
                         "full_cell_area_km2":h3.cell_area(cell,unit="km^2")})
        assert sum(r["sample_count"] for r in rows)==nx*ny
        levels[str(res)]={"cells":len(rows),"classes":dict(Counter(r["sample_class"] for r in rows)),
                         "sampled_area_km2":round(math.fsum(v[2] for v in group.values()),3),
                         "sampled_land_km2":round(math.fsum(v[3] for v in group.values()),3),"rows":rows}
    return {"step_degrees":step,"sample_count":nx*ny,"levels":levels}


def run(path):
    from pipelines.h3_foundation import load_spec
    load_spec()
    land,source=load_land(path)
    results=[sample(land,step) for step in STEPS]
    comparisons={}
    for res in map(str,LEVELS):
        coarse={r["cell_id"]:r for r in results[0]["levels"][res]["rows"]}
        fine={r["cell_id"]:r for r in results[1]["levels"][res]["rows"]}
        shared=coarse.keys()&fine.keys()
        changes=[abs(coarse[c]["sampled_land_fraction"]-fine[c]["sampled_land_fraction"]) for c in shared]
        comparisons[res]={"shared_cells":len(shared),"fine_only":len(fine.keys()-coarse.keys()),
            "coarse_only":len(coarse.keys()-fine.keys()),
            "mean_absolute_fraction_difference":math.fsum(changes)/len(changes),
            "max_absolute_fraction_difference":max(changes)}
    return {"format":"satac-h3-sampled-land-v1","source":source,"study_window_lonlat":BOUNDS,
            "method":"area_weighted_regular_lonlat_center_sampling_direct_h3",
            "area_model":"H3 authalic sphere","complete_cell_coverage_asserted":False,
            "legal_boundaries_asserted":False,"historical_extent_asserted":False,
            "non_land_not_classified_as_ocean_or_freshwater":True,
            "runs":results,"sensitivity":comparisons,"publication_decision":None}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--archive",type=Path,required=True)
    p.add_argument("--output",type=Path,required=True)
    a=p.parse_args()
    report=run(a.archive)
    a.output.write_text(json.dumps(report,ensure_ascii=False,sort_keys=True)+"\n",encoding="utf-8")
    print(json.dumps({**{k:v for k,v in report.items() if k!="runs"},
        "runs":[{**{k:v for k,v in run.items() if k!="levels"},
          "levels":{res:{k:v for k,v in value.items() if k!="rows"} for res,value in run["levels"].items()}}
          for run in report["runs"]]},ensure_ascii=False))


if __name__=="__main__":
    main()
