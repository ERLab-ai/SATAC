"""Source-pinned ETOPO 2022 relief statistics for sampled H3 study cells.

Native 60 arc-second grid centers, spherical bin-area weights; negative
heights do not imply water. No full-cell extent, historical or slope claim.
"""
import argparse
from collections import defaultdict
import hashlib
import json
import math
from pathlib import Path

import h3
import netCDF4
import numpy as np

SOURCE="https://oceanwatch.pifsc.noaa.gov/erddap/griddap/ETOPO_2022_v1_60s.nc?z%5B6120:1:7439%5D%5B2040:1:3599%5D"
META="https://oceanwatch.pifsc.noaa.gov/erddap/info/ETOPO_2022_v1_60s/index.html"
DOI="https://doi.org/10.25921/fd45-gt74"
BOUNDS=(34.,12.,60.,34.)
STEP=1/60
LEVELS=(4,5)
RADIUS=6371.007180918475
MAX_BYTES=32*1024*1024


def read_subset(path):
    path=Path(path)
    if path.stat().st_size>MAX_BYTES:
        raise ValueError("source exceeds size limit")
    raw=path.read_bytes()
    with netCDF4.Dataset("subset",memory=raw) as d:
        z=d.variables["z"]
        if z.dimensions!=("latitude","longitude") or z.units!="meters":
            raise ValueError("unexpected source dimensions or units")
        lat=np.asarray(d.variables["latitude"][:],dtype=float)
        lon=np.asarray(d.variables["longitude"][:],dtype=float)
        w,s,e,n=BOUNDS
        expected_lat=s+(np.arange(round((n-s)/STEP))+.5)*STEP
        expected_lon=w+(np.arange(round((e-w)/STEP))+.5)*STEP
        if (lat.shape!=expected_lat.shape or lon.shape!=expected_lon.shape
            or not np.allclose(lat,expected_lat,rtol=0,atol=1e-5)
            or not np.allclose(lon,expected_lon,rtol=0,atol=1e-5)):
            raise ValueError("source coordinate grid mismatch")
        values=np.ma.filled(z[:].astype("float64"),np.nan)
    return lat,lon,values,{"url":SOURCE,"metadata":META,"doi":DOI,
        "sha256":hashlib.sha256(raw).hexdigest(),"bytes":len(raw),
        "dataset":"NOAA NCEI ETOPO 2022 v1 60 arc-second ice surface",
        "vertical_datum":"EGM2008 (EPSG:3855)","units":"m"}


def summarize(lat,lon,values):
    if values.shape!=(len(lat),len(lon)):
        raise ValueError("invalid sample shape")
    groups={res:defaultdict(lambda:[0,0,0.,0.,0.,0.,math.inf,-math.inf]) for res in LEVELS}
    for y,row in zip(lat,values):
        weight=RADIUS**2*math.radians(STEP)*(math.sin(math.radians(y+STEP/2))-math.sin(math.radians(y-STEP/2)))
        for x,z in zip(lon,row):
            good=math.isfinite(z) and -12000<=z<=10000
            for res in LEVELS:
                cell=h3.latlng_to_cell(float(y),float(x),res)
                a=groups[res][cell]
                a[0]+=1
                a[2]+=weight
                if good:
                    a[1]+=1
                    a[3]+=weight
                    a[4]+=weight*float(z)
                    a[5]+=weight*float(z)**2
                    a[6]=min(a[6],float(z))
                    a[7]=max(a[7],float(z))
    levels={}
    for res,group in groups.items():
        rows=[]
        for cell,(count,valid,area,valid_area,total,total2,low,high) in sorted(group.items()):
            mean=total/valid_area if valid_area else None
            rows.append({"cell_id":cell,"sample_count":count,"valid_samples":valid,
                "sampled_area_km2":round(area,6),"valid_sampled_area_km2":round(valid_area,6),
                "min_m":low if valid else None,"max_m":high if valid else None,
                "mean_m":round(mean,3) if valid else None,
                "stddev_m":round(math.sqrt(max(0,total2/valid_area-mean**2)),3) if valid else None,
                "relief_range_m":round(high-low,3) if valid else None,
                "full_cell_area_km2":h3.cell_area(cell,unit="km^2")})
        assert sum(a["sample_count"] for a in rows)==values.size
        levels[str(res)]={"cells":len(rows),"cells_with_valid_samples":sum(a["valid_samples"]>0 for a in rows),
            "valid_samples":sum(a["valid_samples"] for a in rows),
            "sampled_area_km2":round(math.fsum(a[2] for a in group.values()),3),
            "rows":rows}
    return levels


def run(path):
    from pipelines.h3_foundation import load_spec
    load_spec()
    lat,lon,z,source=read_subset(path)
    levels=summarize(lat,lon,z)
    return {"format":"satac-h3-etopo-relief-v1","source":source,"study_window_lonlat":BOUNDS,
        "sample_spacing_degrees":STEP,"sample_count":int(z.size),"levels":levels,
        "method":"native_grid_center_direct_h3_spherical_bin_area_weights",
        "complete_cell_coverage_asserted":False,"historical_extent_asserted":False,
        "negative_height_not_water_classification":True,"slope_not_measured":True,
        "publication_decision":None}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--source",type=Path,required=True)
    p.add_argument("--output",type=Path,required=True)
    a=p.parse_args()
    report=run(a.source)
    a.output.write_text(json.dumps(report,ensure_ascii=False,sort_keys=True,allow_nan=False)+"\n",encoding="utf-8")
    print(json.dumps({**report,"levels":{res:{k:v for k,v in data.items() if k!="rows"} for res,data in report["levels"].items()}},ensure_ascii=False))


if __name__=="__main__":
    main()
