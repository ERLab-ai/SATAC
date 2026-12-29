#!/usr/bin/env python3
"""Read-only dry-run audit and re-anchoring planner for cluttered SATAC articles.

Scans ``data/migration_samples/*.json`` without mutating any source files, detects
articles whose ``[lon, lat]`` coordinates are independent of overcrowded anchors
(by default ``article:gulf_pearling`` and ``article:region_*``), and proposes
deterministic re-anchoring targets:

  1. Nearest GeoNames entity (``geonames:<id>``) within ``--max-geonames-km``
     when loaded from repo samples or a ``--geonames-dir`` bulk dump
     (``*.zip``, ``*.candidates.jsonl``, or ``*.txt``).
  2. Otherwise, the canonical H3 cell (``h3:<cell_id>``) at ``--h3-resolution``
     (default ``4`` per ``ontology/h3_grid.v1.json``; supports ``0..15``).

If ``h3`` (``h3==4.3.1``) is not installed in the active Python environment, the
script never fabricates H3 hex IDs; it emits clearly marked ``h3-pending:...``
grid buckets and reports ``h3_available: false`` in the summary and JSON report.
"""

from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime, timezone
import hashlib
import io
import json
import math
from pathlib import Path
import sys
import zipfile
from typing import Any, Iterable

try:
    import h3 as _h3  # type: ignore[import-not-found]
except ImportError:
    _h3 = None


ROOT = Path(__file__).resolve().parent.parent
DEFAULT_SAMPLES_DIR = ROOT / "data" / "migration_samples"
DEFAULT_DISCOVERY_DIR = ROOT / "data" / "discovery"
DEFAULT_H3_SPEC = ROOT / "ontology" / "h3_grid.v1.json"

PLAN_VERSION = "satac-reanchor-dry-run-v1"
EARTH_RADIUS_KM = 6371.0088
GEONAMES_FEATURE_CLASSES = frozenset("HTVUPALS")
H3_SUMMARY_LEVELS = (4, 5, 6, 7)


@dataclass(frozen=True)
class GeoEntity:
    geonames_id: int
    name: str
    country: str
    feature_code: str
    lon: float
    lat: float
    source: str


