"""Sparse H3 reference index. No claims, release writes or automatic geometry migration."""
import argparse
from collections import Counter
import json
import math
from pathlib import Path

import h3

from pipelines.article_catalog import ROOT, iter_catalog
from pipelines.audit_spatial_foundation import inventory

SPEC = Path(__file__).resolve().parents[1] / "ontology/h3_grid.v1.json"
VERSION = "satac-h3-v1"
RESOLUTIONS = tuple(range(16))


def load_spec():
    s = json.loads(SPEC.read_bytes())
    if (s["version"] != VERSION or s["resolution_min"] != 0
        or s["resolution_max"] != 15 or s["default_reference_resolution"] != 4
        or s["max_neighbor_radius"] != 2 or s["python_dependency"] != "h3==4.3.1"
        or h3.versions()["python"] != "4.3.1"):
        raise ValueError("unexpected H3 contract or dependency version")
    return s


def resolution(value):
    if type(value) is not int or value not in RESOLUTIONS:
        raise ValueError("resolution must be integer 0..15")
    return value


def point_cell(point, res):
    """Input is longitude,latitude (not h3-py's latitude,longitude)."""
    res = resolution(res)
    if (not isinstance(point, (tuple, list)) or len(point) != 2
        or not all(type(v) in (int,float) and math.isfinite(v) for v in point)):
        raise ValueError("invalid longitude/latitude")
    lon, lat = point
    if not (-180 <= lon <= 180 and -90 <= lat <= 90):
        raise ValueError("longitude/latitude out of range")
    if lon == 180:
        lon = -180
    if abs(lat) == 90:
        lon = 0
    return h3.latlng_to_cell(lat, lon, res)


def valid_cell(cell):
    if not isinstance(cell, str) or not h3.is_valid_cell(cell) or cell != cell.lower():
        raise ValueError("invalid canonical H3 cell")
    return cell


def cell_info(cell, neighbor_radius=1):
    cell = valid_cell(cell)
    if type(neighbor_radius) is not int or not 0 <= neighbor_radius <= 2:
        raise ValueError("neighbor radius must be 0..2")
    res = h3.get_resolution(cell)
    lat, lon = h3.cell_to_latlng(cell)
    boundary = [[lng, lt] for lt,lng in h3.cell_to_boundary(cell)]
    boundary.append(boundary[0][:])
    # Do not emit a GeoJSON polygon: raw H3 vertices may cross the antimeridian
    # and require suitable spherical geometry handling before rendering.
    return {"grid_version": VERSION, "cell_id":cell, "resolution":res,
            "center_lonlat":[lon,lat], "boundary_lonlat":boundary,
            "boundary_semantics":"H3 spherical vertices; not render-ready GeoJSON",
            "crosses_antimeridian":any(abs(a[0]-b[0])>180 for a,b in zip(boundary,boundary[1:])),
            "area_km2":h3.cell_area(cell,unit="km^2"),
            "area_model":"H3_authalic_sphere",
            "pentagon":h3.is_pentagon(cell),
            "logical_parent_id":h3.cell_to_parent(cell,res-1) if res else None,
            "logical_child_ids":sorted(h3.cell_to_children(cell,res+1)) if res<15 else [],
            "neighbor_radius":neighbor_radius,
            "neighbor_ids":sorted(set(h3.grid_disk(cell,neighbor_radius))-{cell}),
            "spatial_domain":"unclassified", "knowledge_coverage":"not_assessed",
            "geometry_role":"reference_index",
            "hierarchy_semantics":"logical_not_exact_geometric_containment"}


