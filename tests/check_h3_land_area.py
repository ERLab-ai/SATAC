"""Standalone CI checks; optional numerical dependencies are not base runtime deps."""
import math
from unittest.mock import patch
from shapely.geometry import box
from pipelines import h3_land_area as m

def main():
    bounds=(40.,20.,40.2,20.2)
    with patch.object(m,"BOUNDS",bounds):
        for step in m.STEPS:
            all_land=m.sample(box(*bounds),step)
            no_land=m.sample(box(0,0,1,1),step)
            half=m.sample(box(40,20,40.1,20.2),step)
            expected=m.RADIUS_KM**2*math.radians(.2)*(math.sin(math.radians(20.2))-math.sin(math.radians(20)))
            for res in map(str,m.LEVELS):
                a,b,c=(x["levels"][res] for x in (all_land,no_land,half))
                assert a["classes"]=={"all_sampled_land":a["cells"]}
                assert b["classes"]=={"no_sampled_land":b["cells"]}
                assert abs(a["sampled_area_km2"]-expected)<.001
                assert abs(c["sampled_land_km2"]-expected/2)<.001
                assert a["sampled_area_km2"]==b["sampled_area_km2"]==c["sampled_area_km2"]
                assert all(0<=r["sampled_land_fraction"]<=1 for r in c["rows"])
    print("PASS: spherical sample weight conservation, all-land/no-land/half-land and direct H3 bins")

if __name__=="__main__":
    main()
