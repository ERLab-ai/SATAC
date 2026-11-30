"""Sparse, offline knowledge definition and reference-anchor index.

No automatic claim creation, publication, or inference of local presence.
"""
import argparse
from collections import Counter, defaultdict
import json
import math
from pathlib import Path
import re

from pipelines.article_catalog import ROOT, LEGACY_NAME, iter_catalog
from pipelines.audit_spatial_foundation import inventory

REGISTRY = Path(__file__).resolve().parents[1] / "ontology/knowledge_definitions.v1.json"
SPATIAL_SCOPES = {"cell", "neighbor", "regional", "external"}
TEMPORAL_SCOPES = {"all", "deep", "historical"}
COVERAGE_STATES = {"available", "partial", "not_explored", "no_evidence_found",
                   "not_applicable", "access_limited"}
SPATIAL_ROLES = {"direct", "intersects", "regional_context", "reference_anchor",
                 "related", "unknown"}


def load_registry(path=REGISTRY):
    d = json.loads(Path(path).read_bytes())
    rows = d["definitions"]
    by_id = {r["id"]: r for r in rows}
    if len(rows) != len(by_id) or not d["version"]:
        raise ValueError("duplicate definition or missing registry version")
    for ident, r in by_id.items():
        if not re.fullmatch(r"[a-z][a-z0-9_]*", ident) or type(r["version"]) is not int or r["version"] < 1:
            raise ValueError("invalid definition identity")
        if (r["temporal_scope"] not in TEMPORAL_SCOPES
            or set(r["spatial_scopes"]) != SPATIAL_SCOPES
            or r["applicability"] != "potential_not_asserted"
            or not r["lens"] or not r["source_hints"] or not r["relation_types"]):
            raise ValueError("invalid definition scope")
        if len(r["parents"]) != len(set(r["parents"])) or not set(r["parents"]) <= by_id.keys():
            raise ValueError("invalid definition parent")
        for lang in ("ar", "en"):
            if not r["labels"][lang].strip() or not r["aliases"][lang] or any(
                    not isinstance(x, str) or not x.strip() for x in r["aliases"][lang]):
                raise ValueError("missing bilingual search terms")
    def visit(ident, stack):
        if ident in stack:
            raise ValueError("cyclic definitions")
        for p in by_id[ident]["parents"]:
            visit(p, stack | {ident})
    for ident in by_id:
        visit(ident, set())
    roots = {k for k, r in by_id.items() if not r["parents"]}
    for category, ids in d["category_roots"].items():
        if not category.strip() or not ids or len(set(ids)) != len(ids) or not set(ids) <= roots:
            raise ValueError("invalid category mapping")
    return d


def review_state(status, *, reason=None, search_ref=None):
    """Validate coverage bookkeeping, independently of publication and topic."""
    if status not in COVERAGE_STATES:
        raise ValueError("invalid coverage state")
    if status in {"no_evidence_found", "available", "partial"} and not search_ref:
        raise ValueError("record evidence/search scope before assigning coverage")
    if status in {"not_applicable", "access_limited", "no_evidence_found"} and not reason:
        raise ValueError("coverage reason required")
    return {"status": status, "reason": reason, "search_ref": search_ref}


def query_plan(registry, cell, definition_id, spatial_scope, temporal_scope, place_terms=()):
    """Create a plan, not an executed search. Place terms are explicit inputs."""
    defs = {r["id"]: r for r in registry["definitions"]}
    r = defs[definition_id]
    if spatial_scope not in r["spatial_scopes"]:
        raise ValueError("invalid spatial scope")
    if temporal_scope not in TEMPORAL_SCOPES or (
            r["temporal_scope"] != "all" and temporal_scope not in ("all", r["temporal_scope"])):
        raise ValueError("incompatible temporal scope")
    if spatial_scope == "neighbor":
        target_ids = cell["neighbor_ids"]
    elif spatial_scope == "cell":
        target_ids = [cell["cell_id"]]
    else:
        target_ids = []  # a region/external target requires independent grounding
    terms = list(dict.fromkeys(t.strip() for t in place_terms if isinstance(t, str) and t.strip()))
    return {"registry_version": registry["version"], "definition_id": definition_id,
            "definition_version": r["version"], "grid_version": cell["grid_version"],
            "cell_id": cell["cell_id"], "spatial_scope": spatial_scope,
            "temporal_scope": temporal_scope, "target_cell_ids": target_ids,
            "center": cell["center"], "search_geometry": cell["geometry"] if spatial_scope == "cell" else None,
            "terms": {lang: list(dict.fromkeys([r["labels"][lang], *r["aliases"][lang]]))
                      for lang in ("ar", "en")},
            "place_terms": terms, "source_hints": r["source_hints"],
            "state": "planned", "executed": False,
            "note": "Search targets/terms only. No local or temporal fact is asserted."}


