"""Independently verify the sample grid, source identity and GLG mass conservation."""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
import math
from pathlib import Path

from check_h3_geologic_provinces_report import grid

PIN="bae8d5fdca79ead2918126cbe54db85cb6486eafaf3ee9cee18f9ad5c2902a0b"
CATEGORIES=("rock","water_code","unmapped","ambiguous","unassigned")
OTHER=CATEGORIES[1:]


def require(ok,message):
    if not ok: raise ValueError(message)


def count(v):
    require(type(v) is int and v>=0,"invalid count")
    return v


def area(v):
    require(type(v) in (int,float) and math.isfinite(v) and v>=0,"invalid area")
    return v


def verify(d,discovery):
    require(d["format"]=="satac-h3-mapped-geology-candidate-v1" and d["source_discovery_sha256"]==PIN and d["publication_decision"] is None,"report contract")
    require(d["source_features"]==6792 and d["intersecting_features"]==6258 and d["source_legend"]==discovery["source_legend"] and d["source_layer"]==discovery["layer"] and d["attribution"]==discovery["attribution"],"source identity")
    require(d["study_window_lonlat"]==[34,12,60,34] and d["sample_spacing_degrees"]==.025,"study grid")
    require(all(d[k] is False for k in ("geometry_repair_performed","complete_cell_coverage_asserted","age_normalization_performed","present_water_presence_asserted","resource_quantity_asserted","historical_extent_asserted")),"unsupported inference")
    known=set(discovery["intersecting_glg_counts"])-{"H2O"}
    g=grid();results={};sums={};code_areas={}
    require(set(d["levels"])==set(g),"resolution inventory")
    for res,cells in g.items():
        l=d["levels"][res]; rows=l["rows"]
        require(len(rows)==len(cells)==l["cells"] and {r["cell_id"] for r in rows}==set(cells),"cell inventory")
        totals=Counter();codes=Counter();parts_area=defaultdict(list);overlap=0;category_area=defaultdict(list);seen=set()
        for r in rows:
            c=r["cell_id"];require(c not in seen,"duplicate cell");seen.add(c)
            n=count(r["sample_count"]);mass=area(r["sampled_area_km2"])
            require(n==cells[c][0] and mass>0 and abs(mass-cells[c][1])<=1e-6,"independent cell grid")
            counts={k:count(r[k+"_samples"]) for k in CATEGORIES};require(sum(counts.values())==n,"cell counts")
            mids=set();pn=0;pa=[]
            for p in r["code_memberships"]:
                code=p["glg"];require(code in known and code not in mids,"invalid GLG membership");mids.add(code)
                k=count(p["sample_count"]);x=area(p["sampled_area_km2"]);f=area(p["sampled_fraction"])
                require(k>0 and x>0 and 0<f<=1 and abs(f-x/mass)<=2e-8+1e-6/mass,"GLG fraction")
                pn+=k;pa.append(x);codes[code]+=k;parts_area[code].append(x)
            require(pn==counts["rock"],"rock count")
            other=[]
            for k in OTHER:
                a=area(r[k+"_area_km2"]);require((a==0)==(counts[k]==0),"category area");other.append(a);category_area[k].append(a)
            require(abs(math.fsum(pa+other)-mass)<=(len(pa)+5)*1e-6,"cell mass")
            category_area["rock"].append(math.fsum(pa))
            q=count(r["same_code_overlap_samples"]);require(q<=n-counts["ambiguous"]-counts["unassigned"],"overlap subset")
            overlap+=q;totals.update(counts)
        require(dict(totals)==l["sample_counts"] and sum(totals.values())==915200 and dict(codes)==l["glg_sample_counts"] and overlap==l["same_code_overlap_samples"],"level totals")
        sums[res]=(totals,codes,overlap);code_areas[res]={k:math.fsum(v) for k,v in parts_area.items()}
        results[res]={"cells":len(rows),"sample_counts":dict(totals),"glg_sample_counts":dict(codes),"same_code_overlap_samples":overlap,"category_area_km2":{k:math.fsum(v) for k,v in category_area.items()}}
    require(sums["4"]==sums["5"],"cross-resolution counts")
    require(code_areas["4"].keys()==code_areas["5"].keys(),"cross-resolution GLG inventory")
    delta=max((abs(code_areas["4"][k]-code_areas["5"][k]) for k in code_areas["4"]),default=0)
    require(delta<=.03,"cross-resolution GLG area")
    require(all(abs(results["4"]["category_area_km2"][k]-results["5"]["category_area_km2"][k])<=.03 for k in CATEGORIES),"cross-resolution category area")
    return {"format":"satac-h3-mapped-geology-verification-v1","source_discovery_sha256":PIN,"levels":results,"max_cross_level_glg_area_delta_km2":delta,"geometric_classification_independently_verified":False,"publication_decision":None}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--report",type=Path,required=True);p.add_argument("--discovery",type=Path,required=True);p.add_argument("--output",type=Path,required=True)
    a=p.parse_args()
    raw=a.discovery.read_bytes();require(hashlib.sha256(raw).hexdigest()==PIN,"discovery digest")
    report=a.report.read_bytes();v=verify(json.loads(report),json.loads(raw));v["report_sha256"]=hashlib.sha256(report).hexdigest()
    a.output.write_text(json.dumps(v,sort_keys=True,allow_nan=False)+"\n");print(json.dumps(v,sort_keys=True))


if __name__=="__main__":main()
