"""Analytic sampling checks with two overlapping catchment polygons."""
import math
from shapely.geometry import box
from pipelines.h3_hydrobasins_area import sample, LEVELS, RADIUS

def main():
    bounds=(40.,20.,40.2,20.2)
    # 2 of 8 columns only first, 2 overlap, 2 only second, 2 unmatched.
    geometry=[box(40.,20.,40.1,20.2),box(40.05,20.,40.15,20.2)]
    result=sample(geometry,[{"basin_id":"A"},{"basin_id":"B"}],bounds,.025)
    expected=RADIUS**2*math.radians(.2)*(math.sin(math.radians(20.2))-math.sin(math.radians(20)))
    for res in map(str,LEVELS):
        v=result[res]
        assert (v["assigned_samples"],v["unassigned_samples"],v["ambiguous_samples"])==(32,16,16)
        assert v["distinct_sampled_basins"]==2
        assert abs(sum(r["sampled_area_km2"] for r in v["rows"])-expected)<.001
        for row in v["rows"]:
            total=sum(p["sampled_area_km2"] for p in row["basin_memberships"])+row["ambiguous_area_km2"]+row["unassigned_area_km2"]
            assert abs(total-row["sampled_area_km2"])<.00001
    print("PASS: distinct basin memberships, overlap and no-match accounting, spherical area conservation")

if __name__=="__main__":
    main()
