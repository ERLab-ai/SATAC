"""Regional experimental spherical intersection, not a historical presence assertion.

Stored public geometries are EPSG:4326 planar geometries. This optional query
interprets their existing vertices as minor great-circle edges. It neither
changes the stored geometry nor uses display-only H3 lines. Exclude wide,
polar, dateline and oversized inputs until separately validated.
"""
import json

MODEL = "regional_spherical_intersection_v1"
SUPPORTED_TYPES = ("LineString", "MultiLineString", "Polygon", "MultiPolygon")


def regional_cell_polygon(info):
    ring = info["boundary_lonlat"]
    if (info["resolution"] < 4 or info["crosses_antimeridian"]
            or not all(-170 <= x <= 170 and -80 <= y <= 80 for x,y in ring)
            or max(x for x,y in ring)-min(x for x,y in ring)>30
            or max(y for x,y in ring)-min(y for x,y in ring)>30):
        return None
    return {"type":"Polygon","coordinates":[ring]}


def match_extents(conn, polygon, geometries):
    """Match only public geometries supplied by the release reader.

    Return (matched input indices, skipped count). A bbox is used solely to
    reject unsupported input shapes, never as the spatial intersection test.
    CASE prevents unsupported shapes from reaching the geography operator.
    """
    candidates = [(i,g["geometry"]) for i,g in enumerate(geometries)
                  if g.get("geometry",{}).get("type") in SUPPORTED_TYPES]
    if not candidates:
        return [],0
    if len(candidates)>1000:
        raise ValueError("extent_page_budget_exceeded")
    rows = conn.execute("""
        WITH cell AS MATERIALIZED (
            SELECT public.ST_ForcePolygonCCW(public.ST_GeomFromGeoJSON(%s::jsonb))::public.geography AS g
        ), inputs AS MATERIALIZED (
            SELECT (v->>0)::int AS idx, public.ST_GeomFromGeoJSON(v->1) AS g
            FROM jsonb_array_elements(%s::jsonb) v
        ), screened AS MATERIALIZED (
            SELECT idx,g,(public.ST_IsValid(g) AND NOT public.ST_IsEmpty(g)
              AND public.ST_NPoints(g)<=10000
              AND public.ST_XMin(g)>=-170 AND public.ST_XMax(g)<=170
              AND public.ST_YMin(g)>=-80 AND public.ST_YMax(g)<=80
              AND public.ST_XMax(g)-public.ST_XMin(g)<=30
              AND public.ST_YMax(g)-public.ST_YMin(g)<=30) AS supported
            FROM inputs
        )
        SELECT idx,supported,CASE WHEN supported THEN
          public.ST_Intersects(public.ST_ForcePolygonCCW(screened.g)::public.geography,cell.g)
          ELSE false END AS matched
        FROM screened CROSS JOIN cell ORDER BY idx
    """,(json.dumps(polygon),json.dumps(candidates))).fetchall()
    return [r["idx"] for r in rows if r["matched"]],sum(not r["supported"] for r in rows)
