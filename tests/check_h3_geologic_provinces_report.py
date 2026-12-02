"""Verify the pinned real-source candidate; not an independent geometric classification."""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
import math
from pathlib import Path

import h3

REPORT_SHA="80c9f2de3053eaf748680112e9b185c0817302dff9df31cfd54a998544212645"
SOURCE_SHA="bcdb41047b9fd3f2a84cbf143bc5a916017f74feac9fcd9898cd091ecc50f3d1"
IDS_SHA="8f10fb7f84ab6908bc5a4be1d238ad91330231372c0d38ba69b5b30ad3a6f25d"
EXPECTED={"4":(4011,2767,712),"5":(27452,18839,1898)}
COUNTS={"assigned":639054,"unassigned":276146,"ambiguous":0}
RADIUS=6371.007180918475


def require(ok,message):
    if not ok: raise ValueError(message)


def checked_json(path,digest,limit):
    path=Path(path)
    require(0<path.stat().st_size<=limit,"file size")
    raw=path.read_bytes()
    require(hashlib.sha256(raw).hexdigest()==digest,"digest mismatch: "+path.name)
    return json.loads(raw)


def count(v):
    require(type(v) is int and v>=0,"invalid count")
    return v


def area(v):
    require(type(v) in (int,float) and math.isfinite(v) and v>=0,"invalid area")
    return v


def grid():
    """Independent integer-loop sample grid; compare per-cell counts and bin areas."""
    g={r:defaultdict(lambda:[0,0.]) for r in EXPECTED}
    for j in range(880):
        y=12+(j+.5)*.025
        w=RADIUS**2*math.radians(.025)*(math.sin(math.radians(y+.0125))-math.sin(math.radians(y-.0125)))
        for i in range(1040):
            x=34+(i+.5)*.025
            for r in g:
                v=g[r][h3.latlng_to_cell(y,x,int(r))]; v[0]+=1; v[1]+=w
    return g


