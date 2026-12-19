"""D23-c: review-only measurement candidates and direct H3 sample indexing.

A collection event is not a laboratory measurement date, and a point index
does not turn a sample measurement into a cell statistic. No writes or routes.
"""
import argparse
import csv
import io
import json
from collections import defaultdict
from pathlib import Path

from pipelines.al_wajh_carbon_rows import DATA, META, BASIS, report as audit_rows
from pipelines.h3_foundation import load_spec, point_cell, resolution, valid_cell
from pipelines.measurement_candidate import FORMAT, validate

REGISTRY = Path(__file__).resolve().parents[1] / "ontology/knowledge_definitions.v1.json"
QUANTITIES = {
    "tc_pct": ("total_carbon_content", "الكربون الكلي"),
    "toc_pct": ("total_organic_carbon_content", "الكربون العضوي الكلي"),
}


def candidate_report(res=8):
    """Build a bounded offline preview using the exact recorded source rows."""
    res = resolution(res)
    load_spec()
    data = DATA.read_bytes()
    meta = json.loads(META.read_bytes())
    basis = json.loads(BASIS.read_bytes())
    audited = audit_rows(data, meta, basis)
    registry = json.loads(REGISTRY.read_bytes())
    definitions = {d["id"]: d["version"] for d in registry["definitions"]}
    if definitions.get("geology") != 1:
        raise ValueError("unexpected thematic definition version")
    rows = csv.DictReader(io.StringIO(data.decode("utf-8")), delimiter="\t")
    samples = []
    cells = defaultdict(list)
    for row in rows:
        event = row["event"]
        index = int(event.rsplit("_", 1)[1])
        # Keep the exact prior key where present; never mint a canonical UUID.
        prior = audited["existing_event_keys"].get(event)
        subject = {
            "reference_key": f"pangaea_940746_al_wajh_{index}",
            "entity_id": None,
            "label": f"عينة الرواسب المرتبطة بحدث {event} في سجل PANGAEA.940746",
        }
        lon, lat = row["metadata_longitude"], row["metadata_latitude"]
        cell = point_cell([float(lon), float(lat)], res)
        records = []
        for column, (quantity, label) in QUANTITIES.items():
            method = (
                "يسجل المصدر جهاز Leco CS-744 في جامعة بريمن لقياس TOC؛ "
                "تجفيف الرواسب عند 40 درجة مئوية وطحنها يدويًا. "
                "تاريخ التحليل الفردي وعدم اليقين العددي غير متاحين."
                if column == "toc_pct" else
                "قيمة TC كما وردت في العمود المخصص لها؛ "
                "لم يتحقق منهج التحليل الخاص بها مستقلا عن وصف TOC."
            )
            record = {
                "version": FORMAT, "subject": dict(subject),
                "metric": {"definition_id": "geology", "definition_version": 1,
                           "quantity": quantity, "unit": "percent", "kind": "continuous"},
                "scope": {"key": "reported_individual_sediment_sample",
                          "description": "نتيجة عينة فردية في صف المصدر؛ ليست متوسط موقع أو خلية"},
                "stratum": {"key": "reported_sediment_depth_zero",
                            "description": "عمق الرواسب في العمود المبلغ عنه صفر متر، لا عمق مياه"},
                "time": {"kind": "unknown", "from": None, "to": None,
                         "original_text": "Laboratory measurement date not reported"},
                "method": {"key": "reported_toc_leco_cs744" if column == "toc_pct"
                           else "reported_tc_method_unresolved", "description": method},
                "value": row[column], "missing_reason": None, "uncertainty": None,
                "source": {"key": "pangaea_940746",
                           "locator": f"Data: {event}; {label}; "
                                      + ("column 7 TOC [%]" if column == "toc_pct" else "column 6 TC [%]"),
                           "basis": "primary_record"},
            }
            records.append(validate(record, definitions))
        samples.append({
            "event_label": event,
            "existing_event_key": prior,
            "event_binding": "recorded_key_match_only" if prior else "unbound_source_event",
            "sampling_context": {"reference_year": "2019",
                                 "original_text": basis["temporal"]["original_text"],
                                 "individual_date": None},
            "reported_event_point": {"longitude": lon, "latitude": lat,
                                     "elevation_m": row["metadata_elevation_m"],
                                     "uncertainty_m": None,
                                     "role": "sampling_event_point_only"},
            "cell_id": cell,
            "observations": records,
        })
        cells[cell].append(event)
    if (len(samples), sum(len(x["observations"]) for x in samples)) != (
            audited["rows"], audited["measurements"]):
        raise ValueError("candidate count mismatch")
    return {
        "format": "satac-al-wajh-spatial-measurement-candidate-v1",
        "article": audited["article"], "source": {
            "doi": meta["doi"], "citation": meta["citation"],
            "license": meta["license"], "normalized_tsv_sha256": audited["normalized_tsv_sha256"]},
        "resolution": res, "samples": samples,
        "cell_index": dict(sorted(cells.items())),
        "row_count": len(samples), "measurement_count": audited["measurements"],
        "range_reconciled": audited["range_reconciled"],
        "counts_reconciled": audited["counts_reconciled"],
        "outside_reported_range": audited["outside_reported_range"],
        "scope": "offline_review_only",
        "assignment": "direct_reported_event_point_at_selected_resolution",
        "cell_statistic_asserted": False, "coverage_assessed": False,
        "local_presence_asserted": False, "temporal_extent_asserted": False,
        "canonical_identity_resolved": False, "canonical_writes": 0,
        "publication_decision": None, "public_dispatch_allowed": False,
    }


def cell_preview(cell, res=8):
    """Return only candidates directly indexed in one exact cell, no inheritance."""
    res = resolution(res)
    valid_cell(cell)
    import h3
    if h3.get_resolution(cell) != res:
        raise ValueError("cell resolution mismatch")
    data = candidate_report(res)
    events = set(data["cell_index"].get(cell, []))
    samples = [s for s in data["samples"] if s["event_label"] in events]
    return {k: v for k, v in data.items() if k not in (
            "samples", "cell_index", "row_count", "measurement_count", "outside_reported_range")} | {
        "cell_id": cell, "samples": samples,
        "row_count": len(samples),
        "measurement_count": sum(len(s["observations"]) for s in samples),
        "outside_reported_range": [r for r in data["outside_reported_range"]
                                   if r["event"] in events],
        "empty_semantics": "no_rows_in_this_source_index_not_evidence_of_absence",
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--resolution", type=int, default=8)
    p.add_argument("--cell")
    args = p.parse_args()
    result = cell_preview(args.cell, args.resolution) if args.cell else candidate_report(args.resolution)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
