"""USGS province reference sampling; no resource, bedrock or historical inference."""
import argparse
from collections import defaultdict, Counter
import hashlib
import json
import math
from pathlib import Path

import h3
import numpy as np
from shapely import STRtree, contains, points, prepare
from shapely.geometry import box, shape
from shapely.validation import explain_validity

LAYER="https://services.arcgis.com/v01gqwM5QqNysAAi/ArcGIS/rest/services/Arabian_Geology/FeatureServer/0"
QUERY=LAYER+"/query?where=1%3D1&outFields=OBJECTID%2CNAME%2CPNUM%2CCODE%2CPRV2BG_ID&returnGeometry=true&outSR=4326&orderByFields=OBJECTID&f=geojson"
IDS=LAYER+"/query?where=1%3D1&returnIdsOnly=true&f=json"
ATTRIBUTION="U.S. Geological Survey, Pollastro, Karshbaum and Viger (1999), Open-File Report 97-470-B, https://doi.org/10.3133/ofr97470B"
BOUNDS=(34.,12.,60.,34.)
STEP=.025
RADIUS=6371.007180918475
LEVELS=(4,5)


def require(ok,message):
    if not ok:
        raise ValueError(message)


def read(path,limit):
    path=Path(path)
    require(0<path.stat().st_size<=limit,"source size limit")
    raw=path.read_bytes()
    return json.loads(raw),hashlib.sha256(raw).hexdigest()


def load(source,ids,bounds=BOUNDS):
    d,sha=read(source,128*1024*1024)
    inv,ish=read(ids,1024*1024)
    require(d.get("type")=="FeatureCollection" and not d.get("exceededTransferLimit") and "error" not in d,"incomplete GeoJSON")
    require(inv.get("objectIdFieldName")=="OBJECTID" and not inv.get("exceededTransferLimit") and "error" not in inv,"invalid ID inventory")
    expected=inv["objectIds"]
    require(isinstance(expected,list) and expected and all(type(i) is int and i>0 for i in expected) and len(set(expected))==len(expected),"invalid source IDs")
    crs=d.get("crs")
    require(crs is None or crs.get("properties",{}).get("name") in ("urn:ogc:def:crs:OGC:1.3:CRS84","EPSG:4326","urn:ogc:def:crs:EPSG::4326"),"unexpected CRS")
    rows=[]; geometries=[]; metadata=[]; seen=set(); window=box(*bounds)
    for f in d["features"]:
        require(f.get("type")=="Feature","invalid feature")
        a=f["properties"]; ident=a["OBJECTID"]
        require(type(ident) is int and ident>0 and ident not in seen,"duplicate/invalid OBJECTID")
        seen.add(ident)
        require(isinstance(a["NAME"],str) and a["NAME"].strip(),"missing province name")
        m={"source_object_id":ident,"name":a["NAME"],"pnum":a["PNUM"],"code":a["CODE"],"prv2bg_id":a["PRV2BG_ID"]}
        require(all(v is None or type(v) is int for v in (m["pnum"],m["code"],m["prv2bg_id"])),"invalid source code")
        g=shape(f["geometry"])
        require(g.geom_type in ("Polygon","MultiPolygon") and not g.is_empty,"unexpected geometry")
        w,s,e,n=g.bounds
        require(-180<=w<=e<=180 and -90<=s<=n<=90,"coordinates outside lonlat")
        if not g.is_valid:
            rows.append({**m,"status":"invalid_geometry_excluded","reason":explain_validity(g)})
            continue
        clipped=g.intersection(window)
        if clipped.is_empty or clipped.area<=0:
            rows.append({**m,"status":"outside_window"}); continue
        rows.append({**m,"status":"retained"}); geometries.append(clipped); metadata.append(m)
    require(seen==set(expected),"source ID inventory mismatch")
    require(bool(geometries),"no valid intersecting province")
    return geometries,metadata,sorted(rows,key=lambda r:r["source_object_id"]),{"geojson_sha256":sha,"id_inventory_sha256":ish,"source_features":len(seen),"query":QUERY,"inventory_query":IDS}


