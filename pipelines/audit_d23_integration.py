"""D23-z: cross-layer offline audit of the pinned carbon dossier.

Not an independent source review, canonical identity resolution or release
approval. The database and browser rehearsals remain separate CI evidence.
"""
import csv
import hashlib
import io
import json
from collections import Counter, defaultdict
from decimal import Decimal

from pipelines.al_wajh_toc_candidate import report as summary_report
from pipelines.al_wajh_carbon_rows import DATA, report as row_report
from pipelines.al_wajh_carbon_reader_review import report as reader_report
from pipelines.h3_foundation import load_spec, point_cell
from pipelines.measurement_candidate import validate
from pipelines.al_wajh_spatial_measurement_candidate import REGISTRY, QUANTITIES


def require(condition, message):
    if not condition:
        raise ValueError(message)


def audit(raw, summary, rows, reader):
    """Compare independent projections with the same normalized source rows."""
    require(hashlib.sha256(raw).hexdigest() == rows["normalized_tsv_sha256"]
            == reader["source"]["normalized_tsv_sha256"], "source fingerprint drift")
    require(summary["dataset"]["doi"] == rows["doi"] == reader["source"]["doi"]
            and summary["article"] == rows["article"] == reader["article"]["id"]
            and summary["dataset"]["license"] == reader["source"]["license"],
            "source identity drift")
    require(summary["dataset"]["reported_toc_count"] == rows["reported_dataset_count"]
            and summary["dataset"]["reported_data_points"] == rows["measurements"]
            and summary["related_study"]["reported_toc_count"] == rows["reported_article_count"]
            and summary["dataset"]["reported_range_pct"] == rows["reported_abstract_toc_range_pct"],
            "reported metadata drift")
    require(all(x["publication_decision"] is None for x in (summary, rows, reader))
            and all(x["counts_reconciled"] is False for x in (summary, rows, reader))
            and rows["range_reconciled"] is False and reader["range_reconciled"] is False
            and summary["row_level_verified"] is False and summary["station_observations"] == []
            and reader["public_dispatch_allowed"] is False and reader["canonical_writes"] == 0
            and reader["cell_statistic_asserted"] is False, "unsupported promotion")
    source_rows = list(csv.DictReader(io.StringIO(raw.decode("utf-8")), delimiter="\t"))
    samples = reader["samples"]
    require([s["event_label"] for s in samples] == [r["event"] for r in source_rows]
            and len(samples) == rows["rows"] == 157, "sample inventory drift")
    definitions = {d["id"]: d["version"] for d in json.loads(REGISTRY.read_bytes())["definitions"]}
    quantities, subjects, locators = Counter(), set(), set()
    levels = {str(i): defaultdict(list) for i in range(16)}
    lo, hi = map(Decimal, rows["reported_abstract_toc_range_pct"])
    outside = []
    values = defaultdict(list)
    for source, sample in zip(source_rows, samples, strict=True):
        event = source["event"]
        prior = rows["existing_event_keys"].get(event)
        require(sample["existing_event_key"] == prior
                and sample["event_binding"] == ("recorded_key_match_only" if prior else "unbound_source_event"),
                "event binding drift")
        p = sample["reported_event_point"]
        require((p["longitude"], p["latitude"], p["elevation_m"], p["uncertainty_m"], p["role"])
                == (source["metadata_longitude"], source["metadata_latitude"],
                    source["metadata_elevation_m"], None, "sampling_event_point_only"),
                "point provenance drift")
        require(sample["sampling_context"]["reference_year"] == "2019"
                and sample["sampling_context"]["individual_date"] is None, "sampling date drift")
        obs = sample["observations"]
        require(len(obs) == len(QUANTITIES) == 2, "measurement inventory drift")
        key = "pangaea_940746_al_wajh_" + event.rsplit("_", 1)[1]
        require(key not in subjects, "sample identity collision")
        subjects.add(key)
        for (column, (quantity, _)), record in zip(QUANTITIES.items(), obs, strict=True):
            validate(record, definitions)
            require(record["subject"]["reference_key"] == key and record["subject"]["entity_id"] is None
                    and record["metric"] == {"definition_id":"geology","definition_version":1,
                                             "quantity":quantity,"unit":"percent","kind":"continuous"}
                    and record["scope"]["key"] == "reported_individual_sediment_sample"
                    and record["stratum"]["key"] == "reported_sediment_depth_zero"
                    and record["value"] == source[column] and record["uncertainty"] is None
                    and record["time"]["kind"] == "unknown"
                    and record["source"]["key"] == "pangaea_940746"
                    and record["source"]["basis"] == "primary_record", "measurement provenance drift")
            locator = record["source"]["locator"]
            require(locator.startswith("Data: "+event+";") and locator not in locators,
                    "source locator drift")
            locators.add(locator)
            quantities[quantity] += 1
            values[column].append(Decimal(record["value"]))
        if not lo <= Decimal(source["toc_pct"]) <= hi:
            outside.append({"event":event,"toc_pct":source["toc_pct"]})
        for level, cells in levels.items():
            cell = point_cell([float(p["longitude"]), float(p["latitude"])], int(level))
            cells[cell].append(event)
    require(sum(quantities.values()) == rows["measurements"] == 314, "measurement count drift")
    require(outside == rows["outside_reported_range"] == reader["outside_reported_range"],
            "range discrepancy drift")
    require([str(min(values["toc_pct"])),str(max(values["toc_pct"]))] == rows["toc_range_pct"]
            and [str(min(values["tc_pct"])),str(max(values["tc_pct"]))] == rows["tc_range_pct"],
            "computed range drift")
    require(reader["levels"] == levels, "direct H3 index drift")
    return {
        "format":"satac-d23-z-audit-v1", "source_doi":rows["doi"],
        "normalized_tsv_sha256":rows["normalized_tsv_sha256"],
        "source_rows":len(samples), "exact_measurement_matches":sum(quantities.values()),
        "quantity_counts":dict(quantities), "distinct_sample_reference_keys":len(subjects),
        "distinct_locators":len(locators), "existing_event_key_matches":len(rows["existing_event_keys"]),
        "unbound_source_events":len(rows["unbound_event_labels"]),
        "toc_range_pct":rows["toc_range_pct"], "tc_range_pct":rows["tc_range_pct"],
        "reported_abstract_toc_range_pct":rows["reported_abstract_toc_range_pct"],
        "reported_dataset_count":rows["reported_dataset_count"],
        "reported_article_count":rows["reported_article_count"],
        "outside_reported_range":outside, "coincident_coordinates":rows["coincident_coordinates"],
        "levels":[{"resolution":int(k),"indexed_rows":sum(map(len,c.values())),
                   "distinct_index_cells":len(c)} for k,c in levels.items()],
        "direct_h3_assignments":sum(sum(map(len,c.values())) for c in levels.values()),
        "scope":"offline_structural_audit_only",
        "source_independently_reverified":False, "range_reconciled":False, "counts_reconciled":False,
        "canonical_identity_resolved":False, "release_membership_verified":False,
        "spatial_coverage_measured":False, "reader_value_measured":False,
        "publication_decision":None, "public_dispatch_allowed":False,
    }


def report():
    load_spec()
    raw = DATA.read_bytes()
    return audit(raw, summary_report(), row_report(raw), reader_report())


if __name__ == "__main__":
    print(json.dumps(report(), ensure_ascii=False, indent=2, sort_keys=True))
