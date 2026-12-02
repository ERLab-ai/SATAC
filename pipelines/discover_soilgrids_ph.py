"""Bounded discovery of SoilGrids pH prediction layers; no H3 estimates."""
import argparse
import hashlib
import json
import math
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET

import numpy as np
import rasterio
from rasterio.io import MemoryFile
from pyproj import CRS, Transformer

ENDPOINT="https://maps.isric.org/mapserv"
NATIVE="http://www.opengis.net/def/crs/EPSG/0/152160"
PROJ=CRS.from_proj4("+proj=igh +datum=WGS84 +units=m +no_defs")
DEPTHS=("0-5cm","5-15cm")
STATS=("mean","Q0.05","Q0.5","Q0.95")
COVERAGES=tuple(f"phh2o_{d}_{s}" for d in DEPTHS for s in STATS)
ATTRIBUTION="ISRIC — World Soil Information, SoilGrids 2.0, Poggio et al. (2021), https://doi.org/10.5194/soil-7-217-2021; CC BY 4.0"
LIMIT=4*1024*1024


def require(ok,message):
    if not ok: raise ValueError(message)


def query(request,coverage=None,bounds=None):
    args=[("map","/map/phh2o.map"),("SERVICE","WCS"),("VERSION","2.0.1" if request=="GetCoverage" else "2.0.0"),("REQUEST",request)]
    if coverage is not None:
        require(coverage in COVERAGES,"unexpected coverage")
        args.append(("COVERAGEID",coverage))
    if bounds is not None:
        w,s,e,n=bounds
        require(e-w==20000 and n-s==20000,"pilot size")
        args.extend([("FORMAT","GEOTIFF_INT16"),("SUBSET",f"X({w},{e})"),("SUBSET",f"Y({s},{n})"),("SUBSETTINGCRS",NATIVE),("OUTPUTCRS",NATIVE)])
    return ENDPOINT+"?"+urlencode(args)


def xml(raw):
    require(0<len(raw)<=LIMIT and b"<!DOCTYPE" not in raw.upper() and b"<!ENTITY" not in raw.upper(),"unsafe XML")
    root=ET.fromstring(raw)
    require(not any(e.tag.split("}")[-1] in ("ExceptionReport","Exception") for e in root.iter()),"WCS exception")
    return root


def local(root,name):
    return [e for e in root.iter() if e.tag.split("}")[-1]==name]


def describe(raw,coverage):
    root=xml(raw)
    require(root.tag.split("}")[-1]=="CoverageDescriptions","describe response")
    require([e.text.strip() for e in local(root,"CoverageId") if e.text]==[coverage],"coverage identity")
    return {"coverage_id":coverage,"envelopes":[dict(e.attrib) for e in local(root,"Envelope")],
            "offset_vectors":[e.text.strip() for e in local(root,"offsetVector") if e.text],
            "nil_values":[e.text.strip() for e in local(root,"nilValue") if e.text]}


def inspect_raster(raw,bounds):
    require(0<len(raw)<=LIMIT and raw[:4] in (b"II*\x00",b"MM\x00*"),"not TIFF")
    with MemoryFile(raw) as mem, mem.open() as ds:
        require(ds.driver=="GTiff" and ds.count==1 and ds.dtypes==("int16",),"raster contract")
        require(ds.crs is not None and CRS.from_wkt(ds.crs.to_wkt()).equals(PROJ,ignore_axis_order=True),"unexpected CRS")
        t=ds.transform
        require(abs(t.a-250)<1e-6 and abs(t.e+250)<1e-6 and t.b==0 and t.d==0,"unexpected pixel size or rotation")
        require(79<=ds.width<=82 and 79<=ds.height<=82,"unexpected pilot dimensions")
        require(all(abs(a-b)<=250 for a,b in zip(ds.bounds,bounds)),"unexpected pilot extent")
        require(ds.nodata is not None and math.isfinite(ds.nodata) and not 0<=ds.nodata<=140,"missing or ambiguous nodata")
        v=ds.read(1,masked=True);mask=np.ma.getmaskarray(v);valid=np.asarray(v.data)[~mask]
        require(not valid.size or (int(valid.min())>=0 and int(valid.max())<=140),"raw pH outside range")
        meta={"width":ds.width,"height":ds.height,"dtype":ds.dtypes[0],"nodata":ds.nodata,"transform":list(t)[:6],"bounds":list(ds.bounds),
              "crs_wkt":ds.crs.to_wkt(),"valid_pixels":int(valid.size),"nodata_pixels":int(mask.sum()),
              "raw_min":int(valid.min()) if valid.size else None,"raw_max":int(valid.max()) if valid.size else None,
              "raster_scale":ds.scales[0],"raster_offset":ds.offsets[0]}
        require(meta["raster_scale"]==1 and meta["raster_offset"]==0,"unexpected embedded scaling")
        return meta,v.copy()


