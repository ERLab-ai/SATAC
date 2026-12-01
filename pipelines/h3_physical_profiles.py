"""Join independent sampled layers by exact H3 ID, without inferring common pixel masks."""
import argparse
import hashlib
import json
from pathlib import Path
import h3

LAND_PIN="e547d749445eaa0964aba76738090ec88f5e63c4585122170f98c67a7ea922dc"
WINDOW=[34.,12.,60.,34.]

def load(path):
    raw=Path(path).read_bytes()
    return json.loads(raw),hashlib.sha256(raw).hexdigest()

def index(rows,res):
    found={}
    for row in rows:
        cell=row["cell_id"]
        if not h3.is_valid_cell(cell) or h3.get_resolution(cell)!=res or cell in found:
            raise ValueError("invalid or duplicate H3 cell")
        found[cell]=row
    return found

def build(land_file,relief_file):
    land,land_sha=load(land_file)
    relief,relief_sha=load(relief_file)
    if (land["format"]!="satac-h3-sampled-land-v1"
        or land["source"]["archive_sha256"]!=LAND_PIN
        or relief["format"]!="satac-h3-etopo-relief-v1"
        or land["study_window_lonlat"]!=WINDOW or relief["study_window_lonlat"]!=WINDOW):
        raise ValueError("incompatible source reports")
    fine=next(r for r in land["runs"] if r["step_degrees"]==.025)
    levels={}
    for res in (4,5):
        a=index(fine["levels"][str(res)]["rows"],res)
        b=index(relief["levels"][str(res)]["rows"],res)
        union=sorted(a.keys()|b.keys())
        levels[str(res)]={"cells":len(union),"both_layers":len(a.keys()&b.keys()),
            "land_only":len(a.keys()-b.keys()),"relief_only":len(b.keys()-a.keys()),
            "profiles":[{"cell_id":c,"land_samples":a.get(c),"relief_samples":b.get(c)} for c in union]}
    return {"format":"satac-h3-physical-profiles-v1","study_window_lonlat":WINDOW,
        "sources":{"land":{"report_sha256":land_sha,**land["source"]},
                   "relief":{"report_sha256":relief_sha,**relief["source"]}},
        "levels":levels,"same_pixel_coverage_asserted":False,
        "complete_cell_coverage_asserted":False,"historical_extent_asserted":False,
        "publication_decision":None}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for name in ("land","relief","output"):
        p.add_argument("--"+name,type=Path,required=True)
    args=p.parse_args()
    report=build(args.land,args.relief)
    args.output.write_text(json.dumps(report,ensure_ascii=False,sort_keys=True,allow_nan=False)+"\n",encoding="utf-8")
    print(json.dumps({**report,"levels":{k:{x:y for x,y in v.items() if x!="profiles"} for k,v in report["levels"].items()}},ensure_ascii=False))
if __name__=="__main__":
    main()
