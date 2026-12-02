"""Independently verify the pinned HydroBASINS report at sample centers.

Use within on unclipped geometries, rather than the production prepared
contains on clipped geometries. This shares the source, H3, GEOS and
make_valid for invalid geometry; it is not an exact polygon overlay audit.
"""
import argparse
from collections import Counter, defaultdict
import hashlib
import io
import json
import math
from pathlib import Path
import sys
import zipfile

import h3
import numpy as np
import shapefile
import shapely
from shapely import STRtree, make_valid, points
from shapely.geometry import box, shape

PIN = "3252345db85fcb23eca26cad2f0848b613966fc6e23dccbaef74196b6af43e39"
WINDOW = (34., 12., 60., 34.)
RADIUS = 6371.007180918475
EXPECTED = {4: (4011, 5266, 1592), 5: (27452, 25622, 4699)}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def read_geometries(report, folder):
    study = box(*WINDOW)
    geometries, ids, invalid, retained = [], [], [], []
    source_counts = {}
    for source in report["sources"]:
        region = source["region"]
        stem = f"hybas_{region}_lev05_v1c"
        path = folder / (stem + ".zip")
        require(path.stat().st_size == source["archive_bytes"] <= 96 * 1024 * 1024, "archive size")
        raw = path.read_bytes()
        require(hashlib.sha256(raw).hexdigest() == source["archive_sha256"], "archive digest")
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            names = {}
            for ext in ("shp", "shx", "dbf", "prj"):
                matches = [n for n in archive.namelist() if Path(n).name.lower() == stem + "." + ext]
                require(len(matches) == 1, "source component inventory")
                names[ext] = matches[0]
            require(sum(archive.getinfo(n).file_size for n in names.values()) <= 350 * 1024 * 1024, "source size")
            crs = archive.read(names["prj"]).decode("ascii")
            require("WGS" in crs and "1984" in crs and "GEOGCS" in crs, "source CRS")
            with shapefile.Reader(**{k: io.BytesIO(archive.read(names[k])) for k in ("shp", "shx", "dbf")}) as reader:
                source_counts[region] = 0
                for rec in reader.iterShapeRecords():
                    if not box(*rec.shape.bbox).intersects(study):
                        continue
                    g = shape(rec.shape.__geo_interface__)
                    v = rec.record.as_dict()
                    ident = str(int(v["HYBAS_ID"]))
                    if not g.is_valid:
                        invalid.append({"basin_id": ident, "region": region, "reason": shapely.is_valid_reason(g)})
                        g = make_valid(g)
                    if g.intersection(study).area <= 0:
                        continue
                    geometries.append(g)  # Deliberately retain unclipped geometry for point testing.
                    ids.append(ident)
                    source_counts[region] += 1
                    retained.append({"basin_id": ident, "source_region": region,
                                     "pfaf_id": str(int(v["PFAF_ID"])), "next_down": str(int(v["NEXT_DOWN"])),
                                     "endo_code": int(v["ENDO"]), "source_sub_area_km2": float(v["SUB_AREA"])})
    require(len(ids) == len(set(ids)) == len(report["basins"]) == 202, "retained inventory")
    require({m["basin_id"]: m for m in retained} == {m["basin_id"]: m for m in report["basins"]}, "retained metadata")
    require(source_counts == {s["region"]: s["polygons_intersecting_window"] for s in report["sources"]}, "source counts")
    return geometries, ids, invalid, source_counts


