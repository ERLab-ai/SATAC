"""Discover USGS mapped geology units, preserving source codes and response identity.

No H3 attribution, age normalization, mineral inference, or publication.
"""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen, Request

from shapely.geometry import box, shape
from shapely.validation import explain_validity

LAYER="https://services.arcgis.com/v01gqwM5QqNysAAi/ArcGIS/rest/services/Arabian_Geology/FeatureServer/1"
ATTRIBUTION="U.S. Geological Survey, Pollastro, Karshbaum and Viger (1999), Open-File Report 97-470-B, https://doi.org/10.3133/ofr97470B; geo2bg, https://doi.org/10.5066/P9GI9NS4"
FIELDS=("OBJECTID","GEO2BG_","GEO2BG_ID","GLG")
BOUNDS=(34.,12.,60.,34.)
MAX_IDS=20000
BATCH=50
MAX_BATCH_BYTES=64*1024*1024
MAX_TOTAL_BYTES=512*1024*1024


def require(ok,message):
    if not ok: raise ValueError(message)


def read_response(url,path,limit):
    req=Request(url,headers={"Accept":"application/json","User-Agent":"SATAC-geology-source-discovery/1.0"})
    with urlopen(req,timeout=90) as response:
        raw=response.read(limit+1)
    require(0<len(raw)<=limit,"response size limit")
    d=json.loads(raw)
    require(isinstance(d,dict) and "error" not in d and not d.get("exceededTransferLimit"),"source error or truncated response")
    path.write_bytes(raw)
    return d,{"file":path.name,"url":url,"bytes":len(raw),"sha256":hashlib.sha256(raw).hexdigest()}


def schema_codes(schema):
    require(schema.get("geometryType")=="esriGeometryPolygon" and schema.get("objectIdField")=="OBJECTID" and schema.get("typeIdField")=="GLG","unexpected layer schema")
    fields={v["name"]:v["type"] for v in schema["fields"]}
    require(all(fields.get(k)==v for k,v in zip(FIELDS,("esriFieldTypeOID","esriFieldTypeInteger","esriFieldTypeInteger","esriFieldTypeString"))),"unexpected field schema")
    types={}
    for t in schema["types"]:
        code=t["id"]; name=t["name"]
        require(isinstance(code,str) and code and code not in types and isinstance(name,str) and name,"invalid source code legend")
        types[code]=name
    require(bool(types),"empty source legend")
    return types


def inventory(d):
    require(d.get("objectIdFieldName")=="OBJECTID" and not d.get("exceededTransferLimit") and "error" not in d,"invalid ID inventory")
    ids=d["objectIds"]
    require(isinstance(ids,list) and 0<len(ids)<=MAX_IDS and all(type(i) is int and i>0 for i in ids) and len(set(ids))==len(ids),"invalid source IDs")
    return sorted(ids)


