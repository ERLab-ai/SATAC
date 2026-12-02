"""Check spatially bounded native mapping, optionally against actual saved XML."""
import hashlib
from pathlib import Path
import sys
from xml.etree import ElementTree as ET
from pipelines.soilgrids_vrt_rect import scoped_rectangles

SIZE = (159246, 58034)
WINDOWS = {"interior": (99219, 22717, 80, 80), "coast": (96896, 23831, 80, 80)}
PIN = "28bf9ceef0ee29a2d29926929b1760eddb6749b4f31ed212e8d536a226892f0d"


def source(src, dst):
    e = ET.Element("ComplexSource")
    for tag, values in (("SrcRect", src), ("DstRect", dst)):
        ET.SubElement(e, tag, dict(zip(("xOff", "yOff", "xSize", "ySize"), map(str, values))))
    return e


def main():
    windows = {"test": (10, 10, 10, 10)}
    assert scoped_rectangles(source((0,0,10,10),(10,10,10,10)),windows,SIZE) == ((0,0,10,10),(10,10,10,10))
    for dst in ((100.5,100.5,10,10),(100,100,20,10)):
        assert scoped_rectangles(source((0,0,10,10),dst),windows,SIZE) is None
    for dst in ((10.5,10,10,10),(10,10,20,10),(20,10,20,10),(21,10,20,10),(0,0,9,9),(159245,0,2,2)):
        try:scoped_rectangles(source((0,0,10,10),dst),windows,SIZE)
        except ValueError:pass
        else:raise AssertionError("unsafe mapping accepted")
    print("PASS: native placement, two remote exclusions, six unsafe mappings rejected")
    if len(sys.argv)>1:
        raw=Path(sys.argv[1]).read_bytes()
        assert hashlib.sha256(raw).hexdigest()==PIN
        root=ET.fromstring(raw)
        excluded=[];selected={k:[] for k in WINDOWS};native=0
        for e in root.iter("ComplexSource"):
            name=e.findtext("SourceFilename")
            result=scoped_rectangles(e,WINDOWS,SIZE)
            if result is None:excluded.append(name);continue
            native+=1
            src,(x,y,w,h)=result
            for key,(a,b,c,d) in WINDOWS.items():
                if max(x,a)<min(x+w,a+c) and max(y,b)<min(y+h,b+d):
                    selected[key].append((name,src,(x,y,w,h)))
        assert native==7689 and len(excluded)==3
        assert sorted(excluded)==sorted("./phh2o_0-5cm_mean/"+n for n in ("tileSG-000-049/tileSG-000-049_2-1.tif","tileSG-010-049/tileSG-010-049_1-1.tif","tileSG-017-085/tileSG-017-085_3-3.tif"))
        assert {k:len(v) for k,v in selected.items()}=={"interior":2,"coast":1}
        for key,(a,b,c,d) in WINDOWS.items():
            covered=set()
            for _,src,(x,y,w,h) in selected[key]:
                assert src==(0,0,600,600) and (w,h)==(600,600)
                cells={(i,j) for i in range(max(x,a),min(x+w,a+c)) for j in range(max(y,b),min(y+h,b+d))}
                assert not covered&cells
                covered.update(cells)
            assert len(covered)==6400
        print({"actual_manifest_sha256":PIN,"native_mappings":native,"excluded_remote_non_native":excluded,"selected":selected,"occupied_pixels_per_window":6400})


if __name__=="__main__":main()
