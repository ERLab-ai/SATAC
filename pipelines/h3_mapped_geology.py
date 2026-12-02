"""Sample pinned USGS mapped GLG codes; no numeric ages or rock-type inference."""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
import math
from pathlib import Path

import h3
import numpy as np
from shapely import STRtree, contains, points, prepare
from shapely.geometry import box, shape

from pipelines.discover_usgs_bedrock import BOUNDS, BATCH, ATTRIBUTION, LAYER, inspect_batch, inventory, schema_codes

DISCOVERY_SHA="bae8d5fdca79ead2918126cbe54db85cb6486eafaf3ee9cee18f9ad5c2902a0b"
RADIUS=6371.007180918475
STEP=.025
LEVELS=(4,5)
OTHER=("water_code","unmapped","ambiguous","unassigned")


def require(ok,message):
    if not ok: raise ValueError(message)


def read_pinned(path,sha,limit,expected_bytes=None):
    path=Path(path)
    n=path.stat().st_size
    require(0<n<=limit and (expected_bytes is None or n==expected_bytes),"source size mismatch")
    raw=path.read_bytes()
    require(hashlib.sha256(raw).hexdigest()==sha,"source digest mismatch: "+path.name)
    return json.loads(raw)


def load(folder):
    folder=Path(folder)
    d=read_pinned(folder/"report.json",DISCOVERY_SHA,16*1024*1024)
    require(d["format"]=="satac-usgs-bedrock-source-discovery-v1" and d["layer"]==LAYER and d["attribution"]==ATTRIBUTION and d["publication_decision"] is None,"discovery identity")
    require(d["source_features"]==6792 and d["geometry_counts"]=={"intersects_window":6258,"outside_window":534} and d["code_status_counts"]=={"known_legend_code":6773,"water_code":19},"discovery counts")
    names=["schema.json","ids.json"]+[f"batch-{i:04d}.geojson" for i in range(136)]
    require([r["file"] for r in d["responses"]]==names and sum(r["bytes"] for r in d["responses"])==57120414,"source response inventory")
    require({p.name for p in (folder/"raw").iterdir()}==set(names),"raw file inventory")
    def get(i):
        r=d["responses"][i]
        return read_pinned(folder/"raw"/r["file"],r["sha256"],64*1024*1024,r["bytes"])
    legend=schema_codes(get(0)); ids=inventory(get(1))
    require(legend==d["source_legend"] and ids==list(range(1,6793)),"schema/ID mismatch")
    window=box(*BOUNDS); rows=[]; geometries=[]; codes=[]
    for j,start in enumerate(range(0,len(ids),BATCH)):
        b=get(j+2); part=inspect_batch(b,ids[start:start+BATCH],legend)
        rows.extend(part)
        retained={v["source_object_id"]:v for v in part if v["geometry_status"]=="intersects_window"}
        for f in b["features"]:
            v=retained.get(f["properties"]["OBJECTID"])
            if v is not None:
                geometries.append(shape(f["geometry"]).intersection(window));codes.append(v["glg"])
    require(rows==d["source_inventory"] and len(geometries)==6258,"source metadata/geometry inventory mismatch")
    return d,geometries,codes,legend


