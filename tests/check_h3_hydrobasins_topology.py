"""Audit raw basin attributes and bounded NEXT_DOWN references, not flow paths."""
import argparse
from collections import Counter
import hashlib
import io
import json
from pathlib import Path
import zipfile

import shapefile


def require(ok,message):
    if not ok:
        raise ValueError(message)


def audit(report,folder):
    require(report["format"]=="satac-h3-hydrobasins-sampled-v1" and report["publication_decision"] is None,"report contract")
    require({s["region"] for s in report["sources"]}=={"af","as","eu"} and len(report["sources"])==3,"source regions")
    index={}
    counts={}
    for s in report["sources"]:
        reg=s["region"]
        stem=f"hybas_{reg}_lev05_v1c"
        path=Path(folder)/(stem+".zip")
        require(path.stat().st_size==s["archive_bytes"]<=96*1024*1024,"archive size")
        with path.open("rb") as f:
            require(hashlib.file_digest(f,"sha256").hexdigest()==s["archive_sha256"],"source digest")
        with zipfile.ZipFile(path) as z:
            names=[n for n in z.namelist() if Path(n).name.lower()==stem+".dbf"]
            require(len(names)==1 and z.getinfo(names[0]).file_size<=350*1024*1024,"DBF component")
            with shapefile.Reader(dbf=io.BytesIO(z.read(names[0]))) as r:
                counts[reg]=0
                for record in r.iterRecords():
                    v=record.as_dict()
                    ident=str(int(v["HYBAS_ID"]))
                    require(len(ident)==10 and ident.isascii() and ident.isdigit() and ident not in index,"source basin ID")
                    index[ident]={"basin_id":ident,"source_region":reg,"pfaf_id":str(int(v["PFAF_ID"])),"next_down":str(int(v["NEXT_DOWN"])),"endo_code":int(v["ENDO"]),"source_sub_area_km2":float(v["SUB_AREA"])}
                    counts[reg]+=1
    retained={m["basin_id"]:m for m in report["basins"]}
    require(len(retained)==len(report["basins"]),"duplicate retained basin")
    categories=Counter()
    endo=Counter()
    outside=[]
    missing=[]
    for ident,m in retained.items():
        require(index.get(ident)==m,"source metadata mismatch: "+ident)
        require(m["endo_code"] in (0,1,2),"unexpected ENDO code")
        endo[str(m["endo_code"])]+=1
        n=m["next_down"]
        if n=="0":
            categories["zero"]+=1
        elif n in retained:
            categories["retained"]+=1
        elif n in index:
            categories["source_outside_retained"]+=1
            outside.append({"basin_id":ident,"next_down":n,"target_source_region":index[n]["source_region"]})
        else:
            categories["unresolved_in_three_archives"]+=1
            missing.append({"basin_id":ident,"next_down":n})
    cycles=set()
    for ident in retained:
        chain=[]
        current=ident
        while current in retained:
            if current in chain:
                cycles.add(tuple(sorted(chain[chain.index(current):])))
                break
            chain.append(current)
            current=retained[current]["next_down"]
    return {"format":"satac-hydrobasins-topology-audit-v1","source_records_by_region":counts,
            "source_records":len(index),"retained_records":len(retained),"next_down_counts":{k:categories[k] for k in ("zero","retained","source_outside_retained","unresolved_in_three_archives")},
            "endo_code_counts":dict(sorted(endo.items())),"outside_retained_references":sorted(outside,key=lambda m:m["basin_id"]),
            "unresolved_references":sorted(missing,key=lambda m:m["basin_id"]),"retained_cycles":[list(c) for c in sorted(cycles)],
            "complete_network_asserted":False,"flow_path_asserted":False,"historical_extent_asserted":False,"publication_decision":None}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--report",type=Path,required=True)
    p.add_argument("--archive-dir",type=Path,required=True)
    p.add_argument("--output",type=Path,required=True)
    a=p.parse_args()
    raw=a.report.read_bytes()
    result=audit(json.loads(raw),a.archive_dir)
    result["report_sha256"]=hashlib.sha256(raw).hexdigest()
    a.output.write_text(json.dumps(result,sort_keys=True,allow_nan=False)+"\n")
    print(json.dumps(result,sort_keys=True))
    require(not result["retained_cycles"] and not result["unresolved_references"],"review unresolved or cyclic references")


if __name__=="__main__":
    main()
