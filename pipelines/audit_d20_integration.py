"""D20-z offline diagnostic: recorded claims, exact editorial registry and query presets.

No database, network, publication decision or scientific identity resolution.
The live round trips are separately exercised in the combined rehearsal.
"""
import json
import re
from collections import Counter
from pathlib import Path

from pipelines.audit_editorial_contexts import read_context_rows, report as editorial_report
from pipelines.audit_d19_witnesses import report as d19_report
from pipelines.h3_growth import digest
from pipelines.arab_formation_age import report as arab_report
from pipelines.umluj_earthquake_witness import report as quake_report
from pipelines.stratigraphic_age import report as tuwaiq_report
from pipelines.ordovician_rock_units import report as ordovician_report

WINDOWS = Path(__file__).resolve().parents[1] / "apps/web/src/GeologicalTime.tsx"


def audit_claims(batches, registry):
    rows = []
    for batch, report in batches:
        kinds = {e["key"]: e["kind"] for e in report["entities"]}
        for c in report["claims"]:
            name = c["predicate"] == "NAME"
            expected = (c["subject"], kinds[c["subject"]], digest(c),
                        c.get("section"), c.get("section_sha256"))
            count = registry.get((c.get("context_article"), expected), 0) if name else None
            rows.append({"batch": batch, "subject": c["subject"], "kind": kinds[c["subject"]],
                         "predicate": c["predicate"], "claim_digest": digest(c),
                         "article": c.get("context_article"), "section": c.get("section"),
                         "exact_registry_match_count": count,
                         "temporal": c.get("temporal"), "geometry": c.get("geometry"),
                         "source_url": c["source"]["url"], "recorded_access": c["source"]["access"],
                         "scientific_note_present": bool(c["note"].strip()),
                         "separate_context_source": (c.get("context_source") or c.get("calibration_source") or {}).get("url")})
    return rows


def audit_windows(source, claims):
    # Read the literal presets in the shared UI rather than repeat their values.
    block, = re.findall(r"export const geologicalWindows=\[(.*?)\] as const;", source, re.S)
    rows = re.findall(r"\{id:'([^']+)',label:'[^']+',older:(\d+),younger:(\d+)\}", block)
    counts = Counter(i for i, _, _ in rows)
    recorded = Counter((c["temporal"]["start_low"], c["temporal"]["end_high"])
                       for c in claims if c["predicate"] == "DEPOSITION_AGE")
    result = []
    for ident, older, younger in rows:
        lo, hi = -int(older)*1000000, -int(younger)*1000000
        result.append({"preset": ident, "from": lo, "to": hi, "id_occurrences": counts[ident],
                       "exact_recorded_envelopes": recorded[(lo, hi)]})
    return {"presets": result, "unmatched_recorded_envelopes": sorted(set(recorded) -
            {(x["from"], x["to"]) for x in result}), "distinct_recorded_envelopes": len(recorded)}


def report():
    batches = [("D20-b", arab_report()), ("D20-d", quake_report())]
    registry = Counter((slug, tuple(row)) for slug, rows in read_context_rows() for row in rows)
    rows = audit_claims(batches, registry)
    d19 = d19_report()
    inventory = editorial_report()
    windows = audit_windows(WINDOWS.read_text(encoding="utf-8"),
                           tuwaiq_report()["claims"] + ordovician_report()["claims"] + batches[0][1]["claims"])
    return {"scope": "D20 recorded structural audit; not scientific review or release verification",
            "records": rows, "record_count": len(rows),
            "distinct_subjects": len({r["subject"] for r in rows}),
            "predicate_counts": dict(Counter(r["predicate"] for r in rows)),
            "exact_registry_matches": sum(r["exact_registry_match_count"] == 1 for r in rows),
            "records_with_temporal_extent": sum(r["temporal"] is not None for r in rows),
            "records_with_geometry": sum(r["geometry"] is not None for r in rows),
            "d19_recorded_matches": d19["exact_registry_matches"],
            "catalog_articles": inventory["catalog_articles"],
            "catalog_articles_with_context": inventory["catalog_articles_with_context"],
            "catalog_articles_without_registered_context": inventory["catalog_articles_without_registered_context"],
            "registered_associations": inventory["associations"],
            "catalog_section_comparisons": inventory["catalog_section_comparisons"],
            "geological_windows": windows,
            "source_validity_verified": False, "release_membership_verified": False,
            "semantic_identity_verified": False, "spatial_coverage_measured": False,
            "reader_value_measured": False, "publication_decision": None}


if __name__ == "__main__":
    print(json.dumps(report(), ensure_ascii=False, indent=2, sort_keys=True))
