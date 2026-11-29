"""Conservative display of H3 candidate boundary edges, not a coverage assertion."""
import math

from pipelines.h3_viewport import MERCATOR_LIMIT


def edge_parts(a,b):
    """Linear lon/lat display segments, split at the dateline and clipped to Mercator.

    No closing seam is invented and no polygon area or geographic intersection
    is inferred from these segments.
    """
    x,y=a; u,v=b
    if not all(math.isfinite(t) for t in (x,y,u,v)):
        raise ValueError("nonfinite vertex")
    if u-x>180:
        u-=360
    elif u-x< -180:
        u+=360
    if y==v:
        if abs(y)>MERCATOR_LIMIT:
            return []
        lo,hi=0.0,1.0
    else:
        t0,t1=sorted(((-MERCATOR_LIMIT-y)/(v-y),(MERCATOR_LIMIT-y)/(v-y)))
        lo,hi=max(0.0,t0),min(1.0,t1)
    if lo>=hi:
        return []
    points=[lo,hi]
    if u!=x:
        for seam in (-180,180):
            t=(seam-x)/(u-x)
            if lo<t<hi:
                points.append(t)
    points.sort()
    parts=[]
    for p,q in zip(points,points[1:]):
        mid=x+(u-x)*(p+q)/2
        shift=360*math.floor((mid+180)/360)
        coords=[[max(-180,min(180,x+(u-x)*t-shift)),
                 max(-MERCATOR_LIMIT,min(MERCATOR_LIMIT,y+(v-y)*t))] for t in (p,q)]
        if coords[0]!=coords[1]:
            parts.append(coords)
    return parts


def boundary_lines(boundary):
    pts=[[lon,lat] for lat,lon in boundary]
    return [part for a,b in zip(pts,pts[1:]+pts[:1]) for part in edge_parts(a,b)]


def display_candidates(bounds,zoom):
    import h3
    from pipelines.h3_coverage import coverage
    result=coverage(bounds,zoom)
    if result["status"]!="candidate_set":
        return None
    features=[]
    for cell in result["cell_ids"]:
        if not h3.is_valid_cell(cell) or h3.get_resolution(cell)!=result["resolution"]:
            raise ValueError("invalid candidate identity")
        lines=boundary_lines(h3.cell_to_boundary(cell))
        if lines:
            features.append({"type":"Feature","geometry":{"type":"MultiLineString","coordinates":lines},
                "properties":{"id":cell,"resolution":result["resolution"]}})
    return {"grid_version":result["grid_version"],"resolution":result["resolution"],
            "candidate_count":result["cell_count"],"drawn_count":len(features),
            "mode":result["mode"],"complete_viewport_coverage":False,
            "geometry_semantics":"approximate_reference_boundary_lines",
            "data":{"type":"FeatureCollection","features":features}}