def verify(report_path, folder):
    raw = Path(report_path).read_bytes()
    require(hashlib.sha256(raw).hexdigest() == PIN, "report identity")
    report = json.loads(raw)
    require(report["publication_decision"] is None and h3.versions()["python"] == "4.3.1", "reference contract")
    geometries, ids, invalid, counts = read_geometries(report, Path(folder))
    tree = STRtree(geometries)
    xs = 34 + (np.arange(1040) + .5) * .025
    ys = 12 + (np.arange(880) + .5) * .025
    levels = {r: defaultdict(lambda: defaultdict(lambda: [0, 0.])) for r in EXPECTED}
    assignments = Counter()
    for y in ys:
        matches = defaultdict(set)
        for i, k in zip(*tree.query(points(xs, np.full(len(xs), y)), predicate="within")):
            matches[int(i)].add(ids[int(k)])
        weight = RADIUS**2 * math.radians(.025) * (math.sin(math.radians(y+.0125)) - math.sin(math.radians(y-.0125)))
        for i, x in enumerate(xs):
            hit = matches.get(i, ())
            category = next(iter(hit)) if len(hit) == 1 else ("ambiguous" if hit else "unassigned")
            assignments["assigned" if len(hit) == 1 else category] += 1
            for res, cells in levels.items():
                part = cells[h3.latlng_to_cell(float(y), float(x), res)][category]
                part[0] += 1
                part[1] += weight
    require((assignments["assigned"], assignments["unassigned"], assignments["ambiguous"]) == (693782, 221418, 0), "assignment totals")
    summaries = {}
    for res, cells in levels.items():
        rows = {r["cell_id"]: r for r in report["levels"][str(res)]["rows"]}
        require(set(rows) == set(cells), "cell inventory")
        memberships = multi = 0
        max_area_delta = max_fraction_delta = 0.
        for cell, parts in cells.items():
            row = rows[cell]
            n = sum(v[0] for v in parts.values())
            mass = math.fsum(v[1] for v in parts.values())
            require(row["sample_count"] == n, "cell sample count")
            delta = abs(row["sampled_area_km2"] - mass)
            require(delta <= 1e-6, "cell area")
            max_area_delta = max(max_area_delta, delta)
            expected = {k: v for k, v in parts.items() if k not in ("unassigned", "ambiguous")}
            actual = {p["basin_id"]: p for p in row["basin_memberships"]}
            require(set(expected) == set(actual) and len(actual) == len(row["basin_memberships"]), "basin membership inventory")
            multi += len(expected) > 1
            for k, (sample_count, area) in expected.items():
                p = actual[k]
                require(p["sample_count"] == sample_count, "membership count")
                delta = abs(p["sampled_area_km2"] - area)
                frac_delta = abs(p["sampled_fraction"] - area/mass)
                require(delta <= 1e-6 and frac_delta <= 1e-8, "membership area or fraction")
                max_area_delta = max(max_area_delta, delta)
                max_fraction_delta = max(max_fraction_delta, frac_delta)
                memberships += 1
            for key in ("unassigned", "ambiguous"):
                sample_count, area = parts.get(key, (0, 0.))
                delta = abs(row[key+"_area_km2"] - area)
                require(row[key+"_samples"] == sample_count and delta <= 1e-6, "unassigned/ambiguous mass")
                max_area_delta = max(max_area_delta, delta)
            require(row["assigned_samples"] == sum(v[0] for v in expected.values()), "assigned mass")
        require((len(rows), memberships, multi) == EXPECTED[res], "level totals")
        require(sum(r["sample_count"] for r in rows.values()) == 915200, "regional sample count")
        summaries[str(res)] = {"verified_cells": len(rows), "verified_memberships": memberships,
                               "multi_basin_cells": multi, "sample_count": 915200,
                               "max_area_delta_km2": max_area_delta, "max_fraction_delta": max_fraction_delta}
    return {"format": "satac-hydrobasins-independent-sample-geometry-audit-v1", "report_sha256": PIN,
            "source_archive_sha256": {s["region"]: s["archive_sha256"] for s in report["sources"]},
            "source_records_retained": counts, "invalid_geometries_before_make_valid": invalid,
            "sample_assignments": {k: assignments[k] for k in ("assigned", "unassigned", "ambiguous")}, "levels": summaries,
            "method": "STRtree within predicate on unclipped source geometry, make_valid only where invalid; independently aggregate direct H3 center assignments and spherical sample weights",
            "versions": {"python": sys.version.split()[0], "h3": h3.versions(), "shapely": shapely.__version__,
                         "numpy": np.__version__, "pyshp": shapefile.__version__},
            "source_geometry_repair_in_audit": bool(invalid), "exact_polygon_overlap_proven": False,
            "complete_cell_coverage_asserted": False, "water_presence_asserted": False,
            "historical_extent_asserted": False, "publication_decision": None}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--report", type=Path, required=True)
    p.add_argument("--archive-dir", type=Path, required=True)
    p.add_argument("--output", type=Path, required=True)
    a = p.parse_args()
    result = verify(a.report, a.archive_dir)
    a.output.write_text(json.dumps(result, sort_keys=True, allow_nan=False)+"\n")
    print(json.dumps({"report_sha256": PIN, "sample_assignments": result["sample_assignments"],
                      "invalid_geometries_before_make_valid": len(result["invalid_geometries_before_make_valid"]),
                      "levels": result["levels"], "publication_decision": None}, sort_keys=True))


if __name__ == "__main__":
    main()
