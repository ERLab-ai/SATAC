"""Independently verify all weighted climate slots using exact integer arithmetic."""
import argparse
from collections import Counter
from decimal import Decimal
import hashlib
import json
from pathlib import Path

SOURCE="bd86a1315c8076aa158fe6c8783b9ee00c702f3f16ce005012023853558600df"
LINKS="3303c51b8282e8e8c7a1105ff36115365c02c6c31a99612e2fcd452d476c5c15"
PIN="4ec799a3e59a9ab8c8c4ce8bdd23a9da2656a68d9768025fa847081ee2638b59"
MONTHS="JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC ANN".split()
PARAMS=("T2M","PRECTOTCORR")


def require(ok,message):
    if not ok: raise ValueError(message)


def load(path,pin):
    raw=Path(path).read_bytes();require(hashlib.sha256(raw).hexdigest()==pin,"input digest")
    return json.loads(raw)


def integer(v,scale):
    d=Decimal(str(v))*scale
    require(d.is_finite() and d==d.to_integral_value(),"unexpected decimal precision")
    return int(d)


def rounded(n,d):
    q,r=divmod(n,d)
    return q+int(2*r>d or (2*r==d and q%2!=0))


def verify(s,l,d):
    require(d["format"]=="satac-h3-climate-profiles-candidate-v1" and d["source_report_sha256"]==SOURCE and d["links_sha256"]==LINKS and d["publication_decision"] is None,"profile identity")
    for k in ("attribution","source_endpoint","period","time_standard","units","source_centers","study_window_lonlat"):
        require(d[k]==s[k],"source metadata: "+k)
    require(d["months"]==MONTHS and d["source_grid_spacing_lonlat_degrees"]==s["grid_spacing_lonlat_degrees"] and d["sample_spacing_degrees"]==l["sample_spacing_degrees"] and d["assignment_semantics"]==l["assignment_semantics"] and d["decimal_places"]==4,"profile metadata")
    require(d["aggregation_semantics"]=="area_weighted_mean_of_native_climatology; null_if_any_contributing_center_missing; ANN_from_source; no_temporal_conversion" and all(d[k] is False for k in ("fine_resolution_claimed","historical_climate_asserted","complete_cell_coverage_asserted","precipitation_total_asserted")),"unsupported inference")
    source={r["source_id"]:{p:[integer(r["values"][p][m],100) for m in MONTHS] for p in PARAMS} for r in s["rows"]}
    require(len(source)==1935 and set(d["levels"])=={"4","5"},"inventory")
    results={}
    for res,n in (("4",4011),("5",27452)):
        rows=d["levels"][res]["rows"];base=l["levels"][res]["rows"]
        require(len(rows)==len(base)==n==d["levels"][res]["cells"],"level inventory")
        missing=0;counts=Counter();ranges={p:[None,None] for p in PARAMS}
        for r,b in zip(rows,base):
            require({k:v for k,v in r.items() if k!="parameters"}==b,"link identity")
            parts=b["source_memberships"];weights=[integer(p["sampled_area_km2"],1000000) for p in parts];mass=sum(weights)
            require(set(r["parameters"])==set(PARAMS) and mass>0,"parameter inventory")
            for param in PARAMS:
                p=r["parameters"][param];expected_missing={}
                require(len(p["values"])==13,"month inventory")
                for i,m in enumerate(MONTHS):
                    v=[source[q["source_id"]][param][i] for q in parts]
                    absent=[j for j,x in enumerate(v) if x==-99900]
                    actual=p["values"][i]
                    if absent:
                        missing+=1;require(actual is None,"missing must be null")
                        expected_missing[m]={"sample_count":sum(parts[j]["sample_count"] for j in absent),"sampled_area_km2":sum(weights[j] for j in absent)/1000000}
                    else:
                        target=rounded(sum(w*x for w,x in zip(weights,v))*100,mass)
                        require(type(actual) in (int,float) and integer(actual,10000)==target,"weighted value mismatch")
                        require(min(v)*100<=target<=max(v)*100,"outside source extrema")
                        if m=="ANN":
                            lo,hi=ranges[param];ranges[param]=[actual if lo is None else min(lo,actual),actual if hi is None else max(hi,actual)]
                    counts[param]+=1
                require(p["missing"]==expected_missing,"missing coverage mismatch")
        require(missing==d["levels"][res]["missing_value_slots"],"missing level count")
        results[res]={"cells":n,"verified_slots":sum(counts.values()),"missing_slots":missing,"annual_value_ranges":ranges}
    return {"format":"satac-h3-climate-profile-verification-v1","source_report_sha256":SOURCE,"links_sha256":LINKS,"report_sha256":PIN,"levels":results,"raw_responses_verified_locally":False,"publication_decision":None}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    for name in ("source","links","report","output"): p.add_argument("--"+name,type=Path,required=True)
    a=p.parse_args();v=verify(load(a.source,SOURCE),load(a.links,LINKS),load(a.report,PIN));a.output.write_text(json.dumps(v,sort_keys=True,allow_nan=False)+"\n");print(json.dumps(v,sort_keys=True))


if __name__=="__main__":main()
