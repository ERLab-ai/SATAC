"""Read-only baseline inventory; derived grid is not historical or claim geometry."""
import argparse
from collections import Counter
import hashlib
import json
import math
from pathlib import Path

from pipelines.article_catalog import ROOT
from pipelines.audit_article_catalog import report as article_report

CELL_FILE = "cell_metrics.v0.13.json"
CELL_BLOB = "f972ecd97ea4173c8fd242c6cb7fd34d7055b992"
GEO_FILE = "geology.v0.13.json"
GEO_BLOB = "3bc57d1e91333e81952f95df329ddef246658aeb"
GRID_VERSION = "cells-v0.13"
RADIUS = 0.72


def read_pinned(root, filename, expected):
    raw = (Path(root) / filename).read_bytes()
    blob = hashlib.sha1(b"blob " + str(len(raw)).encode() + bytes([0]) + raw).hexdigest()
    if blob != expected:
        raise ValueError("pinned grid input mismatch: " + filename)
    return json.loads(raw), hashlib.sha256(raw).hexdigest()


def center(c, t):
    # Exact legacy prepare_cells.py transform; lon/lat order.
    return (c * 1.5 * RADIUS * .36 - 180,
            90 - (t + (c % 2) * .5) * math.sqrt(3) * RADIUS * .36)


def ring(c, t):
    lon, lat = center(c, t)
    # Counter-clockwise exterior in longitude/latitude, explicitly closed.
    vertices = [[lon + RADIUS * .36 * math.cos(i * math.pi / 3),
                 lat + RADIUS * .36 * math.sin(i * math.pi / 3)]
                for i in range(6)]
    return vertices + [vertices[0][:]]


def neighbors(c, t):
    return {(c, t - 1), (c, t + 1)} | {
        (c + dc, t + dt) for dc in (-1, 1) for dt in (c % 2 - 1, c % 2)}


def key(pair):
    return f"{pair[0]},{pair[1]}"


def inventory(root=ROOT, include_cells=False, verify_geodesic=False):
    d, metric_sha = read_pinned(root, CELL_FILE, CELL_BLOB)
    g, geo_sha = read_pinned(root, GEO_FILE, GEO_BLOB)
    rows = d["rows"]
    if d["radius"] != RADIUS or len(rows) != 2480:
        raise ValueError("unexpected grid radius or inventory")
    by_id = {}
    for c, t, a, w in rows:
        if type(c) is not int or type(t) is not int:
            raise ValueError("non-integer cell identity")
        if (c, t) in by_id:
            raise ValueError("duplicate cell")
        lon, lat = center(c, t)
        if not (34 <= lon <= 60 and 12 <= lat <= 34):
            raise ValueError("center outside reference scope")
        if not (math.isfinite(a) and a > 0 and math.isfinite(w) and w >= 0):
            raise ValueError("invalid source metrics")
        by_id[c, t] = (a, w)
    keys = set(by_id)
    provinces = {p["id"] for p in g["provinces"]}
    associations = g["cell_provinces"]
    if len(provinces) != 44 or len(associations) != 1847:
        raise ValueError("unexpected geology inventory")
    if not set(associations) <= {key(k) for k in keys}:
        raise ValueError("unknown associated cell")
    if any(not ids or len(ids) != len(set(ids)) or not set(ids) <= provinces
           for ids in associations.values()):
        raise ValueError("invalid province association")
    adjacency = {k: neighbors(*k) & keys for k in keys}
    if any(k not in adjacency[n] for k, ns in adjacency.items() for n in ns):
        raise ValueError("asymmetric adjacency")
    degrees = Counter(map(len, adjacency.values()))
    remaining = set(keys)
    components = []
    while remaining:
        start = min(remaining)
        remaining.remove(start)
        todo = [start]
        size = 0
        while todo:
            here = todo.pop()
            size += 1
            found = adjacency[here] & remaining
            remaining.difference_update(found)
            todo.extend(found)
        components.append(size)
    areas = [a for a, _ in by_id.values()]
    water = [w for _, w in by_id.values()]
    out = {
        "scope": "offline candidate inventory; not current public release, coverage review or proof of local presence",
        "grid_version": GRID_VERSION, "crs": "EPSG:4326",
        "source_blobs": {CELL_FILE: CELL_BLOB, GEO_FILE: GEO_BLOB},
        "source_sha256": {CELL_FILE: metric_sha, GEO_FILE: geo_sha},
        "coverage": d["coverage"], "reference": d["reference"],
        "geometry": "derived legacy display hexagons; no historical geometry or authoritative boundaries",
        "cells": len(keys), "area_km2": {"minimum": min(areas), "maximum": max(areas),
            "sum_full_hexagons": round(math.fsum(areas), 1)},
        "watercourse": {"positive_length_cells": sum(w > 0 for w in water),
            "sum_mapped_km": round(math.fsum(water), 2)},
        "geology": {"provinces": len(provinces), "volcanic_records": len(g["volcanoes"]),
            "cells_with_inherited_association": len(associations),
            "cells_without_inherited_association": len(keys) - len(associations),
            "province_cell_pairs": sum(map(len, associations.values())),
            "cells_with_watercourse_and_province": sum(w > 0 and key(k) in associations for k, (_, w) in by_id.items())},
        "neighbors": {"undirected_edges": sum(map(len, adjacency.values())) // 2,
            "degree_counts": dict(sorted(degrees.items())),
            "component_sizes": sorted(components, reverse=True)},
        "gaps": ["marine-center cells not represented", "no authoritative cell polygons stored in current metric payload",
            "no cell-definition coverage reviews or local article assignments inferred",
            "watercourse length is not water availability; missing association is not absence of geology"],
        "geodesic_check": {"status": "not_run", "reason": "optional independent PyProj check"},
    }
    if verify_geodesic:
        from pyproj import Geod
        geod = Geod(ellps="WGS84")
        mismatches = []
        for k, (a, _) in by_id.items():
            points = ring(*k)
            measured = abs(geod.polygon_area_perimeter(*zip(*points))[0]) / 1e6
            if round(measured, 1) != a:
                mismatches.append(key(k))
        out["geodesic_check"] = {"status": "passed" if not mismatches else "failed",
                                  "checked": len(keys), "mismatches": sorted(mismatches),
                                  "method": "WGS84; compare rounded to 0.1 km2"}
        if mismatches:
            raise ValueError("derived geodesic area differs from pinned source")
    if include_cells:
        out["cell_inventory"] = [
            {"cell_id": key(k), "grid_version": GRID_VERSION,
             "center": list(center(*k)), "geometry": {"type": "Polygon", "coordinates": [ring(*k)]},
             "geometry_role": "derived_display_grid", "source_area_km2": by_id[k][0],
             "source_watercourse_km": by_id[k][1], "inherited_province_ids": associations.get(key(k), []),
             "neighbor_ids": [key(n) for n in sorted(adjacency[k])],
             "knowledge_coverage": "not_assessed"}
            for k in sorted(keys)]
    return out


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output", type=Path)
    p.add_argument("--include-cells", action="store_true")
    p.add_argument("--verify-geodesic", action="store_true")
    args = p.parse_args()
    data = inventory(include_cells=args.include_cells, verify_geodesic=args.verify_geodesic)
    a = article_report()
    data["encyclopedia"] = {k: a[k] for k in ("articles", "sections", "directed_links",
        "bibliography_entries", "distinct_url_strings", "issues", "duplicate_title_strings")}
    result = json.dumps(data, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(result, encoding="utf-8")
    else:
        print(result, end="")


if __name__ == "__main__":
    main()
