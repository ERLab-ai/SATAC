"""Analytic sampling checks with two overlapping catchment polygons."""
import math
import numpy as np
from shapely import points, prepare, STRtree
from shapely.geometry import box, Polygon
from pipelines.h3_hydrobasins_area import sample, LEVELS, RADIUS, interior_hits

def check_prepared_equivalence():
    g=np.asarray([Polygon([(0,0),(4,0),(4,4),(0,4)],
        holes=[[(1,1),(1,3),(3,3),(3,1)]]),box(2,0,5,4)],dtype=object)
    p=points([0,.5,1,2,3,4,4.5,5,9],[2,2,2,2,.5,2,2,2,9])
    tree=STRtree(g)
    expected=set(zip(*tree.query(p,predicate="within")))
    prepare(g)
    assert set(zip(*interior_hits(tree,g,p)))==expected=={(1,0),(4,0),(4,1),(5,1),(6,1)}
    assert len(interior_hits(tree,g,points([9],[9]))[0])==0
    print("PASS: prepared containment matches within for holes, boundaries, overlap and empty hits")


def main():
    check_prepared_equivalence()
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