def haversine_km(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    """Great-circle distance in kilometers between two WGS84 points."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlam = math.radians(lon2 - lon1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlam / 2.0) ** 2
    )
    return 2.0 * EARTH_RADIUS_KM * math.asin(min(1.0, math.sqrt(a)))


def valid_lonlat(value: Any) -> tuple[float, float] | None:
    """Validate SATAC ``[lon, lat]`` coordinate pair."""
    if not isinstance(value, (list, tuple)) or len(value) != 2:
        return None
    try:
        lon = float(value[0])
        lat = float(value[1])
    except (TypeError, ValueError):
        return None
    if not (math.isfinite(lon) and math.isfinite(lat)):
        return None
    if not (-180.0 <= lon <= 180.0 and -90.0 <= lat <= 90.0):
        return None
    return (lon, lat)


def load_default_h3_resolution(spec_path: Path = DEFAULT_H3_SPEC) -> int:
    """Read SATAC's default reference H3 resolution from ontology/h3_grid.v1.json."""
    if spec_path.exists():
        try:
            spec = json.loads(spec_path.read_text(encoding="utf-8"))
            res = int(spec.get("default_reference_resolution", 4))
            if 0 <= res <= 15:
                return res
        except (OSError, ValueError, TypeError):
            pass
    return 4


def h3_cell_for_point(lon: float, lat: float, resolution: int) -> tuple[str, bool]:
    """Return ``(anchor_token, is_real_h3)`` for ``[lon, lat]`` at ``resolution``."""
    if _h3 is not None:
        cell = _h3.latlng_to_cell(lat, lon, resolution)
        return (f"h3:{cell}", True)
    # Deterministic, clearly non-H3 diagnostic bucket when h3 is unavailable.
    # Resolution step approximates H3 edge scale so cell counts stay informative.
    deg_step = max(0.0005, 10.0 / (2.6 ** max(0, resolution - 1)))
    lat_bin = math.floor(lat / deg_step)
    lon_bin = math.floor(lon / deg_step)
    return (f"h3-pending:r{resolution}:{lat_bin}_{lon_bin}", False)


def extract_records(payload: Any) -> list[dict[str, Any]]:
    """Extract article-anchor wrapper records from heterogeneous SATAC JSON files."""
    if isinstance(payload, list):
        return [item for item in payload if isinstance(item, dict)]
    if isinstance(payload, dict):
        if "anchor" in payload and "article" in payload:
            return [payload]
        for key in ("items", "records", "articles"):
            val = payload.get(key)
            if isinstance(val, list):
                return [item for item in val if isinstance(item, dict)]
    return []


def scan_migration_samples(samples_dir: Path) -> tuple[list[dict[str, Any]], dict[str, tuple[float, float]], int]:
    """Read all JSON files in ``samples_dir`` without mutating anything.

    Returns ``(records, anchor_coords, file_count)``.
    """
    json_files = sorted(samples_dir.glob("*.json"))
    anchor_coords: dict[str, tuple[float, float]] = {}
    records: list[dict[str, Any]] = []

    for path in json_files:
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            print(f"[warn] skipping unreadable JSON {path.name}: {exc}", file=sys.stderr)
            continue

        # Capture canonical encyclopedia / standalone article coordinates for anchor lookup.
        if isinstance(payload, dict) and isinstance(payload.get("articles"), list):
            for art in payload["articles"]:
                if isinstance(art, dict) and art.get("id"):
                    loc = valid_lonlat(art.get("location"))
                    if loc is not None:
                        anchor_coords[f"article:{art['id']}"] = loc

        for item in extract_records(payload):
            article = item.get("article")
            if not isinstance(article, dict):
                continue
            art_id = article.get("id")
            loc = valid_lonlat(article.get("location"))
            if art_id and loc is not None:
                anchor_coords[f"article:{art_id}"] = loc
            records.append(
                {
                    "file": path.name,
                    "anchor": item.get("anchor"),
                    "article_id": art_id,
                    "title": article.get("title", ""),
                    "category": article.get("category", ""),
                    "location": loc,
                }
            )

    return records, anchor_coords, len(json_files)


class SpatialGeoNamesIndex:
    """Pure-stdlib grid-bucketed spatial index for fast Haversine nearest-neighbor lookup."""

    def __init__(self, cell_deg: float = 0.25) -> None:
        self.cell_deg = cell_deg
        self._buckets: dict[tuple[int, int], list[GeoEntity]] = defaultdict(list)
        self._by_id: dict[int, GeoEntity] = {}

    def add(self, entity: GeoEntity) -> None:
        if entity.geonames_id in self._by_id:
            return
        self._by_id[entity.geonames_id] = entity
        bx = math.floor(entity.lon / self.cell_deg)
        by = math.floor(entity.lat / self.cell_deg)
        self._buckets[(bx, by)].append(entity)

    def __len__(self) -> int:
        return len(self._by_id)

    def nearest(self, lon: float, lat: float, max_km: float) -> tuple[GeoEntity, float] | None:
        if not self._by_id:
            return None
        # Compute conservative search radius in grid cells.
        lat_deg_span = max_km / 110.574
        cos_lat = max(0.05, math.cos(math.radians(lat)))
        lon_deg_span = max_km / (111.320 * cos_lat)
        rx = int(math.ceil(lon_deg_span / self.cell_deg)) + 1
        ry = int(math.ceil(lat_deg_span / self.cell_deg)) + 1

        bx0 = math.floor(lon / self.cell_deg)
        by0 = math.floor(lat / self.cell_deg)

        best_entity: GeoEntity | None = None
        best_dist = max_km + 1e-9

        for dx in range(-rx, rx + 1):
            for dy in range(-ry, ry + 1):
                bucket = self._buckets.get((bx0 + dx, by0 + dy))
                if not bucket:
                    continue
                for ent in bucket:
                    dist = haversine_km(lon, lat, ent.lon, ent.lat)
                    if dist < best_dist:
                        best_dist = dist
                        best_entity = ent

        if best_entity is None or best_dist > max_km:
            return None
        return (best_entity, best_dist)


def _load_geonames_json_file(path: Path, index: SpatialGeoNamesIndex) -> int:
    if not path.exists():
        return 0
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return 0

    added = 0
    rows = payload.get("records") if isinstance(payload, dict) else payload
    if not isinstance(rows, list):
        return 0

    for row in rows:
        if not isinstance(row, dict):
            continue
        gid = row.get("id") or row.get("source_id") or row.get("geonames_id")
        loc = valid_lonlat(row.get("location"))
        if loc is None and "lat" in row and "lon" in row:
            loc = valid_lonlat([row["lon"], row["lat"]])
        if gid is None or loc is None:
            continue
        try:
            gid_int = int(gid)
        except (TypeError, ValueError):
            continue
        before = len(index)
        index.add(
            GeoEntity(
                geonames_id=gid_int,
                name=str(row.get("name") or row.get("source_name") or row.get("ascii_name") or gid_int),
                country=str(row.get("country") or row.get("country_code") or ""),
                feature_code=str(row.get("feature_code") or ""),
                lon=loc[0],
                lat=loc[1],
                source=path.name,
            )
        )
        if len(index) > before:
            added += 1
    return added


def _load_geonames_jsonl(path: Path, index: SpatialGeoNamesIndex) -> int:
    added = 0
    with path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            try:
                row = json.loads(line)
            except json.JSONDecodeError:
                continue
            gid = row.get("source_id") or row.get("id")
            loc = valid_lonlat(row.get("location"))
            if gid is None or loc is None:
                continue
            try:
                gid_int = int(gid)
            except (TypeError, ValueError):
                continue
            before = len(index)
            index.add(
                GeoEntity(
                    geonames_id=gid_int,
                    name=str(row.get("source_name") or row.get("ascii_name") or gid_int),
                    country=str(row.get("country") or ""),
                    feature_code=str(row.get("feature_code") or ""),
                    lon=loc[0],
                    lat=loc[1],
                    source=path.name,
                )
            )
            if len(index) > before:
                added += 1
    return added


def _load_geonames_tsv_stream(
    stream: Iterable[str],
    source_name: str,
    index: SpatialGeoNamesIndex,
    allowed_classes: frozenset[str] = GEONAMES_FEATURE_CLASSES,
) -> int:
    added = 0
    for line in stream:
        fields = line.rstrip("\r\n").split("\t")
        if len(fields) != 19:
            continue
        cls, code = fields[6], fields[7]
        if allowed_classes and cls not in allowed_classes:
            continue
        try:
            gid_int = int(fields[0])
            lat = float(fields[4])
            lon = float(fields[5])
        except ValueError:
            continue
        if not (math.isfinite(lat) and math.isfinite(lon) and -90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0):
            continue
        before = len(index)
        index.add(
            GeoEntity(
                geonames_id=gid_int,
                name=fields[1] or fields[2] or str(gid_int),
                country=fields[8],
                feature_code=f"{cls}.{code}",
                lon=lon,
                lat=lat,
                source=source_name,
            )
        )
        if len(index) > before:
            added += 1
    return added


def load_geonames_index(
    samples_dir: Path,
    discovery_dir: Path,
    geonames_dir: Path | None,
) -> tuple[SpatialGeoNamesIndex, dict[str, int]]:
    """Load built-in GeoNames samples plus any bulk dumps in ``geonames_dir``."""
    index = SpatialGeoNamesIndex(cell_deg=0.25)
    sources: dict[str, int] = {}

    for sample_file in (
        samples_dir / "geonames_natural.v1.json",
        discovery_dir / "geonames-reference-sample.v1.json",
    ):
        count = _load_geonames_json_file(sample_file, index)
        if count:
            sources[str(sample_file.relative_to(ROOT))] = count

    if geonames_dir is not None and geonames_dir.exists():
        for jsonl_file in sorted(geonames_dir.glob("*.jsonl")):
            count = _load_geonames_jsonl(jsonl_file, index)
            if count:
                sources[jsonl_file.name] = count

        for txt_file in sorted(geonames_dir.glob("*.txt")):
            with txt_file.open("r", encoding="utf-8", errors="replace") as fh:
                count = _load_geonames_tsv_stream(fh, txt_file.name, index)
            if count:
                sources[txt_file.name] = count

        for zip_file in sorted(geonames_dir.glob("*.zip")):
            try:
                with zipfile.ZipFile(zip_file, "r") as zf:
                    txt_members = [m for m in zf.namelist() if m.endswith(".txt") and "readme" not in m.lower()]
                    for member in txt_members:
                        with zf.open(member) as bin_fh, io.TextIOWrapper(
                            bin_fh, encoding="utf-8", errors="replace"
                        ) as txt_fh:
                            count = _load_geonames_tsv_stream(txt_fh, f"{zip_file.name}:{member}", index)
                        if count:
                            sources[f"{zip_file.name}:{member}"] = count
            except zipfile.BadZipFile as exc:
                print(f"[warn] skipping invalid zip {zip_file.name}: {exc}", file=sys.stderr)

    return index, sources


def is_target_anchor(anchor: str | None, explicit_anchors: set[str], include_all: bool) -> bool:
    if not anchor:
        return False
    if include_all:
        return True
    if anchor in explicit_anchors:
        return True
    if anchor.startswith("article:region_"):
        return True
    return False


def quantile(sorted_values: list[float], q: float) -> float:
    if not sorted_values:
        return 0.0
    idx = min(len(sorted_values) - 1, max(0, int(round(q * (len(sorted_values) - 1)))))
    return sorted_values[idx]


def run_dry_run(
    samples_dir: Path,
    discovery_dir: Path,
    geonames_dir: Path | None,
    explicit_anchors: set[str],
    include_all_anchors: bool,
    min_offset_km: float,
    max_geonames_km: float,
    h3_resolution: int,
    strategy: str,
    sample_limit: int,
) -> dict[str, Any]:
    records, anchor_coords, file_count = scan_migration_samples(samples_dir)
    geonames_index, geonames_sources = load_geonames_index(samples_dir, discovery_dir, geonames_dir)

    global_stats = Counter()
    per_anchor: dict[str, dict[str, Any]] = {}
    proposals: list[dict[str, Any]] = []
    target_new_anchor_counts: Counter[str] = Counter()
    target_offsets_km: list[float] = []
    geonames_match_distances_km: list[float] = []

    for rec in records:
        anchor = rec["anchor"]
        loc = rec["location"]
        global_stats["total_records"] += 1

        if not anchor:
            global_stats["missing_anchor"] += 1
            continue
        if loc is None:
            global_stats["missing_location"] += 1
            continue

        ref_coord = anchor_coords.get(anchor)
        if ref_coord is None:
            offset_km = None
            is_independent = True
        else:
            offset_km = haversine_km(loc[0], loc[1], ref_coord[0], ref_coord[1])
            is_independent = offset_km > min_offset_km

        if is_independent:
            global_stats["independent_all_anchors"] += 1
        else:
            global_stats["colocated_all_anchors"] += 1

        if not is_target_anchor(anchor, explicit_anchors, include_all_anchors):
            continue

        global_stats["target_scope_total"] += 1
        bucket = per_anchor.setdefault(
            anchor,
            {
                "anchor": anchor,
                "anchor_coord": list(ref_coord) if ref_coord else None,
                "total": 0,
                "colocated_kept": 0,
                "independent_candidates": 0,
                "reanchored_geonames": 0,
                "reanchored_h3": 0,
                "distinct_new_targets": set(),
                "offsets_km": [],
            },
        )
        bucket["total"] += 1

        if not is_independent:
            bucket["colocated_kept"] += 1
            global_stats["target_colocated_kept"] += 1
            continue

        bucket["independent_candidates"] += 1
        global_stats["target_independent_candidates"] += 1
        if offset_km is not None:
            bucket["offsets_km"].append(offset_km)
            target_offsets_km.append(offset_km)

        geo_match = geonames_index.nearest(loc[0], loc[1], max_geonames_km)
        h3_token, is_real_h3 = h3_cell_for_point(loc[0], loc[1], h3_resolution)

        if strategy == "h3-only":
            chosen_anchor = h3_token
            chosen_kind = "h3" if is_real_h3 else "h3_pending"
            chosen_meta: dict[str, Any] = {"h3_resolution": h3_resolution, "h3_verified": is_real_h3}
            bucket["reanchored_h3"] += 1
            global_stats["reanchored_h3"] += 1
        elif geo_match is not None:
            ent, dist_km = geo_match
            chosen_anchor = f"geonames:{ent.geonames_id}"
            chosen_kind = "geonames"
            chosen_meta = {
                "geonames_id": ent.geonames_id,
                "geonames_name": ent.name,
                "geonames_country": ent.country,
                "geonames_feature": ent.feature_code,
                "distance_km": round(dist_km, 3),
                "h3_companion": h3_token,
            }
            bucket["reanchored_geonames"] += 1
            global_stats["reanchored_geonames"] += 1
            geonames_match_distances_km.append(dist_km)
        else:
            chosen_anchor = h3_token
            chosen_kind = "h3" if is_real_h3 else "h3_pending"
            chosen_meta = {"h3_resolution": h3_resolution, "h3_verified": is_real_h3}
            bucket["reanchored_h3"] += 1
            global_stats["reanchored_h3"] += 1

        bucket["distinct_new_targets"].add(chosen_anchor)
        target_new_anchor_counts[chosen_anchor] += 1

        proposals.append(
            {
                "file": rec["file"],
                "article_id": rec["article_id"],
                "title": rec["title"],
                "location": list(loc),
                "old_anchor": anchor,
                "offset_from_old_anchor_km": round(offset_km, 3) if offset_km is not None else None,
                "proposed_anchor": chosen_anchor,
                "proposed_kind": chosen_kind,
                "meta": chosen_meta,
            }
        )

    # Finalize per-anchor summary cleanly for JSON serialization.
    anchor_summaries: list[dict[str, Any]] = []
    for anchor_name, info in sorted(per_anchor.items(), key=lambda kv: (-kv[1]["independent_candidates"], kv[0])):
        offs = sorted(info["offsets_km"])
        anchor_summaries.append(
            {
                "anchor": anchor_name,
                "anchor_coord": info["anchor_coord"],
                "total": info["total"],
                "colocated_kept": info["colocated_kept"],
                "independent_candidates": info["independent_candidates"],
                "reanchored_geonames": info["reanchored_geonames"],
                "reanchored_h3": info["reanchored_h3"],
                "distinct_new_targets": len(info["distinct_new_targets"]),
                "offset_km_median": round(quantile(offs, 0.5), 2) if offs else 0.0,
                "offset_km_p90": round(quantile(offs, 0.9), 2) if offs else 0.0,
                "offset_km_max": round(offs[-1], 2) if offs else 0.0,
            }
        )

    sorted_offsets = sorted(target_offsets_km)
    sorted_geo_dists = sorted(geonames_match_distances_km)

    plan_fingerprint = hashlib.sha256(
        json.dumps(
            [(p["file"], p["article_id"], p["old_anchor"], p["proposed_anchor"]) for p in proposals],
            ensure_ascii=False,
            separators=(",", ":"),
        ).encode("utf-8")
    ).hexdigest()

    return {
        "version": PLAN_VERSION,
        "mode": "dry_run_read_only",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "h3_available": _h3 is not None,
        "h3_resolution": h3_resolution,
        "strategy": strategy,
        "parameters": {
            "samples_dir": str(samples_dir),
            "geonames_dir": str(geonames_dir) if geonames_dir else None,
            "include_all_anchors": include_all_anchors,
            "explicit_anchors": sorted(explicit_anchors),
            "min_offset_km": min_offset_km,
            "max_geonames_km": max_geonames_km,
        },
        "inventory": {
            "json_files_scanned": file_count,
            "total_records": global_stats["total_records"],
            "missing_anchor": global_stats["missing_anchor"],
            "missing_location": global_stats["missing_location"],
            "independent_all_anchors": global_stats["independent_all_anchors"],
            "colocated_all_anchors": global_stats["colocated_all_anchors"],
            "geonames_entities_loaded": len(geonames_index),
            "geonames_sources": geonames_sources,
        },
        "target_summary": {
            "target_scope_total": global_stats["target_scope_total"],
            "colocated_kept": global_stats["target_colocated_kept"],
            "independent_candidates": global_stats["target_independent_candidates"],
            "reanchored_geonames": global_stats["reanchored_geonames"],
            "reanchored_h3": global_stats["reanchored_h3"],
            "distinct_proposed_targets": len(target_new_anchor_counts),
            "top_proposed_targets": [
                {"anchor": k, "count": v} for k, v in target_new_anchor_counts.most_common(12)
            ],
            "offset_km_quantiles": {
                "p50": round(quantile(sorted_offsets, 0.5), 2),
                "p90": round(quantile(sorted_offsets, 0.9), 2),
                "max": round(sorted_offsets[-1], 2) if sorted_offsets else 0.0,
            },
            "geonames_match_km_quantiles": {
                "p50": round(quantile(sorted_geo_dists, 0.5), 2),
                "p90": round(quantile(sorted_geo_dists, 0.9), 2),
                "max": round(sorted_geo_dists[-1], 2) if sorted_geo_dists else 0.0,
            },
        },
        "per_anchor": anchor_summaries,
        "plan_sha256": plan_fingerprint,
        "sample_proposals": proposals[:sample_limit],
        "proposals": proposals,
    }


def print_human_summary(report: dict[str, Any]) -> None:
    inv = report["inventory"]
    tgt = report["target_summary"]

    print("=" * 78)
    print(f"SATAC Re-Anchoring Dry-Run Audit ({report['version']})")
    print("Mode: READ-ONLY DRY RUN (zero source files modified)")
    print("=" * 78)
    print(f"Files scanned             : {inv['json_files_scanned']}")
    print(f"Total article records     : {inv['total_records']:,}")
    print(f"Independent (ALL anchors) : {inv['independent_all_anchors']:,}")
    print(f"Colocated   (ALL anchors) : {inv['colocated_all_anchors']:,}")
    print(f"GeoNames entities loaded  : {inv['geonames_entities_loaded']:,} ({inv['geonames_sources']})")
    print(
        f"H3 runtime status         : "
        f"{'AVAILABLE (canonical h3)' if report['h3_available'] else 'NOT INSTALLED (using h3-pending fallback; install h3==4.3.1)'} "
        f"@ res={report['h3_resolution']}"
    )
    print("-" * 78)
    print(f"Target scope total        : {tgt['target_scope_total']:,}")
    print(f"  Colocated (kept)        : {tgt['colocated_kept']:,}")
    print(f"  Independent (re-anchor) : {tgt['independent_candidates']:,}")
    print(f"    -> GeoNames matches   : {tgt['reanchored_geonames']:,} (<= {report['parameters']['max_geonames_km']} km)")
    print(f"    -> H3 cell assignments: {tgt['reanchored_h3']:,}")
    print(f"  Distinct new targets    : {tgt['distinct_proposed_targets']:,}")
    q = tgt["offset_km_quantiles"]
    print(f"  Offset from old anchor  : p50={q['p50']} km | p90={q['p90']} km | max={q['max']} km")
    print(f"  Plan SHA-256            : {report['plan_sha256'][:16]}...")
    print("-" * 78)
    print(f"{'Anchor':<34} {'Total':>6} {'Kept':>6} {'Indep':>6} {'GeoN':>5} {'H3':>6} {'Targets':>7} {'p50 km':>7}")
    for row in report["per_anchor"][:25]:
        print(
            f"{row['anchor']:<34} {row['total']:>6} {row['colocated_kept']:>6} "
            f"{row['independent_candidates']:>6} {row['reanchored_geonames']:>5} "
            f"{row['reanchored_h3']:>6} {row['distinct_new_targets']:>7} {row['offset_km_median']:>7.1f}"
        )
    if len(report["per_anchor"]) > 25:
        print(f"... ({len(report['per_anchor']) - 25} more anchors omitted; pass --out-json for full breakdown)")

    print("-" * 78)
    print("Sample proposed re-anchorings:")
    for item in report["sample_proposals"][:8]:
        print(
            f"  [{item['file']}] {item['article_id']} | {item['old_anchor']} "
            f"({item['offset_from_old_anchor_km']} km) -> {item['proposed_anchor']}"
        )


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Read-only dry-run audit & re-anchoring planner for cluttered SATAC articles."
    )
    parser.add_argument(
        "--samples-dir",
        type=Path,
        default=DEFAULT_SAMPLES_DIR,
        help="Directory containing SATAC migration_samples JSON files.",
    )
    parser.add_argument(
        "--discovery-dir",
        type=Path,
        default=DEFAULT_DISCOVERY_DIR,
        help="Directory containing SATAC discovery GeoNames reference JSON files.",
    )
    parser.add_argument(
        "--geonames-dir",
        type=Path,
        default=None,
        help="Optional directory containing GeoNames country .zip, .txt, or .candidates.jsonl files.",
    )
    parser.add_argument(
        "--anchors",
        nargs="+",
        default=["article:gulf_pearling"],
        help="Explicit anchor IDs to target in addition to article:region_* (default: article:gulf_pearling).",
    )
    parser.add_argument(
        "--include-all-anchors",
        action="store_true",
        help="Audit and plan re-anchoring across ALL anchors in migration_samples, not just gulf_pearling + region_*.",
    )
    parser.add_argument(
        "--min-offset-km",
        type=float,
        default=0.1,
        help="Minimum Haversine distance (km) from anchor coord to classify an article as independent (default: 0.1).",
    )
    parser.add_argument(
        "--max-geonames-km",
        type=float,
        default=25.0,
        help="Maximum distance (km) to snap an independent article to a GeoNames entity (default: 25.0).",
    )
    parser.add_argument(
        "--h3-resolution",
        type=int,
        default=load_default_h3_resolution(),
        help="Target H3 resolution (0..15; default from ontology/h3_grid.v1.json).",
    )
    parser.add_argument(
        "--strategy",
        choices=("geonames-first", "h3-only"),
        default="geonames-first",
        help="Assignment strategy: geonames-first (snap to GeoNames within max-km else H3) or h3-only.",
    )
    parser.add_argument(
        "--sample-limit",
        type=int,
        default=20,
        help="Number of sample proposals to include in the summary section (default: 20).",
    )
    parser.add_argument(
        "--out-json",
        type=Path,
        default=None,
        help="Optional path to write the full dry-run JSON plan (summary + all proposals).",
    )
    parser.add_argument(
        "--summary-only-json",
        action="store_true",
        help="When --out-json is set, omit the full proposals array to keep the report compact.",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_arg_parser()
    args = parser.parse_args(argv)

    if not (0 <= args.h3_resolution <= 15):
        parser.error("--h3-resolution must be between 0 and 15.")

    report = run_dry_run(
        samples_dir=args.samples_dir,
        discovery_dir=args.discovery_dir,
        geonames_dir=args.geonames_dir,
        explicit_anchors=set(args.anchors),
        include_all_anchors=args.include_all_anchors,
        min_offset_km=args.min_offset_km,
        max_geonames_km=args.max_geonames_km,
        h3_resolution=args.h3_resolution,
        strategy=args.strategy,
        sample_limit=args.sample_limit,
    )

    print_human_summary(report)

    if args.out_json is not None:
        out_payload = dict(report)
        if args.summary_only_json:
            out_payload.pop("proposals", None)
        args.out_json.parent.mkdir(parents=True, exist_ok=True)
        args.out_json.write_text(
            json.dumps(out_payload, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        print(f"\nDry-run JSON report written to: {args.out_json}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
