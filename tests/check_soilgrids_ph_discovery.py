"""Synthetic raster contract and quantile/mask checks."""
import numpy as np
from rasterio.io import MemoryFile
from rasterio.transform import from_origin
from pipelines.discover_soilgrids_ph import inspect_raster,audit,PROJ,STATS,xml,describe,query


def reject(fn):
    try:fn()
    except ValueError:return
    raise AssertionError("accepted invalid input")


def main():
    bounds=(100000,200000,120000,220000)
    v=np.full((80,80),75,dtype=np.int16);v[0,0]=-32768
    with MemoryFile() as mem:
        with mem.open(driver="GTiff",width=80,height=80,count=1,dtype="int16",crs=PROJ.to_wkt(),transform=from_origin(100000,220000,250,250),nodata=-32768) as ds:ds.write(v,1)
        raw=mem.read()
    meta,a=inspect_raster(raw,bounds)
    assert meta["valid_pixels"]==6399 and meta["nodata_pixels"]==1 and meta["raw_min"]==75
    arrays={s:a.copy() for s in STATS}
    assert audit(arrays)=={"common_valid_pixels":6399,"mask_disagreement_pixels":0,"quantile_order_violations":0}
    arrays["Q0.95"][1,1]=70;arrays["Q0.5"][2,2]=np.ma.masked
    assert audit(arrays)=={"common_valid_pixels":6398,"mask_disagreement_pixels":1,"quantile_order_violations":1}
    reject(lambda:inspect_raster(b"<Exception/>",bounds))
    reject(lambda:inspect_raster(raw,(0,0,20000,20000)))
    reject(lambda:xml(b"<!DOCTYPE a><a/>"))
    reject(lambda:xml(b"<ExceptionReport/>"))
    reject(lambda:describe(b"<CoverageDescriptions><CoverageId>wrong</CoverageId></CoverageDescriptions>","phh2o_0-5cm_mean"))
    reject(lambda:query("GetCoverage","bad",bounds))
    print("PASS: native 250m raster contract, NoData, quantile order audit, XML exception and coverage identity checks")


if __name__=="__main__":main()
