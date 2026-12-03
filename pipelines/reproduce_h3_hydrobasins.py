"""Reproduce and verify the candidate from authorized local archives; no uploads."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

ROOT=Path(__file__).resolve().parents[1]
NAMES={f"hybas_{r}_lev05_v1c.zip" for r in ("af","as","eu")}


def verify_sources(folder):
    pins={}
    for line in (ROOT/"data/discovery/hydrobasins-level5-v1c.sha256").read_text().splitlines():
        sha,name=line.split()
        if name in pins or name not in NAMES or len(sha)!=64 or any(c not in "0123456789abcdef" for c in sha):
            raise ValueError("invalid source manifest")
        pins[name]=sha
    if set(pins)!=NAMES:
        raise ValueError("incomplete source manifest")
    for name,expected in pins.items():
        p=folder/name
        if p.stat().st_size>96*1024*1024:
            raise ValueError("source archive exceeds limit")
        with p.open("rb") as f:
            actual=hashlib.file_digest(f,"sha256").hexdigest()
        if actual!=expected:
            raise ValueError("source digest mismatch: "+name)
    return pins


def reproduce(folder,output):
    folder=Path(folder).resolve()
    output=Path(output).resolve()
    pins=verify_sources(folder)
    output.mkdir(parents=True,exist_ok=False)
    report=output/"h3-hydrobasins.json"
    assets=output/"candidate"
    env={**os.environ,"PYTHONPATH":str(ROOT)}
    def run(*args):
        subprocess.run([sys.executable,*map(str,args)],cwd=ROOT,env=env,check=True)
    run("tests/check_h3_hydrobasins_area.py")
    run("tests/check_h3_hydrobasins_archives.py")
    run("-m","pipelines.h3_hydrobasins_area","--archive-dir",folder,"--output",report)
    run("tests/check_h3_hydrobasins_report.py","--report",report,"--archive-dir",folder)
    run("tests/check_h3_hydrobasins_geometry.py","--report",report,"--archive-dir",folder,"--output",output/"geometry-audit.json")
    run("tests/check_h3_hydrobasins_topology.py","--report",report,"--archive-dir",folder,"--output",output/"topology-audit.json")
    run("-m","pipelines.package_h3_hydrobasins_assets","--report",report,"--output",assets)
    run("tests/check_h3_hydrobasins_assets.py",report,assets)
    import h3
    import numpy
    import shapely
    import shapefile
    with report.open("rb") as f:
        digest=hashlib.file_digest(f,"sha256").hexdigest()
    evidence={"format":"satac-hydrobasins-local-reproduction-v1","source_pins":pins,
              "report_sha256":digest,"versions":{"python":sys.version.split()[0],"h3":h3.versions(),
              "numpy":numpy.__version__,"shapely":shapely.__version__,"pyshp":shapefile.__version__},
              "checks_passed":["source_pins","synthetic_area","synthetic_archives","actual_sampling","report_validation","independent_sample_geometry","topology_audit","packaging","all_shard_comparison"],
              "publication_decision":None}
    (output/"verification.json").write_text(json.dumps(evidence,sort_keys=True,allow_nan=False)+"\n")
    print(json.dumps(evidence,sort_keys=True))


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--archive-dir",type=Path,required=True)
    p.add_argument("--output",type=Path,required=True)
    a=p.parse_args()
    reproduce(a.archive_dir,a.output)


if __name__=="__main__":
    main()
