"""Synthetic native mosaic and WCS nodata comparison checks."""
import numpy as np
from rasterio.io import MemoryFile
from rasterio.transform import from_origin
from xml.etree import ElementTree as ET
from xml.sax.saxutils import escape
from pyproj import CRS
from pipelines.discover_soilgrids_ph import PROJ
from pipelines.compare_soilgrids_native import (ORIGIN,SIZE,NODATA,intersection,source_path,native_subset,compare,pilot_windows,bounds_for,parse_manifest,native_crs,VRT_WKT,path_evidence)


def reject(fn):
    try:fn()
    except ValueError:return
    raise AssertionError("invalid data accepted")


def main():
    assert intersection((0,0,2,2),(1,1,2,2))==(1,1,1,1)
    assert intersection((0,0,1,1),(1,1,1,1)) is None
    assert bounds_for(pilot_windows()["interior"])==(4855000,2661750,4875000,2681750)
    native_crs(VRT_WKT)
    native_crs(PROJ.to_wkt())
    for proj in ("+proj=igh +datum=WGS84 +units=m +x_0=250", "+proj=igh +datum=WGS84 +units=m +lon_0=1", "+proj=igh +R=6371000 +units=m", "+proj=igh +datum=WGS84 +units=ft", "EPSG:3857"):
        reject(lambda:native_crs(CRS.from_user_input(proj).to_wkt()))
    coverage="phh2o_0-5cm_mean"
    good=coverage+"/tileSG-017-028/tileSG-017-028_1-2.tif"
    def element(name,relative="1"):
        e=ET.Element("SourceFilename",{"relativeToVRT":relative});e.text=name;return e
    for i in range(1,4):
        for j in range(1,4):
            tile=good.replace("_1-2",f"_{i}-{j}")
            for name in (tile,"./"+tile):assert source_path(element(name),coverage)==tile
    observed="./phh2o_0-5cm_mean/tileSG-018-027/tileSG-018-027_3-3.tif"
    assert source_path(element(observed),coverage)==observed[2:]
    for name in ("././"+good,"../"+good,"/"+good,"https://foreign.test/"+good,"//foreign.test/"+good,
                 good.replace("tileSG-017-028/","tileSG-017-029/"),good.replace(coverage,"phh2o_0-5cm_Q0.05"),
                 good.replace("/tileSG-017-028/","/../"),good+"?x=1",good+"#f",good.replace("/","\\"),
                 good.replace("/tileSG-017-028/","/%2e%2e/"),good.replace("_1-2","_4-2"),good.replace(".tif",".vrt")):
        reject(lambda:source_path(element(name),coverage))
    reject(lambda:source_path(element(good,"0"),coverage))
    root=ET.Element("VRTDataset");root.extend([element(good),element("./"+good),element("../"+good)])
    evidence=path_evidence(root,coverage)
    assert (evidence["total"],evidence["accepted"],evidence["rejected"])==(3,2,1)
    assert evidence["rejected_examples"][0]["text"]=="../"+good
    assert evidence["accepted_subtile_counts"]=={"1-2":2}
    # Exercise the actual VRT parser with selected and non-intersecting sources.
    def source(name,x,y):
        return f'''<ComplexSource><SourceFilename relativeToVRT="1">./{coverage}/{name}/{name}_1-2.tif</SourceFilename><SourceBand>1</SourceBand><SrcRect xOff="0" yOff="0" xSize="2" ySize="2"/><DstRect xOff="{x}" yOff="{y}" xSize="2" ySize="2"/><NODATA>-32768</NODATA></ComplexSource>'''
    def manifest(elements):
        return (f'<VRTDataset rasterXSize="{SIZE[0]}" rasterYSize="{SIZE[1]}"><SRS>{escape(VRT_WKT)}</SRS><GeoTransform>{ORIGIN[0]},250,0,{ORIGIN[1]},0,-250</GeoTransform><VRTRasterBand band="1" dataType="Int16"><NoDataValue>-32768</NoDataValue>'+elements+'</VRTRasterBand></VRTDataset>').encode()
    windows={"test":(1,1,3,3)}
    raw_manifest=manifest(source("tileSG-017-028",0,0)+source("tileSG-018-028",10,10))
    chosen,n=parse_manifest(raw_manifest,coverage,windows)
    assert n==2 and chosen=={"test":[(good,(0,0,2,2),(0,0,2,2),(1,1,1,1))]}
    excluded=[]
    distant=raw_manifest.replace(b'<DstRect xOff="10" yOff="10" xSize="2"',b'<DstRect xOff="10.5" yOff="10" xSize="4"')
    assert parse_manifest(distant,coverage,windows,excluded)==(chosen,n)
    assert len(excluded)==1 and excluded[0]["dst"]["xOff"]=="10.5"
    reject(lambda:parse_manifest(distant.replace(b'xOff="10.5"',b'xOff="4.5"').replace(b'yOff="10"',b'yOff="1"'),coverage,windows))
    reject(lambda:parse_manifest(distant.replace(b'tileSG-018-028_1-2.tif',b'../tileSG-018-028_1-2.tif'),coverage,windows))
    for bad in (raw_manifest.replace(b"<NoDataValue>-32768",b"<NoDataValue>0"),
                raw_manifest.replace(b"<NODATA>-32768",b"<NODATA>0"),
                raw_manifest.replace(b'<DstRect xOff="0" yOff="0" xSize="2"',b'<DstRect xOff="0" yOff="0" xSize="3"'),
                raw_manifest.replace(b"<NODATA>-32768</NODATA>",b"<NODATA>-32768</NODATA><ScaleRatio>2</ScaleRatio>"),
                raw_manifest.replace(b"tileSG-017-028_1-2.tif",b"../tileSG-017-028_1-2.tif")):
        reject(lambda:parse_manifest(bad,coverage,windows))
    assert bounds_for(pilot_windows()["coast"])==(4274250,2383250,4294250,2403250)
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
