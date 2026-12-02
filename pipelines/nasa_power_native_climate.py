"""Collect complete NASA POWER 2001–2025 native-grid climate reference candidate."""
import argparse
from decimal import Decimal
import hashlib
import json
from pathlib import Path
import time
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from pipelines.discover_nasa_power_climate import ENDPOINT, PARAMETERS, MONTHS, TILES, LIMIT, ATTRIBUTION, inspect_csv, canonical

PERIOD="January 2001 - December 2025"
UNITS={"T2M":"C","PRECTOTCORR":"mm/day"}
PILOT_REPORT_SHA="e86b07913775c0090e69114f5c9a68910916ba1d9c7aea161f66f5531e29f016"
PILOT={"T2M":"fc3b5682d055eb5f1a942e459b490ca0b9027c0a93193b59c5bbdaa0daf69712",
       "PRECTOTCORR":"d42156a3b7030373ba37b3e59ba7efcad1ce6b20b41df53c5ee5669060fe0234"}
WINDOW=(34,12,60,34)
# Integer ticks at 1/80 degree avoid binary boundary ambiguity.
XS=tuple(range(2700,4801,50))
YS=tuple(range(960,2721,40))
KEYS={(x,y) for y in YS for x in XS}
MAX_TOTAL=16*1024*1024


def require(ok,message):
    if not ok: raise ValueError(message)


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def ticks(s):
    v=Decimal(s)*80
    require(v.is_finite() and v==v.to_integral_value(),"coordinate not on tick grid")
    return int(v)


def deg(t):
    return canonical(Decimal(t)/80)


def source_id(x,y):
    return f"merra2:{x}:{y}"


def tiles():
    xe=[*range(2700,4800,350),4800]
    ye=[*range(960,2720,360),2720]
    return [(f"y{j:02d}-x{i:02d}",(w,s,e,n)) for j,(s,n) in enumerate(zip(ye,ye[1:])) for i,(w,e) in enumerate(zip(xe,xe[1:]))]


def query(param,bounds):
    w,s,e,n=map(deg,bounds)
    return ENDPOINT+"?"+urlencode({"latitude-min":s,"latitude-max":n,"longitude-min":w,"longitude-max":e,"parameters":param,"community":"AG","format":"CSV"})


def expected(bounds):
    w,s,e,n=bounds
    return {(x,y) for x,y in KEYS if w<=x<=e and s<=y<=n}


def validate_tile(raw,param,bounds):
    d=inspect_csv(raw,param,tuple(Decimal(t)/80 for t in bounds))
    header=[v.strip() for v in d["source_header"]]
    unit_line={"T2M":"T2M     MERRA-2 Temperature at 2 Meters (C)","PRECTOTCORR":"PRECTOTCORR     MERRA-2 Precipitation Corrected (mm/day)"}[param]
    require("NASA/POWER Source Native Resolution Climatology in LST" in header and
            f"25-year Meteorological and Solar Monthly & Annual Climatologies ({PERIOD})" in header and
            f"The requested parameters are retrieved from a pre-computed climatological period ({PERIOD})" in header and
            "Elevation from MERRA-2: Average for 0.5 x 0.625 degree lat/lon region = na meters" in header and
            "The value for missing source data that cannot be computed or is outside of the sources availability range: -999" in header and
            unit_line in header,"source period/grid/unit contract changed")
    rows={(ticks(r["lon"]),ticks(r["lat"])):r["values"] for r in d["rows"]}
    require(len(rows)==d["source_rows"] and set(rows)==expected(bounds),"tile grid incomplete or unexpected")
    for values in rows.values():
        require(set(values)==set(MONTHS),"month inventory")
        for v in values.values():
            z=Decimal(v)
            require(z==-999 or (z>=0 if param=="PRECTOTCORR" else -100<=z<=70),"unexpected climate value")
    return rows,d["source_header"]


def merge(target,rows):
    repeats=0
    for k,v in rows.items():
        if k in target:
            require(target[k]==v,"shared tile coordinate values differ")
            repeats+=1
        else: target[k]=v
    return repeats


def pilot_digest(rows):
    keys=set()
    for w,s,e,n in TILES.values():
        keys.update(expected((w*80,s*80,e*80,n*80)))
    require(len(keys)==50 and keys<=set(rows),"pilot grid missing")
    records=[{"lon":deg(x),"lat":deg(y),"values":rows[x,y]} for x,y in sorted(keys,key=lambda k:(k[1],k[0]))]
    return digest(json.dumps(records,sort_keys=True,separators=(",",":")).encode())


def collect(output):
    output=Path(output);output.mkdir(parents=True,exist_ok=False)
    rawdir=output/"raw";rawdir.mkdir()
    data={p:{} for p in PARAMETERS};duplicates={p:0 for p in PARAMETERS};responses=[];total=0
    require(len(tiles())==30 and len(KEYS)==1935,"designed grid")
    for tile,bounds in tiles():
        for param in PARAMETERS:
            url=query(param,bounds);req=Request(url,headers={"Accept":"text/csv","User-Agent":"SATAC-climate-discovery/1.0"})
            # Sequential bounded requests. A server denial or throttle stops this run.
            with urlopen(req,timeout=90) as response:
                raw=response.read(LIMIT+1)
            require(0<len(raw)<=LIMIT,"response size")
            total+=len(raw);require(total<=MAX_TOTAL,"total source size")
            rows,header=validate_tile(raw,param,bounds)
            duplicates[param]+=merge(data[param],rows)
            filename=f"{tile}-{param}.csv";(rawdir/filename).write_bytes(raw)
            responses.append({"tile":tile,"parameter":param,"bounds_ticks":bounds,"url":url,"filename":filename,"bytes":len(raw),"sha256":digest(raw),"source_header":header,"rows":len(rows)})
            time.sleep(2)
    require(all(set(v)==KEYS for v in data.values()),"incomplete parameter grid")
    checks={p:pilot_digest(data[p]) for p in PARAMETERS}
    require(checks==PILOT,"pilot values changed")
    rows=[{"source_id":source_id(x,y),"lon":deg(x),"lat":deg(y),"values":{p:data[p][x,y] for p in PARAMETERS}} for x,y in sorted(KEYS,key=lambda k:(k[1],k[0]))]
    missing={p:sum(v=="-999" for r in rows for v in r["values"][p].values()) for p in PARAMETERS}
    d={"format":"satac-nasa-power-native-climate-candidate-v1","attribution":ATTRIBUTION,"source_endpoint":ENDPOINT,"period":"2001-01/2025-12","time_standard":"LST","units":UNITS,"grid_spacing_lonlat_degrees":[.625,.5],"study_window_lonlat":WINDOW,
       "source_centers":len(rows),"source_value_slots":len(rows)*len(PARAMETERS)*len(MONTHS),"missing_sentinel":"-999","missing_values":missing,"responses":responses,"response_bytes":total,"duplicate_rows_checked":duplicates,
       "pilot_report_sha256":PILOT_REPORT_SHA,"pilot_value_sha256":checks,"rows":rows,"fine_resolution_claimed":False,"historical_climate_asserted":False,"publication_decision":None}
    raw=(json.dumps(d,sort_keys=True,allow_nan=False)+"\n").encode();(output/"report.json").write_bytes(raw)
    print(json.dumps({"report_sha256":digest(raw),"source_centers":len(rows),"responses":len(responses),"response_bytes":total,"duplicate_rows_checked":duplicates,"missing_values":missing,"pilot_value_sha256":checks},sort_keys=True))
    return d


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("--output",type=Path,required=True)
    a=p.parse_args();collect(a.output)


if __name__=="__main__":main()