def sample(geometries,codes,legend,bounds=BOUNDS,step=STEP):
    require(len(geometries)==len(codes)>0,"invalid source index")
    g=np.asarray(geometries,dtype=object);prepare(g);tree=STRtree(g)
    w,s,e,n=bounds;nx,ny=round((e-w)/step),round((n-s)/step)
    xs=w+(np.arange(nx)+.5)*step
    groups={r:defaultdict(lambda:{"bins":defaultdict(lambda:[0,0.]),"same_code_overlap_samples":0}) for r in LEVELS}
    for j in range(ny):
        y=s+(j+.5)*step; p=points(xs,np.full(nx,y));i,k=tree.query(p);keep=contains(g[k],p[i])
        hits=defaultdict(list)
        for a,b in zip(i[keep],k[keep]): hits[int(a)].append(codes[int(b)])
        weight=RADIUS**2*math.radians(step)*(math.sin(math.radians(y+step/2))-math.sin(math.radians(y-step/2)))
        for a,x in enumerate(xs):
            matched=hits.get(a,[]); distinct=set(matched)
            if not distinct: key=("unassigned","")
            elif len(distinct)>1: key=("ambiguous","")
            else:
                code=next(iter(distinct))
                key=("water_code","") if code=="H2O" else ("rock",code) if code in legend else ("unmapped","")
            same=len(matched)>1 and len(distinct)==1
            for r in LEVELS:
                v=groups[r][h3.latlng_to_cell(float(y),float(x),r)]
                b=v["bins"][key];b[0]+=1;b[1]+=weight
                v["same_code_overlap_samples"]+=same
    levels={}
    for r,cells in groups.items():
        rows=[];totals=Counter();code_counts=Counter();overlaps=0
        for cell,v in sorted(cells.items()):
            bins=v["bins"];n=sum(a[0] for a in bins.values());mass=math.fsum(a[1] for a in bins.values())
            parts=[{"glg":k[1],"sample_count":a[0],"sampled_area_km2":round(a[1],6),"sampled_fraction":round(a[1]/mass,8)} for k,a in sorted(bins.items()) if k[0]=="rock"]
            counts={"rock":sum(p["sample_count"] for p in parts)}
            row={"cell_id":cell,"sample_count":n,"sampled_area_km2":round(mass,6),"rock_samples":counts["rock"],"code_memberships":parts,"same_code_overlap_samples":v["same_code_overlap_samples"]}
            for k in OTHER:
                a=bins.get((k,""),[0,0.]);row[k+"_samples"]=a[0];row[k+"_area_km2"]=round(a[1],6);counts[k]=a[0]
            require(sum(counts.values())==n,"cell sample conservation")
            require(abs(math.fsum([p["sampled_area_km2"] for p in parts]+[row[k+"_area_km2"] for k in OTHER])-row["sampled_area_km2"])<=(len(parts)+5)*1e-6,"cell area conservation")
            totals.update(counts);code_counts.update({p["glg"]:p["sample_count"] for p in parts});overlaps+=v["same_code_overlap_samples"];rows.append(row)
        require(sum(totals.values())==nx*ny,"regional sample conservation")
        levels[str(r)]={"cells":len(rows),"sample_counts":dict(totals),"glg_sample_counts":dict(code_counts),"same_code_overlap_samples":overlaps,"rows":rows}
    for field in ("sample_counts","glg_sample_counts","same_code_overlap_samples"):
        require(levels["4"][field]==levels["5"][field],"cross-level conservation: "+field)
    return levels


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--discovery-dir",type=Path,required=True);p.add_argument("--output",type=Path,required=True)
    a=p.parse_args();require(h3.versions()["python"]=="4.3.1","H3 dependency")
    d,g,codes,legend=load(a.discovery_dir)
    levels=sample(g,codes,legend)
    report={"format":"satac-h3-mapped-geology-candidate-v1","source_layer":LAYER,"source_discovery_sha256":DISCOVERY_SHA,"attribution":ATTRIBUTION,"source_features":d["source_features"],"intersecting_features":len(g),"source_legend":legend,"study_window_lonlat":BOUNDS,"sample_spacing_degrees":STEP,"membership_semantics":"unique_raw_GLG_code_at_sample_center; same-code overlaps counted once and flagged; distinct-code overlaps ambiguous","geometry_repair_performed":False,"complete_cell_coverage_asserted":False,"age_normalization_performed":False,"present_water_presence_asserted":False,"resource_quantity_asserted":False,"historical_extent_asserted":False,"publication_decision":None,"levels":levels}
    a.output.write_text(json.dumps(report,sort_keys=True,allow_nan=False)+"\n")
    print(json.dumps({"report_sha256":hashlib.sha256(a.output.read_bytes()).hexdigest(),"levels":{r:{k:v for k,v in l.items() if k!="rows"} for r,l in levels.items()}},sort_keys=True))


if __name__=="__main__":main()
