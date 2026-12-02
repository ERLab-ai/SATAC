"""Discover NASA POWER regional climatology CSV response contract.

Pilot only. No spatial interpolation, H3 estimates, historical inference or publication.
"""
import argparse
import csv
from decimal import Decimal, InvalidOperation
import hashlib
import io
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ENDPOINT="https://power.larc.nasa.gov/api/temporal/climatology/regional"
PARAMETERS=("T2M","PRECTOTCORR")
MONTHS=tuple("JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC ANN".split())
TILES={"coast_west":(38,20,40,22),"coast_east":(40,20,42,22),"interior":(44,24,46,26)}
LIMIT=2*1024*1024
ATTRIBUTION="NASA Prediction of Worldwide Energy Resources (POWER), https://power.larc.nasa.gov/; https://registry.opendata.aws/nasa-power/"


def require(condition,message):
    if not condition: raise ValueError(message)


def decimal(s):
    try: v=Decimal(s.strip())
    except (InvalidOperation, AttributeError): raise ValueError("invalid numeric field") from None
    require(v.is_finite(),"non-finite field")
    return v


def canonical(v):
    return format(v.normalize(),"f") if v else "0"


def inspect_csv(raw,param,bounds):
    require(0<len(raw)<=LIMIT,"response size")
    lines=raw.decode("utf-8-sig").splitlines()
    require(bool(lines) and lines[0].strip()=="-BEGIN HEADER-","unexpected CSV header")
    end=next((i for i,line in enumerate(lines) if line.strip()=="-END HEADER-"),None)
    require(end is not None and 1<end<100,"missing bounded source metadata")
    header=lines[1:end]
    require(any(param in line for line in header),"parameter absent in source metadata")
    reader=csv.DictReader(io.StringIO("\n".join(lines[end+1:]).lstrip()))
    require(reader.fieldnames==["PARAMETER","LAT","LON",*MONTHS],"unexpected CSV columns")
    w,s,e,n=map(Decimal,bounds); rows={}; sentinel_values=0
    for row in reader:
        require(None not in row and None not in row.values() and row["PARAMETER"]==param,"invalid row")
        lat,lon=decimal(row["LAT"]),decimal(row["LON"])
        # Discovery tolerates a bounded edge margin until service grid semantics are reviewed.
        require(s-1<=lat<=n+1 and w-1<=lon<=e+1,"coordinate outside request margin")
        key=(canonical(lon),canonical(lat));require(key not in rows,"duplicate source coordinate")
        values={m:decimal(row[m]) for m in MONTHS}
        sentinel_values+=sum(v==Decimal("-999") for v in values.values())
        rows[key]={m:canonical(v) for m,v in values.items()}
    require(0<len(rows)<=400,"unexpected pilot row count")
    return {"source_header":header,"columns":reader.fieldnames,"source_rows":len(rows),"sentinel_minus999_values":sentinel_values,
            "longitude_values":sorted({k[0] for k in rows},key=Decimal),"latitude_values":sorted({k[1] for k in rows},key=Decimal),
            "rows":[{"lon":k[0],"lat":k[1],"values":rows[k]} for k in sorted(rows,key=lambda k:(Decimal(k[1]),Decimal(k[0])))]}


def index(report):
    return {(r["lon"],r["lat"]):r["values"] for r in report["rows"]}


def compare(first,second):
    a,b=index(first),index(second)
    shared=set(a)&set(b)
    return {"shared_coordinates":len(shared),"identical_shared_coordinates":sum(a[k]==b[k] for k in shared),
            "different_shared_coordinates":sum(a[k]!=b[k] for k in shared)}


def discover(output):
    output=Path(output);output.mkdir(parents=True,exist_ok=False)
    raw_dir=output/"raw";raw_dir.mkdir();reports={}
    for tile,bounds in TILES.items():
        w,s,e,n=bounds
        for param in PARAMETERS:
            q={"latitude-min":s,"latitude-max":n,"longitude-min":w,"longitude-max":e,"parameters":param,"community":"AG","format":"CSV"}
            url=ENDPOINT+"?"+urlencode(q)
            req=Request(url,headers={"Accept":"text/csv","User-Agent":"SATAC-climate-discovery/1.0"})
            with urlopen(req,timeout=90) as response:
                raw=response.read(LIMIT+1)
            name=f"{tile}-{param}.csv";r=inspect_csv(raw,param,bounds)
            (raw_dir/name).write_bytes(raw)
            reports[(tile,param)]={"tile":tile,"parameter":param,"requested_bounds_lonlat":bounds,"url":url,"bytes":len(raw),"sha256":hashlib.sha256(raw).hexdigest(),"raw_filename":name,**r}
    checks={}
    for param in PARAMETERS:
        checks[param]=compare(reports[("coast_west",param)],reports[("coast_east",param)])
    pair_counts={}
    for tile in TILES:
        a=index(reports[(tile,"T2M")]);b=index(reports[(tile,"PRECTOTCORR")])
        pair_counts[tile]={"temperature_coordinates":len(a),"precipitation_coordinates":len(b),"shared_coordinates":len(set(a)&set(b))}
    result={"format":"satac-nasa-power-climate-discovery-v1","attribution":ATTRIBUTION,
            "source_documentation":"https://power.larc.nasa.gov/docs/services/api/temporal/climatology/",
            "license_reference":"https://registry.opendata.aws/nasa-power/","requests":list(reports.values()),"adjacent_tile_checks":checks,"cross_parameter_coordinates":pair_counts,
            "source_period_reviewed":False,"source_units_reviewed":False,"source_grid_semantics_reviewed":False,
            "h3_membership_computed":False,"fine_resolution_claimed":False,"historical_climate_asserted":False,"publication_decision":None}
    (output/"report.json").write_text(json.dumps(result,sort_keys=True,allow_nan=False)+"\n")
    print(json.dumps({"requests":[{k:v for k,v in r.items() if k!="rows"} for r in result["requests"]],"adjacent_tile_checks":checks,"cross_parameter_coordinates":pair_counts},sort_keys=True))
    return result


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output",type=Path,required=True)
    a=p.parse_args();discover(a.output)


if __name__=="__main__":main()
