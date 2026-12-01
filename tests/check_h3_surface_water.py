"""Analytic line length conservation and multipart filtering checks."""
import math
from shapely.geometry import LineString, MultiLineString, GeometryCollection, Point
from pipelines.h3_surface_water import line_inventory,parts,RADIUS_KM

def main():
    # Equatorial line: exact spherical distance for longitude increments.
    line=LineString([(40,0),(40.1,0),(40.2,0)])
    result=line_inventory([line])
    expected=RADIUS_KM*math.radians(.2)
    for level in result.values():
        assert abs(level["mapped_centerline_km"]-expected)<1e-6
        assert sum(row["segment_count"] for row in level["rows"])==level["segments"]
        assert abs(sum(row["mapped_centerline_km"] for row in level["rows"])-expected)<1e-4
    assert len(list(parts(GeometryCollection([MultiLineString([line,line]),Point(0,0)]),"LineString")))==2
    print("PASS: spherical line-length conservation, exact H3 midpoint assignment, multipart filtering")

if __name__=="__main__":
    main()