def cells_containing_anchor(cells, point):
    """Closed convex hex test; shared edges may return multiple candidates."""
    if point is None:
        return []
    if (not isinstance(point, list) or len(point) != 2
        or not all(isinstance(v, (float, int)) and math.isfinite(v) for v in point)
        or not -180 <= point[0] <= 180 or not -90 <= point[1] <= 90):
        raise ValueError("invalid article anchor")
    x, y = point
    matches = []
    eps = 1e-10
    for cell in cells:
        cx, cy = cell["center"]
        if abs(x-cx) > .2592 + eps or abs(y-cy) > .2592 + eps:
            continue
        points = cell["geometry"]["coordinates"][0]
        crosses = [(b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0])
                   for a,b in zip(points, points[1:])]
        if all(v >= -eps for v in crosses):
            matches.append(cell["cell_id"])
    return sorted(matches)


def build_index(root=ROOT, registry_path=REGISTRY):
    registry = load_registry(registry_path)
    grid = inventory(root, include_cells=True)
    cells = grid["cell_inventory"]
    result = []
    by_cell = defaultdict(list)
    categories = Counter()
    for name, d, articles in iter_catalog(root):
        anchors = {} if name == LEGACY_NAME else {x["article"]["id"]: x.get("anchor") for x in d["articles"]}
        for a in articles:
            categories[a["category"]] += 1
            definition_ids = registry["category_roots"].get(a["category"])
            if not definition_ids:
                raise ValueError("unmapped article category: " + a["category"])
            point = a.get("location")
            ids = cells_containing_anchor(cells, point)
            rec = {"article_id": a["id"], "collection": name, "category": a["category"],
                   "definition_ids": sorted(definition_ids), "thematic_eras": a["eras"],
                   "anchor": point, "inherited_anchor_ref": anchors.get(a["id"]),
                   "source_keys": a["sources"], "candidate_cell_ids": ids,
                   "spatial_role": "reference_anchor" if point is not None else "unknown",
                   "assignment_status": "inside_reference_grid" if ids else (
                       "outside_or_uncovered" if point is not None else "unknown"),
                   "local_presence_asserted": False, "temporal_extent_asserted": False}
            result.append(rec)
            for k in ids:
                by_cell[k].append(a["id"])
    if set(registry["category_roots"]) != set(categories):
        raise ValueError("stale category mapping")
    records = sorted(result, key=lambda a:a["article_id"])
    return {"registry": registry, "grid": grid, "articles": records,
            "article_ids_by_cell": {k:sorted(v) for k,v in sorted(by_cell.items())}}


def cell_view(index, cell_id):
    cell = next((x for x in index["grid"]["cell_inventory"] if x["cell_id"] == cell_id), None)
    if cell is None:
        raise ValueError("unknown cell")
    ids = set(index["article_ids_by_cell"].get(cell_id, []))
    # These inherited observations are separate from the article anchors.
    return {"cell_id": cell_id, "grid_version": cell["grid_version"],
            "neighbor_ids": cell["neighbor_ids"],
            "inherited_reference_context": {
                "province_ids": cell["inherited_province_ids"],
                "watercourse_length_km": cell["source_watercourse_km"],
                "source_area_km2": cell["source_area_km2"],
                "role": "regional_context", "meaning": "legacy reference observations; not historical extent"},
            "reference_articles": [a for a in index["articles"] if a["article_id"] in ids],
            "direct_articles": [], "intersecting_articles": [],
            "coverage": review_state("not_explored"),
            "note": "No new review, local presence, time interval or publication decision inferred."}


def report(index):
    registry, grid, articles = index["registry"], index["grid"], index["articles"]
    return {"scope": "offline candidate index, no source verification or new search performed",
            "registry_version": registry["version"], "grid_version": grid["grid_version"],
            "definitions": len(registry["definitions"]),
            "domains": sum(not x["parents"] for x in registry["definitions"]),
            "categories_mapped": len(registry["category_roots"]),
            "articles": len(articles),
            "article_assignment_status": dict(Counter(a["assignment_status"] for a in articles)),
            "reference_anchor_cell_links": sum(len(a["candidate_cell_ids"]) for a in articles),
            "cells_with_reference_anchors": len(index["article_ids_by_cell"]),
            "cells_without_reference_anchors": grid["cells"] - len(index["article_ids_by_cell"]),
            "articles_with_multiple_candidate_cells": sum(len(a["candidate_cell_ids"]) > 1 for a in articles),
            "definition_article_memberships": dict(Counter(d for a in articles for d in a["definition_ids"])),
            "direct_article_links": 0, "completed_cell_reviews": 0, "executed_searches": 0}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output", type=Path)
    p.add_argument("--cell")
    p.add_argument("--include-index", action="store_true")
    args = p.parse_args()
    index = build_index()
    data = report(index)
    if args.cell:
        data["cell"] = cell_view(index, args.cell)
    if args.include_index:
        data["article_index"] = index["articles"]
        data["article_ids_by_cell"] = index["article_ids_by_cell"]
    raw = json.dumps(data, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(raw, encoding="utf-8")
    else:
        print(raw, end="")


if __name__ == "__main__":
    main()
