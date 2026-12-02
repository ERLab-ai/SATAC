"""Reparse pinned raw responses and independently reconstruct H3-to-center associations."""
import argparse
from bisect import bisect_right
from collections import defaultdict
import hashlib
import json
import math
from pathlib import Path
import h3

from pipelines.nasa_power_native_climate import PARAMETERS, MONTHS, KEYS, XS, YS, PILOT, PILOT_REPORT_SHA, UNITS, WINDOW, ATTRIBUTION, ENDPOINT, LIMIT, tiles, query, validate_tile, merge, pilot_digest, source_id, deg

RADIUS=6371.007180918475


def require(ok,message):
    if not ok: raise ValueError(message)


def verify(folder,links):
    folder=Path(folder);raw=(folder/"report.json").read_bytes();d=json.loads(raw)
    require(d["format"]=="satac-nasa-power-native-climate-candidate-v1" and d["period"]=="2001-01/2025-12" and d["time_standard"]=="LST" and d["units"]==UNITS and d["attribution"]==ATTRIBUTION and d["source_endpoint"]==ENDPOINT,"source contract")
    require(d["study_window_lonlat"]==list(WINDOW) and d["grid_spacing_lonlat_degrees"]==[.625,.5] and d["source_centers"]==1935 and d["source_value_slots"]==50310 and d["missing_sentinel"]=="-999" and d["publication_decision"] is None and d["fine_resolution_claimed"] is False and d["historical_climate_asserted"] is False,"source inventory contract")
    data={p:{} for p in PARAMETERS};duplicates={p:0 for p in PARAMETERS};names=[];total=0
    requested=[(t,b,p) for t,b in tiles() for p in PARAMETERS]
    require(len(d["responses"])==len(requested)==60,"response inventory")
    for r,(tile,bounds,param) in zip(d["responses"],requested):
        name=f"{tile}-{param}.csv";names.append(name)
        require(r["filename"]==name and r["tile"]==tile and r["parameter"]==param and r["bounds_ticks"]==list(bounds) and r["url"]==query(param,bounds),"response identity")
        path=folder/"raw"/name;require(0<path.stat().st_size<=LIMIT,"response size")
        b=path.read_bytes();require(len(b)==r["bytes"] and hashlib.sha256(b).hexdigest()==r["sha256"],"response digest")
        rows,header=validate_tile(b,param,bounds)
        require(header==r["source_header"] and len(rows)==r["rows"],"source metadata");duplicates[param]+=merge(data[param],rows);total+=len(b)
    require({p.name for p in (folder/"raw").iterdir()}==set(names) and total==d["response_bytes"] and duplicates==d["duplicate_rows_checked"],"raw inventory")
    require(all(set(v)==KEYS for v in data.values()),"source centers")
    require(d["pilot_report_sha256"]==PILOT_REPORT_SHA and {p:pilot_digest(data[p]) for p in PARAMETERS}==PILOT==d["pilot_value_sha256"],"pilot identity")
    rows=[{"source_id":source_id(x,y),"lon":deg(x),"lat":deg(y),"values":{p:data[p][x,y] for p in PARAMETERS}} for x,y in sorted(KEYS,key=lambda k:(k[1],k[0]))]
    require(rows==d["rows"],"source row mismatch")
    require(d["missing_values"]=={p:sum(v=="-999" for r in rows for v in r["values"][p].values()) for p in PARAMETERS},"missing values")
    linkraw=Path(links).read_bytes();v=json.loads(linkraw)
    require(v["format"]=="satac-h3-native-climate-links-candidate-v1" and v["source_report_sha256"]==hashlib.sha256(raw).hexdigest() and v["source_centers"]==1935 and v["study_window_lonlat"]==list(WINDOW) and v["period"]==d["period"] and v["sample_spacing_degrees"]==.025 and v["source_grid_spacing_lonlat_degrees"]==[.625,.5] and v["publication_decision"] is None,"link identity")
    require(v["assignment_semantics"]=="nearest_native_grid_center_by_axis_midpoints; ties_east_or_north; spherical_sample_area" and all(v[k] is False for k in ("fine_resolution_claimed","climate_values_aggregated","historical_climate_asserted","complete_cell_coverage_asserted")),"link semantics")
    # Independent midpoint lookup instead of rounding arithmetic.
    xb=[(a+b)//2 for a,b in zip(XS,XS[1:])];yb=[(a+b)//2 for a,b in zip(YS,YS[1:])]
    grid={r:defaultdict(lambda:defaultdict(lambda:[0,0.])) for r in (4,5)}
    ties=0
    for yt in range(961,2720,2):
        lat=yt/80;cy=YS[bisect_right(yb,yt)]
        weight=RADIUS**2*math.radians(.025)*(math.sin(math.radians(lat+.0125))-math.sin(math.radians(lat-.0125)))
        for xt in range(2721,4800,2):
            cx=XS[bisect_right(xb,xt)];ties+=xt in xb;k=source_id(cx,cy)
            for res in grid:
                part=grid[res][h3.latlng_to_cell(lat,xt/80,res)][k];part[0]+=1;part[1]+=weight
    require(v["longitude_midpoint_ties"]==ties==36960 and set(v["levels"])=={"4","5"},"tie or level inventory")
    summaries={};expected_counts={4:(4011,11482,3715),5:(27452,42612,12177)}
    for res,g in grid.items():
        l=v["levels"][str(res)];rows=l["rows"];seen=set();total_count=0;total_links=0;multi=0
        require(len(rows)==len(g)==l["cells"] and {r["cell_id"] for r in rows}==set(g),"cell inventory")
        for r in rows:
            c=r["cell_id"];require(c not in seen and h3.is_valid_cell(c) and h3.get_resolution(c)==res,"cell identity");seen.add(c)
            parts=g[c];n=sum(a[0] for a in parts.values());mass=math.fsum(a[1] for a in parts.values());links=r["source_memberships"]
            require(type(r["sample_count"]) is int and r["sample_count"]==n and math.isfinite(r["sampled_area_km2"]) and abs(r["sampled_area_km2"]-mass)<=1e-6,"cell mass")
            require(len(links)==len(parts) and {p["source_id"] for p in links}==set(parts),"source links")
            for p in links:
                k=p["source_id"];count,area=parts[k]
                require(type(p["sample_count"]) is int and p["sample_count"]==count and math.isfinite(p["sampled_area_km2"]) and abs(p["sampled_area_km2"]-area)<=1e-6 and math.isfinite(p["sampled_fraction"]) and 0<p["sampled_fraction"]<=1 and abs(p["sampled_fraction"]-area/mass)<=1e-8,"link mass")
            total_count+=n;total_links+=len(links);multi+=len(links)>1
        require(total_count==l["sample_count"]==915200 and total_links==l["memberships"] and (len(rows),total_links,multi)==expected_counts[res],"regional mass")
        summaries[str(res)]={"cells":len(rows),"memberships":total_links,"multi_source_cells":multi,"samples":total_count}
    return {"format":"satac-h3-native-climate-verification-v1","source_report_sha256":hashlib.sha256(raw).hexdigest(),"links_sha256":hashlib.sha256(linkraw).hexdigest(),"raw_responses_verified":len(names),"source_centers":1935,"longitude_midpoint_ties":ties,"levels":summaries,"climate_values_aggregated":False,"publication_decision":None}


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("--source-dir",type=Path,required=True);p.add_argument("--links",type=Path,required=True);p.add_argument("--output",type=Path,required=True)
    a=p.parse_args();v=verify(a.source_dir,a.links);a.output.write_text(json.dumps(v,sort_keys=True,allow_nan=False)+"\n");print(json.dumps(v,sort_keys=True))


if __name__=="__main__":main()
