"""Synthetic GLG overlap, water, unmapped and conservation checks."""
import math
from shapely.geometry import box
from pipelines.h3_mapped_geology import sample,RADIUS


def main():
    bounds=(40.,20.,40.2,20.2)
    # Eight columns: first two pC (same-code overlap in col 2),
    # third/fourth cross-code conflict, fifth/sixth Qf, seventh H2O,
    # eighth unmatched. Second run includes an unmapped code in col 8.
    g=[box(40,20,40.1,20.2),box(40.025,20,40.05,20.2),
       box(40.05,20,40.15,20.2),box(40.15,20,40.175,20.2)]
    c=["pC","pC","Qf","H2O"];legend={"pC":"Precambrian","Qf":"Fluvial","H2O":"Water"}
    l=sample(g,c,legend,bounds)
    expected={"rock":32,"ambiguous":16,"water_code":8,"unmapped":0,"unassigned":8}
    area=RADIUS**2*math.radians(.2)*(math.sin(math.radians(20.2))-math.sin(math.radians(20)))
    for v in l.values():
        assert v["sample_counts"]==expected
        assert v["same_code_overlap_samples"]==8 and v["glg_sample_counts"]=={"pC":16,"Qf":16}
        assert abs(math.fsum(r["sampled_area_km2"] for r in v["rows"])-area)<.001
        assert all(p["glg"]!="H2O" for r in v["rows"] for p in r["code_memberships"])
    l=sample(g+[box(40.175,20,40.2,20.2)],c+[None],legend,bounds)
    for v in l.values():
        assert v["sample_counts"]=={**expected,"unmapped":8,"unassigned":0}
    print("PASS: same-code overlap union with explicit flag, distinct-code ambiguity, water and unmapped isolation, H3 conservation")


if __name__=="__main__": main()