def verify(d,source=None,ids=None):
    require(h3.versions()["python"]=="4.3.1","H3 dependency")
    require(d["format"]=="satac-h3-geologic-provinces-candidate-v1" and d["study_window_lonlat"]==[34,12,60,34] and d["sample_spacing_degrees"]==.025 and d["publication_decision"] is None,"report contract")
    require(all(d[k] is False for k in ("geometry_repair_performed","complete_cell_coverage_asserted","resource_quantity_asserted","bedrock_type_asserted","historical_extent_asserted")),"unsupported inference")
    require(d["source"]["geojson_sha256"]==SOURCE_SHA and d["source"]["id_inventory_sha256"]==IDS_SHA and d["source"]["source_features"]==45,"source identity")
    inventory={v["source_object_id"]:v for v in d["source_inventory"]}
    require(len(d["source_inventory"])==45 and set(inventory)==set(range(1,46)),"source inventory")
    require(all(type(i) is int for i in inventory),"source ID type")
    retained={i for i,v in inventory.items() if v["status"]=="retained"}
    require(len(retained)==41 and {i for i,v in inventory.items() if v["status"]=="outside_window"}=={2,3,4,6},"geometry inventory")
    require(inventory[29]["name"]=="Masirah Trough" and 29 in retained,"Masirah inventory")
    require((source is None)==(ids is None),"both sources required together")
    if source is not None:
        from shapely.geometry import shape,box
        s=checked_json(source,SOURCE_SHA,128*1024*1024); i=checked_json(ids,IDS_SHA,1024*1024)
        require(i["objectIdFieldName"]=="OBJECTID" and len(i["objectIds"])==45 and set(i["objectIds"])==set(inventory),"independent source IDs")
        require(s["type"]=="FeatureCollection" and len(s["features"])==45,"source feature count")
        seen=set(); window=box(34,12,60,34)
        for f in s["features"]:
            a=f["properties"]; ident=a["OBJECTID"]; v=inventory[ident]
            require(ident not in seen,"duplicate source ID"); seen.add(ident)
            require(all(v[k]==a[j] for k,j in (("name","NAME"),("pnum","PNUM"),("code","CODE"),("prv2bg_id","PRV2BG_ID"))),"source attributes")
            g=shape(f["geometry"])
            require(g.geom_type in ("Polygon","MultiPolygon") and g.is_valid and not g.is_empty,"source geometry")
            require((g.intersection(window).area>0)==(ident in retained),"source geometry window status")
        require(seen==set(inventory),"source ID coverage")
    g=grid(); summaries={}; by_level={}; areas_by_level={}
    require(set(d["levels"])==set(EXPECTED),"level inventory")
    for r,(cells,covered,multiple) in EXPECTED.items():
        l=d["levels"][r]; rows=l["rows"]
        require(len(rows)==l["cells"]==cells and {v["cell_id"] for v in rows}==set(g[r]),"cell inventory")
        totals=Counter(); basin=Counter(); basin_area=defaultdict(list); seen=set(); coverage=multi=0
        for v in rows:
            c=v["cell_id"]; require(c not in seen and h3.is_valid_cell(c) and h3.get_resolution(c)==int(r),"cell identity"); seen.add(c)
            n=count(v["sample_count"]); a=area(v["sampled_area_km2"])
            require(n==g[r][c][0] and a>0 and abs(a-g[r][c][1])<=1e-6,"cell grid mismatch")
            ns={k:count(v[k+"_samples"]) for k in COUNTS}; require(sum(ns.values())==n,"cell count conservation")
            parts=v["province_memberships"]; mids=set(); pa=[]; pn=0
            for p in parts:
                i=p["source_object_id"]; require(type(i) is int and i in retained and i not in mids,"province membership ID"); mids.add(i)
                k=count(p["sample_count"]); x=area(p["sampled_area_km2"]); f=area(p["sampled_fraction"])
                require(k>0 and x>0 and 0<f<=1 and abs(f-x/a)<=2e-8+1e-6/a,"membership fraction")
                pn+=k; pa.append(x); basin[i]+=k; basin_area[i].append(x)
            require(pn==ns["assigned"],"assigned count conservation")
            u=area(v["unassigned_area_km2"]); b=area(v["ambiguous_area_km2"])
            require((u==0)==(ns["unassigned"]==0) and (b==0)==(ns["ambiguous"]==0),"unassigned/ambiguous mass")
            require(abs(math.fsum(pa+[u,b])-a)<=(len(parts)+3)*1e-6,"cell area conservation")
            totals.update(ns); coverage+=bool(parts); multi+=len(parts)>1
        require(dict(totals)==COUNTS==l["sample_counts"] and set(basin)==retained and (coverage,multi)==(covered,multiple),"regional inventory")
        require(basin[29]==15779,"Masirah sample count")
        by_level[r]=basin; areas_by_level[r]={i:math.fsum(v) for i,v in basin_area.items()}
        summaries[r]={"cells":cells,"assigned_cells":coverage,"multiple_province_cells":multi,"sample_counts":dict(totals),"memberships":sum(len(v["province_memberships"]) for v in rows)}
    require(by_level["4"]==by_level["5"],"per-province cross-level counts")
    delta=max(abs(areas_by_level["4"][i]-areas_by_level["5"][i]) for i in retained)
    require(delta<=.03,"per-province cross-level area")
    return {"format":"satac-geologic-provinces-verification-v1","report_sha256":REPORT_SHA,"raw_source_verified":source is not None,"levels":summaries,"max_cross_level_province_area_delta_km2":delta,"geometric_classification_independently_verified":False,"publication_decision":None}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--report",type=Path,required=True)
    p.add_argument("--source",type=Path); p.add_argument("--ids",type=Path)
    p.add_argument("--output",type=Path)
    a=p.parse_args()
    v=verify(checked_json(a.report,REPORT_SHA,32*1024*1024),a.source,a.ids)
    raw=json.dumps(v,sort_keys=True,allow_nan=False)+"\n"
    if a.output: a.output.write_text(raw)
    print(raw,end="")


if __name__=="__main__": main()
