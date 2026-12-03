"""Offline end-to-end acquisition fixture. No actual soil observations or network."""
from contextlib import redirect_stdout
import hashlib
import io
import json
from pathlib import Path
import tempfile
from unittest.mock import patch
from xml.sax.saxutils import escape

import numpy as np
from rasterio.io import MemoryFile
from rasterio.transform import from_origin
from pipelines import compare_soilgrids_native as m


def tiff(a,bounds,nodata):
    w,s,e,n=bounds
    with MemoryFile() as mem:
        with mem.open(driver="GTiff",width=a.shape[1],height=a.shape[0],count=1,dtype="int16",
                      crs=m.PROJ.to_wkt(),transform=from_origin(w,n,250,250),nodata=nodata) as ds:
            ds.write(a,1)
        return mem.read()


def fixture():
    responses={};pins={};expected={}
    for coverage in m.COVERAGES:
        elements=[]
        stat=coverage.rsplit("_",1)[1]
        for key,win in m.pilot_windows().items():
            x,y,w,h=win;bounds=m.bounds_for(win)
            a=np.full((h,w),{"mean":80,"Q0.05":65,"Q0.5":81,"Q0.95":95}[stat],dtype=np.int16)
            a[0,0]=0  # A valid synthetic zero, not evidence of real soil pH=0.
            a[0,1]=m.NODATA
            if key=="coast":a[:,40:]=m.NODATA
            tile="tileSG-017-028" if key=="interior" else "tileSG-018-028"
            suffix="3-3" if key=="interior" else "1-2"
            path=f"{coverage}/{tile}/{tile}_{suffix}.tif"
            responses[m.BASE+path]=tiff(a,bounds,m.NODATA)
            url=m.query("GetCoverage",coverage,bounds)
            responses[url]=tiff(np.where(a==m.NODATA,0,a).astype(np.int16),bounds,None)
            expected[key,coverage]=a
            elements.append(f'<ComplexSource><SourceFilename relativeToVRT="1">./{path}</SourceFilename><SourceBand>1</SourceBand><SrcRect xOff="0" yOff="0" xSize="{w}" ySize="{h}"/><DstRect xOff="{x}" yOff="{y}" xSize="{w}" ySize="{h}"/><NODATA>-32768</NODATA></ComplexSource>')
        raw=(f'<VRTDataset rasterXSize="{m.SIZE[0]}" rasterYSize="{m.SIZE[1]}"><SRS>{escape(m.VRT_WKT)}</SRS><GeoTransform>{m.ORIGIN[0]},250,0,{m.ORIGIN[1]},0,-250</GeoTransform><VRTRasterBand band="1" dataType="Int16"><NoDataValue>-32768</NoDataValue>'+''.join(elements)+'</VRTRasterBand></VRTDataset>').encode()
        responses[m.BASE+coverage+".vrt"]=raw
        if coverage in m.MEAN_PINS:pins[coverage]=hashlib.sha256(raw).hexdigest()
    return responses,pins,expected


class Response(io.BytesIO):
    def __init__(self,url,raw):
        super().__init__(raw);self.url=url
    def geturl(self):return self.url


def run(output,responses,pins,error=None,wcs_pins=None):
    if wcs_pins is None:
        bounds=m.bounds_for(m.pilot_windows()["interior"])
        wcs_pins={c:hashlib.sha256(responses[m.query("GetCoverage",c,bounds)]).hexdigest() for c in m.COVERAGES}
    seen=[]
    def fake_open(req,timeout):
        url=req.full_url;seen.append(url)
        assert timeout==90 and url in responses,"unexpected request"
        return Response(url,responses[url])
    with patch.object(m,"urlopen",fake_open),patch.object(m,"MEAN_PINS",pins),patch.object(m,"INTERIOR_WCS_PINS",wcs_pins),redirect_stdout(io.StringIO()):
        if error is None:m.discover(output)
        else:
            try:m.discover(output)
            except ValueError as exc:assert error in str(exc),str(exc)
            else:raise AssertionError("invalid fixture accepted")
    report=json.loads((output/"comparison.json").read_bytes())
    assert len(seen)==len(set(seen))==len(report["responses"])
    for r in report["responses"]:
        raw=responses[r["url"]]
        assert r["bytes"]==len(raw) and r["sha256"]==hashlib.sha256(raw).hexdigest()
    assert report["publication_decision"] is None and not report["wcs_repaired"] and not report["h3_membership_computed"]
    assert bool(report["errors"])==(error is not None)
    assert (output/"native-pilot.json").exists()==(error is None)
    return report


def main():
    responses,pins,expected=fixture()
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp);report=run(root/"pass",responses,pins)
        assert len(report["responses"])==40
        assert all(v["source_path_evidence"]["accepted_subtile_counts"]=={"1-2":1,"3-3":1} for v in report["manifest_inventory"].values())
        assert all(v["manifest_validated"] and v["source_srs_wkt"]==m.VRT_WKT for v in report["manifest_inventory"].values())
        candidate=json.loads((root/"pass/native-pilot.json").read_bytes())
        assert candidate["comparison_sha256"]==hashlib.sha256((root/"pass/comparison.json").read_bytes()).hexdigest()
        for (key,coverage),a in expected.items():
            assert candidate["windows"][key]["raw_values"][coverage]==a.tolist()
            c=report["comparisons"][key][coverage]["counts"]
            assert c["native_valid_zero"]==1 and c["wcs_valid_mismatch"]==0
            assert c["native_nodata"]==c["native_nodata_wcs_zero"]==int((a==m.NODATA).sum())
        assert all(a["quantile_order_violations"]==0 and a["mask_disagreement_pixels"]==0 for v in candidate["depth_audits"].values() for a in v.values())
        changed=dict(responses);coverage=m.COVERAGES[0];bounds=m.bounds_for(m.pilot_windows()["interior"])
        a=expected["interior",coverage].copy();a[1,1]=82
        changed[m.query("GetCoverage",coverage,bounds)]=tiff(np.where(a==m.NODATA,0,a).astype(np.int16),bounds,None)
        bad=run(root/"mismatch",changed,pins,"WCS/native disagreement")
        assert bad["comparisons"]["interior"][coverage]["counts"]["wcs_valid_mismatch"]==1
        badpins={**pins,coverage:"0"*64}
        bad=run(root/"changed-manifest",responses,badpins,"mean manifest changed")
        assert len(bad["responses"])==1
        changed=dict(responses);url=m.BASE+coverage+".vrt"
        changed[url]=changed[url].replace(b"./phh2o_",b"../phh2o_",1)
        badpins={**pins,coverage:hashlib.sha256(changed[url]).hexdigest()}
        bad=run(root/"unsafe-path",changed,badpins,"unsafe source path")
        assert len(bad["responses"])==1
        evidence=bad["manifest_inventory"][coverage]["source_path_evidence"]
        assert evidence["rejected"]==1 and evidence["accepted"]==1
        assert not bad["manifest_inventory"][coverage]["manifest_validated"]
        wcs_pins={c:hashlib.sha256(responses[m.query("GetCoverage",c,bounds)]).hexdigest() for c in m.COVERAGES}
        wcs_pins[coverage]="0"*64
        bad=run(root/"changed-wcs",responses,pins,"interior WCS response changed",wcs_pins)
        assert bad["comparisons"]["interior"][coverage]["previous_wcs_bytes_match"] is False
    print("PASS: offline 40-response acquisition, 102400 pixel comparisons, native zero and NoData preserved, mismatch and changed manifest/WCS fail closed with diagnostics")


if __name__=="__main__":main()