def point_prefilter_bounds(info):
    """Conservative spherical-cap candidate bounds, never a containment test.

    A cap of radius <90 degrees is geodesically convex: it contains the
    minor great-circle boundary arcs joining its enclosed vertices. Inflate
    the vertex radius for numerical safety. Use no restriction for coarse
    cells, and no longitude restriction for polar/dateline cases. Direct H3
    point assignment remains authoritative.
    """
    if info["resolution"] < 4:
        return [-180.0,-90.0,180.0,90.0]
    lon,lat=map(math.radians,info["center_lonlat"])
    def angle(point):
        x,y=map(math.radians,point)
        a=math.sin((y-lat)/2)**2+math.cos(lat)*math.cos(y)*math.sin((x-lon)/2)**2
        return 2*math.asin(math.sqrt(max(0.0,min(1.0,a))))
    # Generous 0.1 degree pad also keeps near-boundary rounding conservative.
    radius=max(map(angle,info["boundary_lonlat"]))+math.radians(0.1)
    if radius>=math.pi/2:
        return [-180.0,-90.0,180.0,90.0]
    south=max(-90.0,math.degrees(lat-radius))
    north=min(90.0,math.degrees(lat+radius))
    if south<=-90 or north>=90:
        return [-180.0,south,180.0,north]
    delta=math.asin(min(1.0,math.sin(radius)/math.cos(lat)))
    west,east=math.degrees(lon-delta),math.degrees(lon+delta)
    if west<=-180 or east>=180:
        return [-180.0,south,180.0,north]
    return [west,south,east,north]


def direct_levels(point):
    """Do not derive geographic containment at coarse resolution from a fine ID."""
    return [point_cell(point,r) for r in RESOLUTIONS]


def build_sparse(res=4,root=ROOT):
    load_spec()
    res=resolution(res)
    legacy=inventory(root,include_cells=True)["cell_inventory"]
    centers=[]
    for c in legacy:
        centers.append({"legacy_grid_version":c["grid_version"],"legacy_id":c["cell_id"],
            "cell_id":point_cell(c["center"],res),"role":"center_reference_only",
            "geometry_equivalence":False,"metrics_transferred":False})
    anchors=[]
    for name,_,articles in iter_catalog(root):
        for a in articles:
            point=a.get("location")
            anchors.append({"article_id":a["id"],"collection":name,
                "cell_id":point_cell(point,res) if point is not None else None,
                "role":"reference_anchor_only","local_presence_asserted":False,
                "temporal_extent_asserted":False})
    return {"grid_version":VERSION,"resolution":res,"legacy_center_links":centers,
            "article_anchors":anchors}


def report(index):
    counts=Counter(r["cell_id"] for r in index["article_anchors"] if r["cell_id"])
    centers={r["cell_id"] for r in index["legacy_center_links"]}
    return {"grid_version":VERSION,"library_versions":h3.versions(),
            "supported_resolutions":list(RESOLUTIONS),"resolution":index["resolution"],
            "global_cells_at_resolution":h3.get_num_cells(index["resolution"]),
            "legacy_center_links":len(index["legacy_center_links"]),
            "distinct_legacy_center_cells":len(centers),
            "article_anchors":len(index["article_anchors"]),
            "article_anchors_indexed":sum(counts.values()),
            "distinct_article_anchor_cells":len(counts),
            "article_anchor_cells_outside_legacy_center_set":len(set(counts)-centers),
            "materialized_global_grid":False,"land_sea_classification":"not_assessed",
            "legacy_geometry_overlap":"not_computed",
            "scope":"offline reference index; no public release or factual attribution"}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--resolution",type=int,default=4,choices=RESOLUTIONS)
    p.add_argument("--point",nargs=2,type=float,metavar=("LON","LAT"))
    p.add_argument("--cell")
    p.add_argument("--include-index",action="store_true")
    p.add_argument("--output",type=Path)
    args=p.parse_args()
    if args.point is not None and args.cell is not None:
        p.error("choose --point or --cell")
    load_spec()
    if args.point is not None:
        data=cell_info(point_cell(args.point,args.resolution))
    elif args.cell is not None:
        data=cell_info(args.cell)
    else:
        index=build_sparse(args.resolution)
        data=report(index)
        if args.include_index:
            data["index"]=index
    raw=json.dumps(data,ensure_ascii=False,indent=2,sort_keys=True)+"\n"
    if args.output:
        args.output.parent.mkdir(parents=True,exist_ok=True)
        args.output.write_text(raw,encoding="utf-8")
    else:
        print(raw,end="")


if __name__=="__main__":
    main()
