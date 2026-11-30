"""Parallel hierarchical indexing grid: no land/sea or historical assertions."""
import argparse
from collections import Counter, defaultdict
import json
import math
from pathlib import Path

from pipelines.article_catalog import ROOT, iter_catalog
from pipelines.audit_spatial_foundation import inventory

SPEC = Path(__file__).resolve().parents[1] / "ontology/spatial_grid.v1.json"
# WGS84 ellipsoid. Rectangular cell boundaries follow meridians and parallels.
A = 6378137.0
E2 = 6.6943799901413165e-3


def load_spec(path=SPEC):
    s = json.loads(Path(path).read_bytes())
    if (s["version"] != "satac-angular-v1" or s["crs"] != "EPSG:4326"
        or s["origin"] != [-180, -90] or s["extent"] != [32, 10, 64, 38]
        or s["level_steps_degrees"] != [2, 1, 0.5]
        or s["spatial_domain"] != "unclassified"):
        raise ValueError("changed grid requires explicit version")
    return s


def rect_area_km2(bounds):
    """Exact ellipsoid surface integral between meridians and parallels."""
    w, s, e, n = bounds
    if not (-180 <= w < e <= 180 and -90 <= s < n <= 90):
        raise ValueError("invalid rectangle")
    ecc = math.sqrt(E2)
    def primitive(lat):
        u = math.sin(math.radians(lat))
        return (u / (1 - E2*u*u) + math.atanh(ecc*u)/ecc) / 2
    return A*A*(1-E2)*math.radians(e-w)*(primitive(n)-primitive(s))/1e6


def ident(level, x, y):
    return f"satac-angular-v1:{level}:{x}:{y}"


def tile_bounds(level, x, y):
    step = 2 / (2**level)
    w, s = -180 + x*step, -90 + y*step
    return [w, s, w+step, s+step]


