"""D19-z: diagnostic audit of six recorded witness batches; no network or writes."""
from collections import Counter
import json
from pathlib import Path

from pipelines.article_catalog import iter_catalog
from pipelines.audit_editorial_contexts import read_context_rows, section_digest
from pipelines.h3_growth import digest

ROOT = Path(__file__).resolve().parents[1] / "data/discovery"
# Historical access classifications, not claims of current availability.
BATCHES = (
    ("D19-t", "physical-environment-witnesses", "physical_environments", ("fog", "flood")),
    ("D19-u", "watershed-coastal-ecology-witnesses", "watersheds_coasts_biodiversity", ()),
    ("D19-v", "landscape-prehistory-witnesses", "landscape_prehistory", ("rahat",)),
    ("D19-w", "ancient-civilization-witnesses", "ancient_civilizations", ()),
    ("D19-x", "ancient-polity-witnesses", "ancient_polities", ("minaic",)),
    ("D19-y", "natural-history-witnesses", "natural_history", ()),
)


def audit_batch(batch, raw, articles, registry, indexed_only):
    """Compare exact recorded fields; alternate URLs are not automatic identity matches."""
    rows = []
    for e in raw["entities"]:
        article, bibliography = articles[e["article"]]
        source = raw["sources"][e["source"]]
        sections = [x for x in article["sections"] if x["title"] == e["section"]]
        section_hash = section_digest(sections[0]) if len(sections) == 1 else None
        claim = {"subject": e["key"], "predicate": "NAME", "object": e["name"],
                 "source": source, "locator": e["locator"], "note": e["note"],
                 "context_article": e["article"], "section": e["section"],
                 "section_sha256": section_hash}
        expected = (e["key"], e["kind"], digest(claim), e["section"], section_hash)
        matches = registry.get((e["article"], expected), 0) if section_hash else 0
        rows.append({
            "batch": batch, "article": e["article"], "entity_key": e["key"],
            "kind": e["kind"], "predicate": "NAME",
            "source_url": source["url"], "source_doi": source.get("doi"),
            "bibliography_urls": sorted(bibliography),
            "literal_bibliography_url_match": source["url"] in bibliography,
            "historical_access": "indexed_only" if e["source"] in indexed_only else
                                 "html_or_alternate_html",
            "recorded_access_note": source["access"],
            "locator_present": bool(e["locator"].strip()),
            "note_present": bool(e["note"].strip()),
            "section_unambiguous": section_hash is not None,
            "exact_registry_match_count": matches,
            "geometry_in_record": "geometry" in e or "geometry" in claim,
            "temporal_extent_in_record": "temporal" in e or "temporal" in claim,
        })
    return rows


def report():
    target_collections = {b[2] + ".v1.json" for b in BATCHES}
    catalog = {name: {a["id"]: (a, {raw["sources"][k][1] for k in a["sources"]})
                      for a in rows}
               for name, raw, rows in iter_catalog() if name in target_collections}
    registry = Counter((slug, tuple(row)) for slug, rows in read_context_rows()
                       for row in rows)
    records = []
    batches = {}
    for phase, filename, collection, indexed in BATCHES:
        raw = json.loads((ROOT / (filename + ".v1.json")).read_bytes())
        articles = catalog[collection + ".v1.json"]
        rows = audit_batch(phase, raw, articles, registry, indexed)
        records.extend(rows)
        batches[phase] = {"collection_articles": len(articles),
                          "recorded_articles": len({x["article"] for x in rows}),
                          "records": len(rows)}
    return {
        "scope": "D19-t through D19-y recorded witness and literal registry audit",
        "batches": batches,
        "record_count": len(records),
        "distinct_entity_keys": len({x["entity_key"] for x in records}),
        "distinct_article_ids": len({x["article"] for x in records}),
        "distinct_source_urls": len({x["source_url"] for x in records}),
        "kind_counts": dict(Counter(x["kind"] for x in records)),
        "predicate_counts": dict(Counter(x["predicate"] for x in records)),
        "exact_registry_matches": sum(x["exact_registry_match_count"] == 1 for x in records),
        "literal_bibliography_url_matches": sum(x["literal_bibliography_url_match"] for x in records),
        "recorded_access_counts": dict(Counter(x["historical_access"] for x in records)),
        "records_with_geometry": sum(x["geometry_in_record"] for x in records),
        "records_with_temporal_extent": sum(x["temporal_extent_in_record"] for x in records),
        "records": records,
        "semantic_identity_verified": False,
        "source_validity_verified": False,
        "release_membership_verified": False,
        "spatial_coverage_measured": False,
        "reader_value_measured": False,
        "publication_decision": None,
    }


if __name__ == "__main__":
    print(json.dumps(report(), ensure_ascii=False, indent=2, sort_keys=True))
