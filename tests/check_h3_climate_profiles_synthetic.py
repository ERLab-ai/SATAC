"""Synthetic missing, source ANN, weighted mean and rounding checks."""
from decimal import Decimal as D
from pipelines.h3_climate_profiles import MONTHS, profile


def main():
    row={"cell_id":"synthetic","sample_count":4,"sampled_area_km2":4,"source_memberships":[{"source_id":"a","sample_count":1,"sampled_area_km2":1},{"source_id":"b","sample_count":3,"sampled_area_km2":3}]}
    s={"a":{"T2M":[D("10")]*12+[D("30")],"PRECTOTCORR":[D("0")]*13},"b":{"T2M":[D("20")]*12+[D("40")],"PRECTOTCORR":[D("2")]*13}}
    r=profile(row,s)["parameters"]
    assert r["T2M"]["values"]==[17.5]*12+[37.5] and r["PRECTOTCORR"]["values"]==[1.5]*13
    s["a"]["T2M"][0]=D("-999");s["b"]["PRECTOTCORR"][1]=D("-999")
    r=profile(row,s)["parameters"]
    assert r["T2M"]["values"][0] is None and r["T2M"]["missing"]=={"JAN":{"sample_count":1,"sampled_area_km2":1}}
    assert r["PRECTOTCORR"]["values"][1] is None and r["PRECTOTCORR"]["missing"]=={"FEB":{"sample_count":3,"sampled_area_km2":3}}
    assert r["T2M"]["values"][-1]==37.5 and r["PRECTOTCORR"]["values"][-1]==1.5
    s["a"]["T2M"][0]=D("-0.0002");s["b"]["T2M"][0]=D("0")
    assert profile(row,s)["parameters"]["T2M"]["values"][0]==0
    print("PASS: area-weighted means, independent source ANN, missing coverage and null propagation, half-even rounding")


if __name__=="__main__":main()