def audit(arrays):
    a,b,c,d=[arrays[k] for k in STATS]
    mask=[np.ma.getmaskarray(x) for x in (a,b,c,d)]
    common=~np.logical_or.reduce(mask)
    return {"common_valid_pixels":int(common.sum()),
            "mask_disagreement_pixels":int(np.logical_or.reduce([m!=mask[0] for m in mask]).sum()),
            "quantile_order_violations":int(((b.data>c.data)|(c.data>d.data))[common].sum())}


def discover(output):
    output=Path(output);output.mkdir(parents=True,exist_ok=False)
    rawdir=output/"raw";rawdir.mkdir()
    responses=[]
    def fetch(name,url):
        with urlopen(Request(url,headers={"User-Agent":"SATAC-SoilGrids-discovery/1.0"}),timeout=90) as r:
            raw=r.read(LIMIT+1)
        require(0<len(raw)<=LIMIT,"response limit")
        (rawdir/name).write_bytes(raw)
        responses.append({"filename":name,"url":url,"bytes":len(raw),"sha256":hashlib.sha256(raw).hexdigest()})
        return raw
    caps=xml(fetch("capabilities.xml",query("GetCapabilities")))
    ids=sorted({e.text.strip() for e in local(caps,"CoverageId") if e.text})
    require(set(COVERAGES)<=set(ids),"required coverages absent")
    descriptions={k:describe(fetch(k+".xml",query("DescribeCoverage",k)),k) for k in COVERAGES}
    x,y=Transformer.from_crs("EPSG:4326",PROJ,always_xy=True).transform(45,24)
    x,y=round(x/250)*250,round(y/250)*250
    bounds=(x-10000,y-10000,x+10000,y+10000)
    raster_meta={};arrays={};grid=None
    for k in COVERAGES:
        m,v=inspect_raster(fetch(k+".tif",query("GetCoverage",k,bounds)),bounds)
        signature=(m["width"],m["height"],m["transform"],m["crs_wkt"])
        if grid is None:grid=signature
        require(grid==signature,"coverage grids differ")
        raster_meta[k]=m;arrays[k]=v
    audits={d:audit({s:arrays[f"phh2o_{d}_{s}"] for s in STATS}) for d in DEPTHS}
    require(all(a["common_valid_pixels"]>0 for a in audits.values()),"no common valid pilot pixels")
    report={"format":"satac-soilgrids-ph-pilot-v1","attribution":ATTRIBUTION,"endpoint":ENDPOINT,"coverage_ids":ids,
            "pilot_center_lonlat":[45,24],"requested_bounds_native":bounds,"depths_cm":[[0,5],[5,15]],
            "property":"phh2o","raw_unit":"pH x 10","conversion_divisor":10,"requested_pixel_size_m":250,
            "responses":responses,"descriptions":descriptions,"rasters":raster_meta,"depth_audits":audits,
            "global_native_alignment_verified":False,"quantile_aggregation_performed":False,"h3_membership_computed":False,
            "field_measurement_asserted":False,"historical_soil_asserted":False,"agricultural_suitability_asserted":False,"publication_decision":None}
    raw=(json.dumps(report,sort_keys=True,allow_nan=False)+"\n").encode()
    (output/"report.json").write_bytes(raw)
    print(json.dumps({"report_sha256":hashlib.sha256(raw).hexdigest(),"responses":len(responses),"response_bytes":sum(r["bytes"] for r in responses),"depth_audits":audits,"rasters":{k:{a:v for a,v in m.items() if a!="crs_wkt"} for k,m in raster_meta.items()}},sort_keys=True))


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("--output",type=Path,required=True);discover(p.parse_args().output)