def sample(geometries,metadata,bounds=BOUNDS,step=STEP):
    require(len(geometries)==len(metadata)>0,"invalid index")
    g=np.asarray(geometries,dtype=object); prepare(g); tree=STRtree(g)
    w,s,e,n=bounds; nx,ny=round((e-w)/step),round((n-s)/step)
    xs=w+(np.arange(nx)+.5)*step
    groups={r:defaultdict(lambda:defaultdict(lambda:[0,0.])) for r in LEVELS}
    for j in range(ny):
        y=s+(j+.5)*step; p=points(xs,np.full(nx,y)); i,k=tree.query(p); keep=contains(g[k],p[i])
        matches=defaultdict(set)
        for a,b in zip(i[keep],k[keep]): matches[int(a)].add(metadata[int(b)]["source_object_id"])
        weight=RADIUS**2*math.radians(step)*(math.sin(math.radians(y+step/2))-math.sin(math.radians(y-step/2)))
        for a,x in enumerate(xs):
            ids=matches[a]; category=str(next(iter(ids))) if len(ids)==1 else "ambiguous" if ids else "unassigned"
            for r in LEVELS:
                v=groups[r][h3.latlng_to_cell(float(y),float(x),r)][category]; v[0]+=1; v[1]+=weight
    levels={}
    for r,cells in groups.items():
        rows=[]; totals=Counter()
        for c,bins in sorted(cells.items()):
            mass=sum(v[1] for v in bins.values()); count=sum(v[0] for v in bins.values())
            parts=[{"source_object_id":int(k),"sample_count":v[0],"sampled_area_km2":round(v[1],6),"sampled_fraction":round(v[1]/mass,8)} for k,v in sorted(bins.items()) if k not in ("unassigned","ambiguous")]
            u=bins.get("unassigned",[0,0.]); a=bins.get("ambiguous",[0,0.]); assigned=sum(p["sample_count"] for p in parts)
            require(assigned+u[0]+a[0]==count,"cell sample conservation")
            rows.append({"cell_id":c,"sample_count":count,"sampled_area_km2":round(mass,6),"assigned_samples":assigned,"unassigned_samples":u[0],"ambiguous_samples":a[0],"unassigned_area_km2":round(u[1],6),"ambiguous_area_km2":round(a[1],6),"province_memberships":parts})
            totals.update(assigned=assigned,unassigned=u[0],ambiguous=a[0])
        require(sum(totals.values())==nx*ny,"regional sample conservation")
        levels[str(r)]={"cells":len(rows),"sample_counts":dict(totals),"rows":rows}
    require(levels["4"]["sample_counts"]==levels["5"]["sample_counts"],"cross-level conservation")
    return levels


def main():
    p=argparse.ArgumentParser(description=__doc__)
    for name in ("source","ids","output"): p.add_argument("--"+name,type=Path,required=True)
    a=p.parse_args()
    require(h3.versions()["python"]=="4.3.1","H3 dependency")
    g,m,inventory,source=load(a.source,a.ids)
    levels=sample(g,m)
    report={"format":"satac-h3-geologic-provinces-candidate-v1","source":source,"attribution":ATTRIBUTION,"source_inventory":inventory,"study_window_lonlat":BOUNDS,"sample_spacing_degrees":STEP,"geometry_repair_performed":False,"complete_cell_coverage_asserted":False,"resource_quantity_asserted":False,"bedrock_type_asserted":False,"historical_extent_asserted":False,"publication_decision":None,"levels":levels}
    a.output.write_text(json.dumps(report,sort_keys=True,allow_nan=False)+"\n")
    print(json.dumps({"source":source,"geometry_status":dict(Counter(r["status"] for r in inventory)),"levels":{k:{a:b for a,b in v.items() if a!="rows"} for k,v in levels.items()}}))


if __name__=="__main__": main()
