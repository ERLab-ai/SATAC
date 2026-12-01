"""Analytic gradient checks, independent of the source download."""
import math
import numpy as np
from pipelines.h3_surface_gradient import gradient,summarize,STEP,RADIUS

def main():
    lat=20.+np.arange(7)*STEP
    lon=40.+np.arange(9)*STEP
    flat=np.full((7,9),200.)
    s,a=gradient(lat,lon,flat)
    assert np.all(s==0) and np.isnan(a).all()
    # A plane increasing towards north by 0.2 m per horizontal metre.
    north=np.broadcast_to((lat[:,None]-lat[0])*math.pi/180*RADIUS*1000*.2,flat.shape)
    s,a=gradient(lat,lon,north)
    assert np.allclose(s,math.degrees(math.atan(.2)),atol=1e-8)
    assert np.allclose(a,180.)
    east=np.cos(np.radians(lat[:,None]))*(lon[None,:]-lon[4])*math.pi/180*RADIUS*1000*.1
    s,a=gradient(lat,lon,east)
    assert np.allclose(s[:,3],math.degrees(math.atan(.1)),atol=1e-8)
    assert np.allclose(a[:,3],270.)
    missing=north.copy()
    missing[3,4]=np.nan
    s,a=gradient(lat,lon,missing)
    assert np.isnan(s).sum()==5 and np.isnan(a).sum()==5
    results=summarize(lat,lon,north)
    for data in results.values():
        assert data["valid_gradient_samples"]==35
        assert data["directional_samples"]==35
        assert all(abs(r["mean_slope_deg"]-math.degrees(math.atan(.2)))<.0001 and r["mean_downslope_bearing_deg"]==180. and r["direction_resultant"]==1. for r in data["rows"])
    print("PASS: flat, analytic north/east gradients, bearing convention, missing stencils, H3 aggregation")

if __name__=="__main__":
    main()
