"""Synthetic geometry, inventory and conservation checks; not source verification."""
import json
import math
from pathlib import Path
import tempfile
from shapely.geometry import box, Polygon, mapping
from pipelines.h3_geologic_provinces import load, sample, RADIUS


def main():
    bounds=(40.,20.,40.2,20.2)
    geoms=[box(40,20,40.1,20.2),box(40.05,20,40.15,20.2),Polygon([(40,20),(40.1,20.1),(40,20.1),(40.1,20),(40,20)]),box(50,30,51,31)]
    features=[{"type":"Feature","properties":{"OBJECTID":i,"NAME":f"synthetic {i}","PNUM":i,"CODE":None,"PRV2BG_ID":i},"geometry":mapping(g)} for i,g in enumerate(geoms,1)]
    with tempfile.TemporaryDirectory() as t:
        source=Path(t)/"source.json"; ids=Path(t)/"ids.json"
        source.write_text(json.dumps({"type":"FeatureCollection","features":features}))
        ids.write_text(json.dumps({"objectIdFieldName":"OBJECTID","objectIds":[1,2,3,4]}))
        g,m,inventory,_=load(source,ids,bounds)
        assert [r["status"] for r in inventory]==["retained","retained","invalid_geometry_excluded","outside_window"]
        levels=sample(g,m,bounds)
        expected=RADIUS**2*math.radians(.2)*(math.sin(math.radians(20.2))-math.sin(math.radians(20)))
        for v in levels.values():
            assert v["sample_counts"]=={"assigned":32,"unassigned":16,"ambiguous":16}
            assert abs(math.fsum(r["sampled_area_km2"] for r in v["rows"])-expected)<.001
            for row in v["rows"]:
                assert abs(sum(p["sampled_area_km2"] for p in row["province_memberships"])+row["unassigned_area_km2"]+row["ambiguous_area_km2"]-row["sampled_area_km2"])<.00001
        ids.write_text(json.dumps({"objectIdFieldName":"OBJECTID","objectIds":[1,2,3,4,5]}))
        try: load(source,ids,bounds)
        except ValueError as e: assert "inventory mismatch" in str(e)
        else: raise AssertionError("truncated response accepted")
    print("PASS: source inventory, invalid/outside exclusion, overlap and unassigned mass, H3 conservation, incomplete response rejected")


if __name__=="__main__": main()
