"""Dependency-free loader and structural validator for encyclopedia growth batches."""
from __future__ import annotations

import json
from pathlib import Path

from pipelines.article_catalog import ROOT

MANIFEST_PATH = ROOT / "encyclopedia_growth_manifest.v1.json"
VALID_TIERS = ("curated_thematic", "multilane_staging")


def load_growth_manifest(path: Path = MANIFEST_PATH) -> tuple[dict, list[tuple[str, int, str]]]:
    data = json.loads(Path(path).read_bytes())
    if data.get("format") != "satac-encyclopedia-growth-manifest-v1":
        raise ValueError("invalid encyclopedia growth manifest format")
    seen: set[str] = set()
    batches: list[tuple[str, int, str]] = []
    for entry in data.get("batches", []):
        name = entry.get("file")
        count = entry.get("articles")
        tier = entry.get("tier")
        if (
            not isinstance(name, str)
            or not name
            or name in seen
            or type(count) is not int
            or count <= 0
            or tier not in VALID_TIERS
        ):
            raise ValueError("invalid encyclopedia growth manifest entry")
        seen.add(name)
        batches.append((name, count, tier))
    if not batches:
        raise ValueError("empty encyclopedia growth manifest")
    return data, batches
