"""Sampled surface gradient on pinned ETOPO 60 arc-second grid.

Central differences use four adjacent raster centers; omit outermost rows
and columns, and invalid stencils. Report surface inclination (including
submerged terrain), not fine-scale land-only slope or historical conditions.
"""
import argparse
from collections import defaultdict
import json
import math
from pathlib import Path

import h3
import numpy as np

from pipelines.h3_relief_area import read_subset, BOUNDS, STEP, LEVELS, RADIUS

PIN="9ce59077bf970f268cee24a9380cf7b73255aac0325fd169be527c5b446047e8"
FLAT_DEG=0.1
MIN_RESULTANT=0.1


def gradient(lat,lon,z):
    if z.shape!=(len(lat),len(lon)) or min(z.shape)<3:
        raise ValueError("invalid raster shape")
    if not np.allclose(np.diff(lat),STEP,rtol=0,atol=1e-5) or not np.allclose(np.diff(lon),STEP,rtol=0,atol=1e-5):
        raise ValueError("unexpected grid spacing")
    valid=np.isfinite(z)&(z>=-12000)&(z<=10000)
    stencil=valid[1:-1,1:-1]&valid[1:-1,:-2]&valid[1:-1,2:]&valid[:-2,1:-1]&valid[2:,1:-1]
    dy=RADIUS*1000*np.radians(lat[2:]-lat[:-2])
    dx=RADIUS*1000*np.cos(np.radians(lat[1:-1,None]))*np.radians(lon[None,2:]-lon[None,:-2])
    east=(z[1:-1,2:]-z[1:-1,:-2])/dx
    north=(z[2:,1:-1]-z[:-2,1:-1])/dy[:,None]
    slope=np.degrees(np.arctan(np.hypot(east,north)))
    # Bearing of negative gradient: clockwise from geographic north.
    aspect=np.mod(np.degrees(np.arctan2(-east,-north)),360.)
    slope=np.where(stencil,slope,np.nan)
    aspect=np.where(stencil&(slope>=FLAT_DEG),aspect,np.nan)
    return slope,aspect


def summarize(lat,lon,z):
    slopes,aspects=gradient(lat,lon,z)
    groups={res:defaultdict(lambda:[0,0,0,0.,0.,0.,0.,math.inf,-math.inf,0.,0.,0.]) for res in LEVELS}
    for y,srow,arow in zip(lat[1:-1],slopes,aspects):
        weight=RADIUS**2*math.radians(STEP)*(math.sin(math.radians(y+STEP/2))-math.sin(math.radians(y-STEP/2)))
        for x,s,a in zip(lon[1:-1],srow,arow):
            good=math.isfinite(s)
            directional=math.isfinite(a)
            for res in LEVELS:
                cell=h3.latlng_to_cell(float(y),float(x),res)
                v=groups[res][cell]
                v[0]+=1
                v[3]+=weight
                if good:
                    v[1]+=1
                    v[4]+=weight
                    v[5]+=weight*float(s)
                    v[6]+=weight*float(s)**2
                    v[7]=min(v[7],float(s))
                    v[8]=max(v[8],float(s))
                if directional:
                    v[2]+=1
                    v[9]+=weight
                    v[10]+=weight*math.sin(math.radians(a))
                    v[11]+=weight*math.cos(math.radians(a))
    levels={}
    for res,group in groups.items():
        rows=[]
        for cell,(count,valid,directional,area,valid_area,total,total2,low,high,dir_area,sin_sum,cos_sum) in sorted(group.items()):
            mean=total/valid_area if valid_area else None
            resultant=min(1.,math.hypot(sin_sum,cos_sum)/dir_area) if dir_area else None
            bearing=math.degrees(math.atan2(sin_sum,cos_sum))%360 if resultant is not None and resultant>=MIN_RESULTANT else None
            rows.append({"cell_id":cell,"sample_count":count,"valid_gradient_samples":valid,
                "directional_samples":directional,"flat_samples":valid-directional,
                "sampled_area_km2":round(area,6),"valid_sampled_area_km2":round(valid_area,6),
                "mean_slope_deg":round(mean,4) if mean is not None else None,
                "stddev_slope_deg":round(math.sqrt(max(0,total2/valid_area-mean**2)),4) if valid_area else None,
                "min_slope_deg":round(low,4) if valid else None,"max_slope_deg":round(high,4) if valid else None,
                "mean_downslope_bearing_deg":round(bearing,3)%360 if bearing is not None else None,
                "direction_resultant":round(resultant,6) if resultant is not None else None})
        assert sum(r["sample_count"] for r in rows)==slopes.size
        levels[str(res)]={"cells":len(rows),"cells_with_valid_gradients":sum(r["valid_gradient_samples"]>0 for r in rows),
            "valid_gradient_samples":sum(r["valid_gradient_samples"] for r in rows),
            "directional_samples":sum(r["directional_samples"] for r in rows),
            "sampled_area_km2":round(math.fsum(v[3] for v in group.values()),3),"rows":rows}
    return levels


def run(path):
    from pipelines.h3_foundation import load_spec
    load_spec()
    lat,lon,z,source=read_subset(path)
    if source["sha256"]!=PIN:
        raise ValueError("ETOPO source digest mismatch")
    return {"format":"satac-h3-surface-gradient-v1","source":source,
        "study_window_lonlat":BOUNDS,"sample_spacing_degrees":STEP,
        "source_sample_count":int(z.size),"interior_sample_count":int((len(lat)-2)*(len(lon)-2)),
        "excluded_outer_sample_count":int(z.size-(len(lat)-2)*(len(lon)-2)),
        "method":"four_neighbor_centered_difference_local_spherical_metric_direct_h3",
        "flat_threshold_deg":FLAT_DEG,"minimum_direction_resultant":MIN_RESULTANT,
        "surface_includes_submerged_terrain":True,"land_only_slope_asserted":False,
        "complete_cell_coverage_asserted":False,"historical_extent_asserted":False,
        "publication_decision":None,"levels":summarize(lat,lon,z)}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--source",type=Path,required=True)
    p.add_argument("--output",type=Path,required=True)
    a=p.parse_args()
    report=run(a.source)
    a.output.write_text(json.dumps(report,ensure_ascii=False,sort_keys=True,allow_nan=False)+"\n",encoding="utf-8")
    print(json.dumps({**report,"levels":{r:{k:v for k,v in data.items() if k!="rows"} for r,data in report["levels"].items()}},ensure_ascii=False))


if __name__=="__main__":
    main()
