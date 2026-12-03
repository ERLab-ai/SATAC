"""Compare bounded native SoilGrids VRT subsets against WCS without guessing NoData.

Parse official VRT as data, fetch only intersecting source TIFFs; never execute
arbitrary VRT XML. No resampling, publication, H3 aggregation or WCS repair.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path
import re
from urllib.request import Request, urlopen
from urllib.parse import quote

import numpy as np
from rasterio.io import MemoryFile
from rasterio.windows import Window
from pyproj import CRS, Transformer

from pipelines.soilgrids_vrt_rect import scoped_rectangles, rectangle_evidence
from pipelines.discover_soilgrids_ph import (
    COVERAGES, DEPTHS, STATS, PROJ, ATTRIBUTION, query, xml, raster_diagnostics, audit
)

BASE="https://files.isric.org/soilgrids/latest/data/phh2o/"
ORIGIN=(-19949750,8361000)
SIZE=(159246,58034)
NODATA=-32768
MEAN_PINS={"phh2o_0-5cm_mean":"28bf9ceef0ee29a2d29926929b1760eddb6749b4f31ed212e8d536a226892f0d",
           "phh2o_5-15cm_mean":"13d606847b751b974d3bc86dee7bb81f3fc773d8d099f07d392a139e3c22db99"}
INTERIOR_WCS_PINS={
    "phh2o_0-5cm_mean":"ed86d353d0268b15a8e0f19c93dea1bb1d87addf26b3e3063befa41912cd310f",
    "phh2o_0-5cm_Q0.05":"c7bcb8fd3e38055982bf36bcd29057144a8d6018c6e5d7b351e2db3abc09e28f",
    "phh2o_0-5cm_Q0.5":"9a34624b4f85440fa3c67dcb6ccacdd6757fa628d564a1b7f0011e8a46ca12f6",
    "phh2o_0-5cm_Q0.95":"94449d51dac4037e4639b2dea658c86229dff8f14b6ea994b249e2a495cfbfb1",
    "phh2o_5-15cm_mean":"d66b61c13042e12812f75fd1f00792ff8016050307f8035956d5eb6ffa7d7cbe",
    "phh2o_5-15cm_Q0.05":"e3920af5f2671f1dac343f75ad34b551ade8691902e9657d115e44f0b8904529",
    "phh2o_5-15cm_Q0.5":"01a81c44d508fc1372dbbe95a364ac00e8d0bf78dbda2669bd8a97fe322789cf",
    "phh2o_5-15cm_Q0.95":"6ef4cb7ae8c8e93a59c20d37d70104b0ad421dd2b19893ae2a50342eead43a6d",
}
# Exact WKT observed in both pinned ISRIC mean-layer VRT manifests.
VRT_WKT='PROJCS["Interrupted_Goode_Homolosine",GEOGCS["GCS_WGS_1984 ellipse",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["Degree",0.017453292519943295]],PROJECTION["Interrupted_Goode_Homolosine"],UNIT["Meter",1]]'
VRT_CRS=CRS.from_wkt(VRT_WKT)
CRS_POINTS=((34,12),(60,12),(34,34),(60,34),(45,24),(39.12,21.5),(0,0),(90,30),(-90,-30))
MAX_MANIFEST=4*1024*1024
MAX_TILE=16*1024*1024
MAX_TOTAL=160*1024*1024


def require(ok,msg):
    if not ok: raise ValueError(msg)


def native_crs(wkt):
    """Allow only the established WCS or pinned VRT CRS representation.

    Legacy WKT omits three zero-valued conversion parameters. CRS.equals can
    reject that representation although its coordinate operation is identical.
    Do not use lossy PROJ-string comparison or change any raster transform.
    """
    require(isinstance(wkt,str) and bool(wkt),"missing native CRS")
    actual=CRS.from_wkt(wkt)
    require(actual.equals(PROJ,ignore_axis_order=True) or actual.equals(VRT_CRS,ignore_axis_order=True),"unexpected native CRS")
    project=Transformer.from_crs("EPSG:4326",actual,always_xy=True)
    reference=Transformer.from_crs("EPSG:4326",PROJ,always_xy=True)
    for lon,lat in CRS_POINTS:
        p=project.transform(lon,lat,errcheck=True);q=reference.transform(lon,lat,errcheck=True)
        require(all(math.isfinite(v) for v in (*p,*q)) and math.dist(p,q)<=1e-6,"native coordinate operation differs")
    return actual


def intersection(a,b):
    x=max(a[0],b[0]);y=max(a[1],b[1])
    e=min(a[0]+a[2],b[0]+b[2]);s=min(a[1]+a[3],b[1]+b[3])
    return (x,y,e-x,s-y) if e>x and s>y else None


def source_path(e,coverage):
    require(coverage in COVERAGES,"unexpected coverage")
    require(e is not None and e.get("relativeToVRT")=="1" and e.text,"source path")
    name=e.text.strip()
    # A single leading ./ has identical relative-path semantics.
    if name.startswith("./"):name=name[2:]
    pattern=re.escape(coverage)+r"/(tileSG-[0-9]{3}-[0-9]{3})/\1_[1-3]-[1-3]\.tif"
    require(re.fullmatch(pattern,name) is not None,"unsafe source path: "+ascii(e.text[:160]))
    return name


def path_evidence(root,coverage):
    """Bounded diagnostics of path syntax, including rejected names; no fetching."""
    result={"total":0,"accepted":0,"rejected":0,"examples":[],"rejected_examples":[],"accepted_subtile_counts":{}}
    for e in root.iter("SourceFilename"):
        result["total"]+=1
        item={"text":(e.text or "")[:160],"relativeToVRT":(e.get("relativeToVRT") or "")[:32]}
        if len(result["examples"])<3:result["examples"].append(item)
        try:
            source_path(e,coverage)
        except ValueError as exc:
            result["rejected"]+=1
            if len(result["rejected_examples"])<5:result["rejected_examples"].append({**item,"error":str(exc)[:500]})
        else:
            result["accepted"]+=1
            suffix=e.text.strip().rsplit("_",1)[1][:-4]
            counts=result["accepted_subtile_counts"]
            counts[suffix]=counts.get(suffix,0)+1
    return result


def parse_manifest(raw,coverage,windows,excluded=None):
    root=xml(raw)
    require(root.tag=="VRTDataset" and root.get("subClass") is None,"VRT contract")
    require((int(root.get("rasterXSize","0")),int(root.get("rasterYSize","0")))==SIZE,"global dimensions")
    native_crs(root.findtext("SRS"))
    require(tuple(float(x) for x in root.findtext("GeoTransform").split(","))==(ORIGIN[0],250,0,ORIGIN[1],0,-250),"global transform")
    bands=root.findall("VRTRasterBand")
    require(len(bands)==1,"band count");band=bands[0]
    require(band.get("band")=="1" and band.get("dataType")=="Int16" and band.get("subClass") is None and band.findtext("NoDataValue")=="-32768","native nodata contract")
    require(root.find("MaskBand") is None and band.find("MaskBand") is None and band.find("HideNoDataValue") is None,"unsupported VRT mask")
    selected={key:[] for key in windows};count=0
    for e in band:
        if e.tag in ("NoDataValue","ColorInterp","Description","Metadata"):continue
        require(e.tag=="ComplexSource","unsupported VRT element")
        count+=1
        require(e.findtext("NODATA")=="-32768" and e.findtext("SourceBand")=="1","source nodata/band")
        require(all(child.tag in ("SourceFilename","SourceBand","SourceProperties","SrcRect","DstRect","NODATA") for child in e),"unsupported source transform")
        name=source_path(e.find("SourceFilename"),coverage)
        mapping=scoped_rectangles(e,windows,SIZE)
        if mapping is None:
            if excluded is not None:
                excluded.append({"source":name,"src":dict(e.find("SrcRect").attrib),"dst":dict(e.find("DstRect").attrib)})
            continue
        src,dst=mapping
        for key,w in windows.items():
            overlap=intersection(dst,w)
            if overlap:selected[key].append((name,src,dst,overlap))
    require(0<count<=10000 and all(len(v)<=4 for v in selected.values()),"source inventory bounds")
    return selected,count


def bounds_for(window):
    x,y,w,h=window
    return (ORIGIN[0]+250*x,ORIGIN[1]-250*(y+h),ORIGIN[0]+250*(x+w),ORIGIN[1]-250*y)


def pilot_windows():
    project=Transformer.from_crs("EPSG:4326",PROJ,always_xy=True)
    out={}
    for name,lon,lat in (("interior",45,24),("coast",39.12,21.5)):
        x,y=project.transform(lon,lat)
        out[name]=(round((x-ORIGIN[0])/250)-40,round((ORIGIN[1]-y)/250)-40,80,80)
    require(bounds_for(out["interior"])==(4855000,2661750,4875000,2681750),"pilot grid changed")
    return out


def native_subset(window,selected,fetch):
    x,y,w,h=window;out=np.full((h,w),NODATA,dtype=np.int16)
    occupied=np.zeros((h,w),dtype=bool)
    for name,src,dst,ov in selected:
        ox,oy,ow,oh=ov
        sub=Window(src[0]+ox-dst[0],src[1]+oy-dst[1],ow,oh)
        raw=fetch(name)
        with MemoryFile(raw) as mem,mem.open() as ds:
            require(ds.driver=="GTiff" and ds.count==1 and ds.dtypes==("int16",) and ds.nodata==NODATA,"native tile contract")
            require(ds.width<=4096 and ds.height<=4096 and ds.crs is not None,"native tile geometry")
            native_crs(ds.crs.to_wkt())
            require(ds.scales==(1.0,) and ds.offsets==(0.0,),"native scaling")
            t=ds.transform
            require((t.a,t.b,t.d,t.e)==(250,0,0,-250),"native pixel grid")
            require(t.c+250*src[0]==ORIGIN[0]+250*dst[0] and t.f-250*src[1]==ORIGIN[1]-250*dst[1],"native tile misalignment")
            require(sub.col_off+ow<=ds.width and sub.row_off+oh<=ds.height,"source window out of bounds")
            a=ds.read(1,window=sub);mask=ds.read_masks(1,window=sub)
            require(a.shape==(oh,ow) and np.array_equal(mask==0,a==NODATA),"native mask mismatch")
            require(np.all((a==NODATA)|((a>=0)&(a<=140))),"native pH range")
        dest=(slice(oy-y,oy-y+oh),slice(ox-x,ox-x+ow))
        require(not occupied[dest].any(),"overlapping VRT sources")
        out[dest]=a;occupied[dest]=True
    return out,int((~occupied).sum())


def compare(native,wcs):
    require(native.shape==wcs.shape,"comparison shape")
    missing=native==NODATA;valid=~missing
    return {"pixels":int(native.size),"native_valid":int(valid.sum()),"native_nodata":int(missing.sum()),
            "native_valid_zero":int(((native==0)&valid).sum()),
            "wcs_valid_match":int(((native==wcs)&valid).sum()),
            "wcs_valid_mismatch":int(((native!=wcs)&valid).sum()),
            "native_nodata_wcs_zero":int((missing&(wcs==0)).sum()),
            "native_nodata_wcs_sentinel":int((missing&(wcs==NODATA)).sum()),
            "native_nodata_wcs_other":int((missing&(wcs!=0)&(wcs!=NODATA)).sum()),
            "native_valid_raw_min":int(native[valid].min()) if valid.any() else None,
            "native_valid_raw_max":int(native[valid].max()) if valid.any() else None}


def discover(output):
    output=Path(output);output.mkdir(parents=True,exist_ok=False)
    responses=[];cache={};total=0
    def fetch(url,limit):
        nonlocal total
        if url in cache:return cache[url]
        with urlopen(Request(url,headers={"User-Agent":"SATAC-SoilGrids-native-pilot/1.0"}),timeout=90) as r:
            require(r.geturl().startswith(("https://files.isric.org/","https://maps.isric.org/")),"unexpected redirect")
            b=r.read(limit+1)
        require(0<len(b)<=limit,"response limit")
        total+=len(b);require(total<=MAX_TOTAL,"pilot aggregate byte budget")
        cache[url]=b;responses.append({"url":url,"bytes":len(b),"sha256":hashlib.sha256(b).hexdigest()})
        return b
    windows=pilot_windows();records={k:{} for k in windows};native_arrays={k:{} for k in windows};manifests={}
    def persist(errors):
        report={"format":"satac-soilgrids-native-ph-comparison-v1","attribution":ATTRIBUTION,
                "windows":{k:{"grid_window":v,"bounds_native":bounds_for(v)} for k,v in windows.items()},
                "native_nodata":NODATA,"native_origin":ORIGIN,"pixel_size_m":250,"conversion_divisor":10,
                "responses":responses,"manifest_inventory":manifests,"comparisons":records,"errors":errors,
                "wcs_repaired":False,"h3_membership_computed":False,"publication_decision":None}
        raw=(json.dumps(report,sort_keys=True,allow_nan=False)+"\n").encode()
        (output/"comparison.json").write_bytes(raw)
        print(json.dumps({"comparison_sha256":hashlib.sha256(raw).hexdigest(),"comparisons":{k:{c:v["counts"] for c,v in m.items()} for k,m in records.items()},"errors":errors,"response_bytes":total},sort_keys=True))
        return raw
    try:
        for coverage in COVERAGES:
            raw=fetch(BASE+coverage+".vrt",MAX_MANIFEST)
            pin=hashlib.sha256(raw).hexdigest()
            if coverage in MEAN_PINS:require(pin==MEAN_PINS[coverage],"mean manifest changed")
            root=xml(raw)
            manifests[coverage]={"sha256":pin,"source_srs_wkt":root.findtext("SRS"),"manifest_validated":False,
                                 "source_path_evidence":path_evidence(root,coverage),
                                 "rectangle_evidence":rectangle_evidence(root,windows)}
            try:
                excluded=[]
                manifests[coverage]["excluded_remote_non_native_mappings"]=excluded
                selected,count=parse_manifest(raw,coverage,windows,excluded)
            except Exception:
                # Preserve the exact bounded public source manifest as inert XML
                # for diagnosis, never open as an executable GDAL VRT.
                (output/"failed-manifest.vrt.xml").write_bytes(raw)
                manifests[coverage]["failed_manifest_file"]="failed-manifest.vrt.xml"
                raise
            manifests[coverage].update({"manifest_validated":True,"source_count":count,"selected_sources":{k:[v[0] for v in s] for k,s in selected.items()}})
            for key,win in windows.items():
                a,unoccupied=native_subset(win,selected[key],lambda name:fetch(BASE+quote(name,safe="/"),MAX_TILE))
                b=fetch(query("GetCoverage",coverage,bounds_for(win)),4*1024*1024)
                evidence=raster_diagnostics(b)
                with MemoryFile(b) as mem,mem.open() as ds:
                    require(ds.crs is not None,"WCS CRS")
                    native_crs(ds.crs.to_wkt())
                    require(ds.shape==a.shape and tuple(ds.bounds)==bounds_for(win) and ds.transform.b==ds.transform.d==0 and ds.transform.a==250 and ds.transform.e==-250,"WCS comparison grid")
                    wcs=ds.read(1)
                counts=compare(a,wcs)
                records[key][coverage]={"counts":counts,"unoccupied_vrt_pixels":unoccupied,"wcs_evidence":evidence,
                                        "previous_wcs_bytes_match":hashlib.sha256(b).hexdigest()==INTERIOR_WCS_PINS[coverage] if key=="interior" else None}
                native_arrays[key][coverage]=a
                persist([])
        require(all(len(r)==8 for r in records.values()),"coverage inventory")
        require(all(r["previous_wcs_bytes_match"] is True for r in records["interior"].values()),"interior WCS response changed; review source bytes")
        require(all(r["counts"]["wcs_valid_mismatch"]==0 and r["counts"]["native_nodata_wcs_other"]==0 for v in records.values() for r in v.values()),"WCS/native disagreement")
        require(all(r["counts"]["native_valid"]>0 for v in records.values() for r in v.values()),"no native valid data")
        require(all(r["counts"]["native_nodata"]>0 for r in records["coast"].values()),"coastal NoData not exercised")
        audits={key:{d:audit({s:np.ma.masked_equal(arrays[f"phh2o_{d}_{s}"],NODATA) for s in STATS}) for d in DEPTHS} for key,arrays in native_arrays.items()}
        require(all(a["common_valid_pixels"]>0 and a["quantile_order_violations"]==0 for v in audits.values() for a in v.values()),"native quantile audit")
        comparison=persist([])
        result={"format":"satac-soilgrids-native-ph-pilot-candidate-v1","comparison_sha256":hashlib.sha256(comparison).hexdigest(),
                "attribution":ATTRIBUTION,"native_nodata":NODATA,"conversion_divisor":10,"pixel_size_m":250,
                "windows":{k:{"bounds_native":bounds_for(windows[k]),"raw_values":{c:a.tolist() for c,a in v.items()}} for k,v in native_arrays.items()},
                "depth_audits":audits,"h3_membership_computed":False,"quantile_aggregation_performed":False,"field_measurement_asserted":False,"publication_decision":None}
        raw=(json.dumps(result,sort_keys=True,allow_nan=False)+"\n").encode();(output/"native-pilot.json").write_bytes(raw)
        print(json.dumps({"native_pilot_sha256":hashlib.sha256(raw).hexdigest(),"depth_audits":audits,"publication_decision":None},sort_keys=True))
    except Exception as exc:
        persist([{"type":type(exc).__name__,"message":str(exc)[:500]}])
        raise


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("--output",type=Path,required=True);discover(p.parse_args().output)
