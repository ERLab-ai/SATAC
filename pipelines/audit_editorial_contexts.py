"""D19-s: offline editorial context inventory, not a geographic coverage claim.

Reads the literal API registry without importing the API or connecting to a DB.
Catalog comparisons are against input snapshots, not a release: an absent
section or a different digest may be expected after editorial enrichment.
This report is diagnostic only, with no publication or identity decisions.
"""
import argparse
import ast
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path

from pipelines.article_catalog import LEGACY_NAME, iter_catalog

API_PATH = Path(__file__).resolve().parents[1] / "apps/api/main.py"


def read_context_rows(path=API_PATH):
    tree = ast.parse(Path(path).read_text(encoding="utf-8"))
    assignments = [
        node.value for node in tree.body if isinstance(node, ast.Assign)
        and any(isinstance(target, ast.Name) and target.id == "_ARTICLE_ENTITY_CONTEXTS"
                for target in node.targets)
    ]
    if len(assignments) != 1 or not isinstance(assignments[0], ast.Dict):
        raise ValueError("expected a single literal article context registry")
    # Preserve duplicate dictionary keys in the source instead of silently
    # dropping them during literal_eval(dict).
    result = []
    for key, value in zip(assignments[0].keys, assignments[0].values):
        slug = ast.literal_eval(key)
        rows = ast.literal_eval(value)
        result.append((slug, rows))
    return result


def section_digest(section):
    return hashlib.sha256(json.dumps(
        {"title": section["title"], "text": section["text"]},
        ensure_ascii=False, sort_keys=True, separators=(",", ":")
    ).encode("utf-8")).hexdigest()


def anchor_origin(collection, anchor):
    if collection == LEGACY_NAME:
        return "legacy_unclassified"
    if not isinstance(anchor, str) or not anchor.strip():
        return "unrecorded"
    if anchor.startswith("article:"):
        return "inherited_article"
    if anchor.startswith("directory-"):
        return "directory"
    return "other_recorded"


def build_report(catalog, registry):
    """Inventory the editorial registry; never infer local presence."""
    articles, collections = {}, {}
    for name, raw, rows in catalog:
        origins = ({row["article"]["id"]: row.get("anchor")
                    for row in raw["articles"]} if name != LEGACY_NAME else {})
        collections[name] = {"articles": len(rows), "with_context": 0,
                             "associations": 0}
        for article in rows:
            ident = article["id"]
            if ident in articles:
                raise ValueError("duplicate catalog article")
            articles[ident] = (name, article, origins.get(ident))
    slugs = Counter(slug for slug, _ in registry)
    entries = [(slug, *row) for slug, rows in registry for row in rows]
    represented = {row[0] for row in entries}
    known = represented & articles.keys()
    keys = Counter(row[1] for row in entries)
    kinds = Counter(row[2] for row in entries)
    key_kinds = defaultdict(set)
    anchor_counts = Counter()
    by_category = defaultdict(lambda: {"articles": 0, "with_context": 0,
                                       "associations": 0})
    for slug, (name, article, anchor) in articles.items():
        by_category[article["category"]]["articles"] += 1
        if slug in known:
            collections[name]["with_context"] += 1
            by_category[article["category"]]["with_context"] += 1
            anchor_counts[anchor_origin(name, anchor)] += 1
    comparisons = Counter()
    mismatches = []
    for slug, key, kind, claim_hash, title, expected_hash in entries:
        key_kinds[key].add(kind)
        if slug not in articles:
            status = "catalog_article_missing"
        else:
            name, article, _ = articles[slug]
            collections[name]["associations"] += 1
            by_category[article["category"]]["associations"] += 1
            sections = [s for s in article["sections"] if s["title"] == title]
            if not sections:
                status = "catalog_section_missing"
            elif len(sections) != 1:
                status = "catalog_section_title_ambiguous"
            elif section_digest(sections[0]) != expected_hash:
                status = "catalog_section_digest_differs"
            else:
                status = "catalog_section_matches"
        comparisons[status] += 1
        if status != "catalog_section_matches":
            mismatches.append({"article": slug, "entity_key": key,
                               "section": title, "status": status})
    return {
        "scope": "literal editorial context registry vs input article catalog",
        "catalog_articles": len(articles),
        "registered_context_articles": len(represented),
        "catalog_articles_with_context": len(known),
        "catalog_articles_without_registered_context": len(articles) - len(known),
        "associations": len(entries),
        "distinct_entity_keys": len(keys),
        "association_kinds": dict(kinds),
        "duplicate_registry_slugs": sorted(k for k, v in slugs.items() if v > 1),
        "duplicate_association_rows": len(entries) - len(set(entries)),
        "reused_entity_keys": {k: v for k, v in keys.items() if v > 1},
        "entity_kind_conflicts": sorted(k for k, v in key_kinds.items() if len(v) > 1),
        "unknown_article_contexts": sorted(represented - articles.keys()),
        "collections": collections,
        "categories": dict(by_category),
        "collections_without_registered_context": [
            name for name, row in collections.items() if not row["with_context"]
        ],
        "anchor_origins_of_context_articles": dict(anchor_counts),
        "catalog_section_comparisons": dict(comparisons),
        "catalog_section_differences": mismatches,
        "release_membership_verified": False,
        "semantic_identity_verified": False,
        "source_validity_verified": False,
        "local_presence_asserted": False,
        "spatial_coverage_measured": False,
        "publication_decision": None,
    }


def report():
    return build_report(iter_catalog(), read_context_rows())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    result = json.dumps(report(), ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(result, encoding="utf-8")
    else:
        print(result, end="")


if __name__ == "__main__":
    main()
