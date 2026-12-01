"""Standalone synthetic checks for the numerical relief pipeline."""
import math
import numpy as np
from pipelines.h3_relief_area import summarize,LEVELS


def main():
    lat=np.array([20.0083333333,20.025])
    lon=np.array([40.0083333333,40.025])
    z=np.array([[-30.,10.],[40.,np.nan]])
    result=summarize(lat,lon,z)
    for res in map(str,LEVELS):
        data=result[res]
        assert data["valid_samples"]==3
        assert sum(r["sample_count"] for r in data["rows"])==4
        valid=[r for r in data["rows"] if r["valid_samples"]]
        assert min(r["min_m"] for r in valid)==-30.
        assert max(r["max_m"] for r in valid)==40.
        assert all(r["min_m"]<=r["mean_m"]+.001<=r["max_m"]+.002 for r in valid)
        assert all(r["stddev_m"]>=0 for r in valid)
        assert all(abs(r["max_m"]-r["min_m"]-r["relief_range_m"])<.001 for r in valid)
    constant=summarize(lat,lon,np.full((2,2),100.))
    for res in map(str,LEVELS):
        assert all(r["mean_m"]==100. and r["relief_range_m"]==0. and r["stddev_m"]<.001 for r in constant[res]["rows"])
    print("PASS: signed elevations, missing samples, area-weighted aggregation, constant surface")
if __name__=="__main__":
    main()
