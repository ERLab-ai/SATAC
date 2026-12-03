"""Exercise archive reading and full report verification with explicitly artificial polygons."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import zipfile
import shapefile
from check_h3_hydrobasins_report import verify

def main():
    with tempfile.TemporaryDirectory() as tmp:
        folder=Path(tmp)
        for idx,region in enumerate(("af","as","eu")):
            stem=f"hybas_{region}_lev05_v1c"
            x=40+idx*.05
            with shapefile.Writer(str(folder/stem),shapeType=shapefile.POLYGON) as w:
                for name in ("HYBAS_ID","PFAF_ID","NEXT_DOWN","ENDO","SUB_AREA"):
                    w.field(name,"N",size=12,decimal=0)
                w.poly([[(x,20),(x,20.1),(x+.1,20.1),(x+.1,20),(x,20)]])
                w.record(1050000000+idx,12345,0,0,100)
            (folder/(stem+".prj")).write_text('GEOGCS["WGS 1984"]')
            with zipfile.ZipFile(folder/(stem+".zip"),"w",compression=zipfile.ZIP_DEFLATED) as z:
                for ext in ("shp","shx","dbf","prj"):
                    name=stem+"."+ext
                    z.write(folder/name,arcname=name)
        out=folder/"synthetic-report.json"
        subprocess.run([sys.executable,"-m","pipelines.h3_hydrobasins_area","--archive-dir",tmp,"--output",str(out)],check=True,stdout=subprocess.DEVNULL)
        report=json.loads(out.read_text())
        result=verify(report,folder)
        assert result["4"]["assigned_samples"]==16
        assert result["4"]["ambiguous_samples"]==16
        assert result["4"]["unassigned_samples"]==915168
        report["levels"]["4"]["rows"][0]["assigned_samples"]+=1
        try:
            verify(report,folder)
        except ValueError:
            pass
        else:
            raise AssertionError("corrupted report accepted")
        print("PASS: synthetic three-archive ingestion, 915200 samples at each resolution, source identity, cross-resolution and area conservation, corrupted report rejected")

if __name__=="__main__":
    main()
