"""Validate the full gradient inventory and its independent relief counterpart."""
import json
import math
from pathlib import Path
import sys

def main(gradient,relief):
    g=json.loads(Path(gradient).read_text())
    z=json.loads(Path(relief).read_text())
    assert g["source"]["sha256"]==z["source"]["sha256"]
    assert g["source_sample_count"]==z["sample_count"]
    assert g["interior_sample_count"]==1318*1558
    assert g["excluded_outer_sample_count"]+g["interior_sample_count"]==g["source_sample_count"]
    out={}
    for res,level in g["levels"].items():
        source={p["cell_id"]:p for p in z["levels"][res]["rows"]}
        seen=set()
        for p in level["rows"]:
            c=p["cell_id"]
            assert c in source and c not in seen
            seen.add(c)
            assert 0<p["sample_count"]<=source[c]["sample_count"]
            assert 0<=p["directional_samples"]<=p["valid_gradient_samples"]<=p["sample_count"]
            assert p["flat_samples"]+p["directional_samples"]==p["valid_gradient_samples"]
            if p["valid_gradient_samples"]:
                assert 0<=p["min_slope_deg"]<=p["mean_slope_deg"]<=p["max_slope_deg"]<90
                assert math.isfinite(p["stddev_slope_deg"]) and p["stddev_slope_deg"]>=0
            else:
                assert p["mean_slope_deg"] is None
            if p["mean_downslope_bearing_deg"] is not None:
                assert 0<=p["mean_downslope_bearing_deg"]<360
                assert p["direction_resultant"]>=.1
        assert sum(p["sample_count"] for p in level["rows"])==g["interior_sample_count"]
        assert sum(p["valid_gradient_samples"] for p in level["rows"])==level["valid_gradient_samples"]
        out[res]={"verified_cells":len(seen),"relief_only_cells":len(source.keys()-seen),
                  "valid_gradient_samples":level["valid_gradient_samples"],
                  "directional_samples":level["directional_samples"]}
    print(json.dumps({"gradient_inventory_verified":out},ensure_ascii=False))

if __name__=="__main__":
    main(*sys.argv[1:])