def inspect_batch(d,expected,codes):
    require(d.get("type")=="FeatureCollection" and not d.get("exceededTransferLimit") and "error" not in d,"incomplete GeoJSON")
    crs=d.get("crs")
    require(crs is None or crs.get("properties",{}).get("name") in ("urn:ogc:def:crs:OGC:1.3:CRS84","EPSG:4326","urn:ogc:def:crs:EPSG::4326"),"unexpected CRS")
    rows=[]; seen=set(); window=box(*BOUNDS)
    for f in d["features"]:
        require(f.get("type")=="Feature","invalid feature")
        a=f["properties"]; ident=a["OBJECTID"]; code=a["GLG"]
        require(type(ident) is int and ident>0 and ident not in seen,"duplicate/invalid OBJECTID")
        seen.add(ident)
        require(all(a[k] is None or type(a[k]) is int for k in ("GEO2BG_","GEO2BG_ID")),"invalid legacy ID")
        require(code is None or isinstance(code,str),"invalid GLG")
        m={"source_object_id":ident,"geo2bg_number":a["GEO2BG_"],"geo2bg_id":a["GEO2BG_ID"],"glg":code,
           "source_legend_label":codes.get(code),"code_status":"water_code" if code=="H2O" else "known_legend_code" if code in codes else "unmapped_code"}
        if f.get("geometry") is None:
            rows.append({**m,"geometry_status":"missing_geometry"}); continue
        g=shape(f["geometry"])
        if g.geom_type not in ("Polygon","MultiPolygon") or g.is_empty:
            rows.append({**m,"geometry_status":"unsupported_or_empty_geometry"}); continue
        w,s,e,n=g.bounds
        require(-180<=w<=e<=180 and -90<=s<=n<=90,"coordinates outside lonlat")
        if not g.is_valid:
            rows.append({**m,"geometry_status":"invalid_geometry_excluded","reason":explain_validity(g)}); continue
        clipped=g.intersection(window)
        rows.append({**m,"geometry_status":"intersects_window" if not clipped.is_empty and clipped.area>0 else "outside_window"})
    require(seen==set(expected),"batch ID inventory mismatch")
    return sorted(rows,key=lambda r:r["source_object_id"])


def discover(output):
    output=Path(output)
    output.mkdir(parents=True,exist_ok=False)
    raw=output/"raw";raw.mkdir()
    schema,meta=read_response(LAYER+"?f=json",raw/"schema.json",4*1024*1024)
    codes=schema_codes(schema)
    ids,imeta=read_response(LAYER+"/query?"+urlencode({"where":"1=1","returnIdsOnly":"true","f":"json"}),raw/"ids.json",4*1024*1024)
    expected=inventory(ids)
    responses=[meta,imeta]; rows=[]; total=sum(x["bytes"] for x in responses)
    for start in range(0,len(expected),BATCH):
        batch=expected[start:start+BATCH]
        q={"objectIds":",".join(map(str,batch)),"outFields":",".join(FIELDS),"returnGeometry":"true","outSR":"4326","orderByFields":"OBJECTID","f":"geojson"}
        d,m=read_response(LAYER+"/query?"+urlencode(q),raw/f"batch-{start//BATCH:04d}.geojson",min(MAX_BATCH_BYTES,MAX_TOTAL_BYTES-total))
        total+=m["bytes"];require(total<=MAX_TOTAL_BYTES,"total source size limit")
        responses.append(m);rows.extend(inspect_batch(d,batch,codes))
    require([v["source_object_id"] for v in rows]==expected,"complete source inventory mismatch")
    statuses=Counter(v["geometry_status"] for v in rows)
    code_counts=Counter(v["code_status"] for v in rows)
    legend_counts=Counter(v["glg"] for v in rows if v["glg"] is not None)
    in_window=Counter(v["glg"] for v in rows if v["geometry_status"]=="intersects_window" and v["glg"] is not None)
    report={"format":"satac-usgs-bedrock-source-discovery-v1","layer":LAYER,"attribution":ATTRIBUTION,
            "study_window_lonlat":BOUNDS,"source_features":len(rows),"source_response_bytes":total,
            "responses":responses,"source_legend":codes,"geometry_counts":dict(statuses),"code_status_counts":dict(code_counts),
            "glg_counts":dict(legend_counts),"intersecting_glg_counts":dict(in_window),
            "null_glg_records":sum(v["glg"] is None for v in rows),"source_inventory":rows,
            "geometry_repair_performed":False,"h3_membership_computed":False,"age_normalization_performed":False,
            "present_water_presence_asserted":False,"resource_quantity_asserted":False,"historical_extent_asserted":False,"publication_decision":None}
    (output/"report.json").write_text(json.dumps(report,sort_keys=True,allow_nan=False)+"\n")
    print(json.dumps({k:v for k,v in report.items() if k not in ("source_inventory","responses")},sort_keys=True))
    return report


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output",type=Path,required=True)
    a=p.parse_args();discover(a.output)


if __name__=="__main__":main()
