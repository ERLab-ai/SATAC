"""Area-weighted climatology from pinned native centers and verified H3 links."""
import argparse
from decimal import Decimal, ROUND_HALF_EVEN
import hashlib
import json
from pathlib import Path

SOURCE_SHA="bd86a1315c8076aa158fe6c8783b9ee00c702f3f16ce005012023853558600df"
LINKS_SHA="3303c51b8282e8e8c7a1105ff36115365c02c6c31a99612e2fcd452d476c5c15"
PARAMETERS=("T2M","PRECTOTCORR")
MONTHS=tuple("JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC ANN".split())
UNITS={"T2M":"C","PRECTOTCORR":"mm/day"}
MISSING=Decimal("-999")


def require(ok,message):
    if not ok: raise ValueError(message)


def read_pinned(path,digest):
    path=Path(path);require(0<path.stat().st_size<=32*1024*1024,"input size")
    raw=path.read_bytes();require(hashlib.sha256(raw).hexdigest()==digest,"input digest: "+path.name)
    return json.loads(raw)


def number(v):
    return Decimal(str(v))


def profile(row,source):
    parts=row["source_memberships"]
    require(0<len(parts)<=4 and len({p["source_id"] for p in parts})==len(parts),"source membership inventory")
    weights=[number(p["sampled_area_km2"]) for p in parts]
    require(all(w.is_finite() and w>0 for w in weights),"invalid weight")
    mass=sum(weights);require(abs(mass-number(row["sampled_area_km2"]))<=Decimal("0.000005"),"area conservation")
    require(sum(p["sample_count"] for p in parts)==row["sample_count"],"sample conservation")
    out={}
    for param in PARAMETERS:
        values=[];missing={}
        for i,month in enumerate(MONTHS):
            v=[source[p["source_id"]][param][i] for p in parts]
            absent=[j for j,x in enumerate(v) if x==MISSING]
            if absent:
                values.append(None)
                missing[month]={"sample_count":sum(parts[j]["sample_count"] for j in absent),"sampled_area_km2":float(sum(weights[j] for j in absent))}
            else:
                mean=sum(w*x for w,x in zip(weights,v))/mass
                values.append(float(mean.quantize(Decimal("0.0001"),rounding=ROUND_HALF_EVEN)))
        out[param]={"values":values,"missing":missing}
    return {**row,"parameters":out}


def build(source_path,links_path,output):
    d=read_pinned(source_path,SOURCE_SHA);l=read_pinned(links_path,LINKS_SHA)
    require(d["format"]=="satac-nasa-power-native-climate-candidate-v1" and d["period"]=="2001-01/2025-12" and d["units"]==UNITS and d["source_centers"]==1935 and d["publication_decision"] is None,"source contract")
    require(l["format"]=="satac-h3-native-climate-links-candidate-v1" and l["source_report_sha256"]==SOURCE_SHA and l["publication_decision"] is None and l["climate_values_aggregated"] is False,"links contract")
    source={r["source_id"]:{p:[number(r["values"][p][m]) for m in MONTHS] for p in PARAMETERS} for r in d["rows"]}
    require(len(source)==1935,"source inventory")
    levels={}
    for res,n in (("4",4011),("5",27452)):
        rows=[profile(r,source) for r in l["levels"][res]["rows"]]
        require(len(rows)==n and len({r["cell_id"] for r in rows})==n,"cell inventory")
        levels[res]={"cells":n,"missing_value_slots":sum(v is None for r in rows for p in PARAMETERS for v in r["parameters"][p]["values"]),"rows":rows}
    result={"format":"satac-h3-climate-profiles-candidate-v1","source_report_sha256":SOURCE_SHA,"links_sha256":LINKS_SHA,"attribution":d["attribution"],"source_endpoint":d["source_endpoint"],"period":d["period"],"time_standard":d["time_standard"],"units":UNITS,"months":MONTHS,"source_centers":1935,"source_grid_spacing_lonlat_degrees":[.625,.5],"study_window_lonlat":d["study_window_lonlat"],"sample_spacing_degrees":l["sample_spacing_degrees"],"assignment_semantics":l["assignment_semantics"],"aggregation_semantics":"area_weighted_mean_of_native_climatology; null_if_any_contributing_center_missing; ANN_from_source; no_temporal_conversion","decimal_places":4,"fine_resolution_claimed":False,"historical_climate_asserted":False,"complete_cell_coverage_asserted":False,"precipitation_total_asserted":False,"publication_decision":None,"levels":levels}
    raw=(json.dumps(result,sort_keys=True,allow_nan=False)+"\n").encode();Path(output).write_bytes(raw)
    print(json.dumps({"report_sha256":hashlib.sha256(raw).hexdigest(),"levels":{r:{k:v for k,v in l.items() if k!="rows"} for r,l in levels.items()}},sort_keys=True))


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("--source",type=Path,required=True);p.add_argument("--links",type=Path,required=True);p.add_argument("--output",type=Path,required=True)
    a=p.parse_args();build(a.source,a.links,a.output)


if __name__=="__main__":main()
