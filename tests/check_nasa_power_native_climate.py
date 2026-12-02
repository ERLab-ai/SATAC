"""Offline tile geometry, source header and duplicate checks."""
from pipelines.nasa_power_native_climate import KEYS, MONTHS, PERIOD, tiles, expected, validate_tile, merge, deg, pilot_digest


def rejects(fn):
    try: fn()
    except ValueError: return
    raise AssertionError("invalid data accepted")


def main():
    t=tiles();assert len(t)==30 and len(KEYS)==1935
    assert set().union(*(expected(b) for _,b in t))==KEYS
    assert all(b[2]-b[0]<=360 and b[3]-b[1]<=360 for _,b in t)
    assert sum(len(expected(b)) for _,b in t)==2352
    bounds=t[0][1];keys=expected(bounds)
    header=["-BEGIN HEADER-","NASA/POWER Source Native Resolution Climatology in LST",
            f"25-year Meteorological and Solar Monthly & Annual Climatologies ({PERIOD})",
            "Elevation from MERRA-2: Average for 0.5 x 0.625 degree lat/lon region = na meters",
            "The value for missing source data that cannot be computed or is outside of the sources availability range: -999",
            "T2M     MERRA-2 Temperature at 2 Meters (C)",
            f"The requested parameters are retrieved from a pre-computed climatological period ({PERIOD})","-END HEADER-",
            "PARAMETER,LAT,LON,"+",".join(MONTHS)]
    rows=["T2M,"+deg(y)+","+deg(x)+","+",".join(["25"]*12+["-999"]) for x,y in sorted(keys)]
    raw=("\n".join(header+rows)+"\n").encode();values,_=validate_tile(raw,"T2M",bounds)
    assert set(values)==keys
    assert merge({},values)==0 and merge(dict(values),values)==len(keys)
    wrong=dict(values);wrong[next(iter(keys))]={"JAN":"different"}
    rejects(lambda:merge(dict(values),wrong))
    rejects(lambda:validate_tile(("\n".join(header+rows[:-1])+"\n").encode(),"T2M",bounds))
    rejects(lambda:validate_tile(raw.replace(b"2001",b"1991"),"T2M",bounds))
    rejects(lambda:pilot_digest(values))
    print("PASS: complete designed native grid, tile overlap, period contract, missing center and inconsistent value rejection")


if __name__=="__main__":main()
