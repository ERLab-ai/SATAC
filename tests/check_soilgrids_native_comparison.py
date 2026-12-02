"""Synthetic native mosaic and WCS nodata comparison checks."""
import numpy as np
from rasterio.io import MemoryFile
from rasterio.transform import from_origin
from xml.etree import ElementTree as ET
from pipelines.discover_soilgrids_ph import PROJ
from pipelines.compare_soilgrids_native import (ORIGIN,NODATA,intersection,source_path,native_subset,compare,pilot_windows,bounds_for)


def reject(fn):
    try:fn()
    except ValueError:return
    raise AssertionError("invalid data accepted")


def main():
    assert intersection((0,0,2,2),(1,1,2,2))==(1,1,1,1)
    assert intersection((0,0,1,1),(1,1,1,1)) is None
    assert bounds_for(pilot_windows()["interior"])==(4855000,2661750,4875000,2681750)
    coverage="phh2o_0-5cm_mean"
    assert source_path(ET.fromstring(f'<SourceFilename relativeToVRT="1">{coverage}/tile.tif</SourceFilename>'),coverage)==coverage+"/tile.tif"
    reject(lambda:source_path(ET.fromstring(f'<SourceFilename relativeToVRT="1">{coverage}/../tile.tif</SourceFilename>'),coverage))
    reject(lambda:source_path(ET.fromstring('<SourceFilename relativeToVRT="1">https://foreign.test/tile.tif</SourceFilename>'),coverage))
    values=np.array([[0,80],[NODATA,81]],dtype=np.int16)
    with MemoryFile() as mem:
        with mem.open(driver="GTiff",width=2,height=2,count=1,dtype="int16",crs=PROJ.to_wkt(),transform=from_origin(*ORIGIN,250,250),nodata=NODATA) as ds:ds.write(values,1)
        raw=mem.read()
    src=("tile",(0,0,2,2),(0,0,2,2),(0,0,2,2))
    native,unoccupied=native_subset((0,0,3,2),[src],lambda _:raw)
    assert unoccupied==2 and native.tolist()==[[0,80,NODATA],[NODATA,81,NODATA]]
    wcs=np.where(native==NODATA,0,native)
    r=compare(native,wcs)
    assert r["native_valid_zero"]==1 and r["native_nodata_wcs_zero"]==3 and r["wcs_valid_mismatch"]==0 and r["wcs_valid_match"]==3
    wcs[0,0]=1;assert compare(native,wcs)["wcs_valid_mismatch"]==1
    reject(lambda:native_subset((0,0,3,2),[src,src],lambda _:raw))
    print("PASS: native tile placement, genuine zero preservation, VRT gap and NoData comparison, unsafe path and overlap rejection")


if __name__=="__main__":main()