def grid(s):
    w, south, e, north = s["extent"]
    result = {}
    for level, step in enumerate(s["level_steps_degrees"]):
        for x in range(int((w+180)/step), int((e+180)/step)):
            for y in range(int((south+90)/step), int((north+90)/step)):
                k = ident(level,x,y)
                b = tile_bounds(level,x,y)
                result[k] = {"id": k, "grid_version": s["version"], "level":level,
                    "x":x,"y":y,"bounds":b,"area_km2":rect_area_km2(b),
                    "parent_id":ident(level-1,x//2,y//2) if level else None,
                    "spatial_domain":"unclassified",
                    "geometry_role":"derived_reference_index"}
    for row in result.values():
        l,x,y = row["level"],row["x"],row["y"]
        row["children_ids"] = [ident(l+1,2*x+i,2*y+j) for i in range(2) for j in range(2)] if l<2 else []
        row["neighbor_ids"] = sorted(ident(l,x+i,y+j) for i,j in ((-1,0),(1,0),(0,-1),(0,1))
                                      if ident(l,x+i,y+j) in result)
    return result


def point_cell(s, point, level):
    if not isinstance(point,(tuple,list)) or len(point)!=2 or not all(
        type(v) in (int,float) and math.isfinite(v) for v in point):
        return None
    w,south,e,north=s["extent"]
    x,y=point
    if not (w<=x<e and south<=y<north):
        return None
    step=s["level_steps_degrees"][level]
    return ident(level,math.floor((x+180)/step),math.floor((y+90)/step))


def polygon_area(poly):
    # Translation avoids cancellation from large longitude/latitude offsets.
    if len(poly)<3:
        return 0.0
    ox,oy=poly[0]
    p=[(x-ox,y-oy) for x,y in poly]
    return abs(math.fsum(a[0]*b[1]-b[0]*a[1] for a,b in zip(p,p[1:]+p[:1])))/2


def clip(poly, axis, edge, keep_greater):
    if not poly:
        return []
    out=[]
    def inside(p):
        return p[axis]>=edge if keep_greater else p[axis]<=edge
    a=poly[-1]
    for b in poly:
        ai,bi=inside(a),inside(b)
        if ai!=bi:
            t=(edge-a[axis])/(b[axis]-a[axis])
            cross=[a[i]+t*(b[i]-a[i]) for i in range(2)]
            cross[axis]=edge
            out.append(tuple(cross))
        if bi:
            out.append(b)
        a=b
    return out


def overlap(poly,bounds):
    w,s,e,n=bounds
    for axis,edge,greater in ((0,w,True),(0,e,False),(1,s,True),(1,n,False)):
        poly=clip(poly,axis,edge,greater)
    return polygon_area(poly)


def legacy_crosswalk(s, tiles, legacy):
    """Positive-area overlap in lon/lat coordinates, not factual attribution.

    Degree-squared weights are used solely to test partition completeness.
    They are neither geodesic area shares nor knowledge coverage.
    """
    result=[]
    step=s["level_steps_degrees"][-1]
    for cell in legacy:
        poly=[tuple(p) for p in cell["geometry"]["coordinates"][0][:-1]]
        area=polygon_area(poly)
        lo=[min(p[i] for p in poly) for i in range(2)]
        hi=[max(p[i] for p in poly) for i in range(2)]
        hits=[]
        for x in range(math.floor((lo[0]+180)/step),math.floor((hi[0]+180)/step)+1):
            for y in range(math.floor((lo[1]+90)/step),math.floor((hi[1]+90)/step)+1):
                k=ident(2,x,y)
                if k not in tiles:
                    continue
                size=overlap(poly,tiles[k]["bounds"])
                if size>1e-12:
                    hits.append({"target_id":k,"overlap_degree2":size})
        if abs(math.fsum(h["overlap_degree2"] for h in hits)-area)>1e-9:
            raise ValueError("legacy cell not fully covered: "+cell["cell_id"])
        result.append({"legacy_grid_version":cell["grid_version"],"legacy_id":cell["cell_id"],
            "role":"index_geometry_overlap_only","targets":hits})
    return result


def build(root=ROOT):
    s=load_spec()
    tiles=grid(s)
    legacy=inventory(root,include_cells=True)["cell_inventory"]
    links=legacy_crosswalk(s,tiles,legacy)
    refs=[]
    for name,_,articles in iter_catalog(root):
        for a in articles:
            hits=[point_cell(s,a.get("location"),l) for l in range(3)]
            refs.append({"article_id":a["id"],"collection":name,"tile_ids":[k for k in hits if k],
                "role":"reference_anchor_only","local_presence_asserted":False})
    return {"spec":s,"tiles":tiles,"legacy_crosswalk":links,"article_anchors":refs}


def report(index):
    tiles=index["tiles"]
    links=index["legacy_crosswalk"]
    refs=index["article_anchors"]
    by_level={}
    for l in range(3):
        rows=[t for t in tiles.values() if t["level"]==l]
        represented={r["tile_ids"][l] for r in refs if r["tile_ids"]}
        by_level[str(l)]={"step_degrees":index["spec"]["level_steps_degrees"][l],
            "cells":len(rows),"area_km2":round(math.fsum(t["area_km2"] for t in rows),3),
            "cells_with_article_anchors":len(represented),
            "cells_without_article_anchors":len(rows)-len(represented),
            "area_min_km2":round(min(t["area_km2"] for t in rows),3),
            "area_max_km2":round(max(t["area_km2"] for t in rows),3)}
    covered={h["target_id"] for r in links for h in r["targets"]}
    return {"grid_version":index["spec"]["version"],"extent":index["spec"]["extent"],
        "levels":by_level,"tiles_total":len(tiles),"legacy_cells_preserved":len(links),
        "legacy_cells_with_complete_crosswalk":len(links),
        "legacy_detail_overlap_links":sum(len(r["targets"]) for r in links),
        "detail_cells_with_legacy_overlap":len(covered),
        "detail_cells_without_legacy_overlap":by_level["2"]["cells"]-len(covered),
        "article_anchors":len(refs),"article_anchors_inside_extent":sum(bool(r["tile_ids"]) for r in refs),
        "article_anchors_outside_or_missing":sum(not r["tile_ids"] for r in refs),
        "land_sea_classification":"not_run_no_verified_land_mask",
        "scope":"candidate indexing rectangles only; no knowledge, boundaries, publication or resource metrics transferred"}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--include-index",action="store_true")
    p.add_argument("--output",type=Path)
    args=p.parse_args()
    index=build()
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
