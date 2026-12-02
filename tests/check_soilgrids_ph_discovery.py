"""Synthetic raster contract and quantile/mask checks."""
import numpy as np
from rasterio.io import MemoryFile
from rasterio.transform import from_origin
from pipelines.discover_soilgrids_ph import inspect_raster,audit,PROJ,STATS,xml,describe,query,raster_diagnostics,vrt_diagnostics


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
    ev=raster_diagnostics(raw)
    assert ev["nodata"]=="-32768.0" and ev["raw_histogram"]=={"-32768":1,"75":6399}
    assert ev["mask_histogram"]=={"0":1,"255":6399} and ev["mask_zero_raw_histogram"]=={"-32768":1}
    # A TIFF without declared NoData must not be accepted even if all values look plausible.
    with MemoryFile() as mem:
        with mem.open(driver="GTiff",width=80,height=80,count=1,dtype="int16",crs=PROJ.to_wkt(),transform=from_origin(100000,220000,250,250)) as ds:ds.write(np.full((80,80),75,dtype=np.int16),1)
        missing=mem.read()
    assert raster_diagnostics(missing)["nodata"] is None
    reject(lambda:inspect_raster(missing,bounds))
    fixture=b'<VRTDataset rasterXSize="80" rasterYSize="80"><VRTRasterBand dataType="Int16" band="1"><NoDataValue>-32768</NoDataValue><ComplexSource><SourceFilename relativeToVRT="1">sample.tif</SourceFilename><NODATA>-32768</NODATA></ComplexSource></VRTRasterBand></VRTDataset>'
    info=vrt_diagnostics(fixture)
    assert info["dataset_nodata"]==["-32768"] and info["source_nodata_values"]==["-32768"] and info["source_count"]==1
    reject(lambda:vrt_diagnostics(b"<notVRT/>"))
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
