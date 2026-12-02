"""Candidate H3 area-weighted associations to native climate centers, not downscaled values."""
import argparse
from collections import defaultdict
import hashlib
import json
import math
from pathlib import Path
import h3

from pipelines.nasa_power_native_climate import KEYS, WINDOW, source_id

RADIUS=6371.007180918475
LEVELS=(4,5)


def require(ok,message):
    if not ok: raise ValueError(message)


def associate(source_report,output):
    raw=Path(source_report).read_bytes();d=json.loads(raw)
    require(d["format"]=="satac-nasa-power-native-climate-candidate-v1" and d["period"]=="2001-01/2025-12" and d["source_centers"]==1935 and d["publication_decision"] is None,"source report contract")
    expected={source_id(x,y) for x,y in KEYS}
    require(len(d["rows"])==len(expected) and {v["source_id"] for v in d["rows"]}==expected,"source center inventory")
    require(h3.versions()["python"]=="4.3.1","H3 dependency")
    groups={r:defaultdict(lambda:defaultdict(lambda:[0,0.])) for r in LEVELS};ties=0
    for j in range(880):
        yt=961+2*j;y=yt/80;cy=(yt+20)//40*40
        weight=RADIUS**2*math.radians(.025)*(math.sin(math.radians(y+.0125))-math.sin(math.radians(y-.0125)))
        for i in range(1040):
            xt=2721+2*i;x=xt/80;cx=(xt+25)//50*50
            require((cx,cy) in KEYS,"sample outside source grid")
            ties+=xt%50==25
            k=source_id(cx,cy)
            for res in LEVELS:
                v=groups[res][h3.latlng_to_cell(y,x,res)][k];v[0]+=1;v[1]+=weight
    levels={}
    for res,cells in groups.items():
        rows=[]
        for cell,parts in sorted(cells.items()):
            n=sum(v[0] for v in parts.values());area=math.fsum(v[1] for v in parts.values())
            rows.append({"cell_id":cell,"sample_count":n,"sampled_area_km2":round(area,6),
                         "source_memberships":[{"source_id":k,"sample_count":v[0],"sampled_area_km2":round(v[1],6),"sampled_fraction":round(v[1]/area,8)} for k,v in sorted(parts.items())]})
        levels[str(res)]={"cells":len(rows),"memberships":sum(len(r["source_memberships"]) for r in rows),"sample_count":sum(r["sample_count"] for r in rows),"rows":rows}
    result={"format":"satac-h3-native-climate-links-candidate-v1","source_report_sha256":hashlib.sha256(raw).hexdigest(),"source_centers":1935,"study_window_lonlat":WINDOW,
            "period":d["period"],"source_grid_spacing_lonlat_degrees":[.625,.5],"sample_spacing_degrees":.025,"assignment_semantics":"nearest_native_grid_center_by_axis_midpoints; ties_east_or_north; spherical_sample_area",
            "longitude_midpoint_ties":ties,"fine_resolution_claimed":False,"climate_values_aggregated":False,"historical_climate_asserted":False,"complete_cell_coverage_asserted":False,"publication_decision":None,"levels":levels}
    raw=(json.dumps(result,sort_keys=True,allow_nan=False)+"\n").encode();Path(output).write_bytes(raw)
    print(json.dumps({"report_sha256":hashlib.sha256(raw).hexdigest(),"longitude_midpoint_ties":ties,"levels":{r:{k:v for k,v in l.items() if k!="rows"} for r,l in levels.items()}},sort_keys=True))


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("--source",type=Path,required=True);p.add_argument("--output",type=Path,required=True)
    a=p.parse_args();associate(a.source,a.output)


if __name__=="__main__":main()
