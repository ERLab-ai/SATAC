"""D24-z: audit captured DateBack extract, numeric contract and reader.

An offline consistency audit, not independent source verification, scientific
recalibration, identity resolution, or a publication gate.
"""
import hashlib
import json
from collections import Counter

from pipelines.dadan_dating_candidate import DATA, REGISTRY
from pipelines.dadan_dating_reader_review import report as reader_report
from pipelines.measurement_candidate import validate
from pipelines.stage_h3_domestic_enrichment import batch_candidates

EXTRACT_BLOB = "8d748e849f054d59a81a90150d37626ff76e23d8"


def require(ok, message):
    if not ok:
        raise ValueError(message)


def window(lo, hi):
    return {"from": str(lo), "to": str(hi),
            "scale": "source_signed_calendar_year_fields", "calendar_normalized": False}


def audit(raw, reader, domestic, external):
    blob = hashlib.sha1(b"blob " + str(len(raw)).encode() + b"\0" + raw).hexdigest()
    require(blob == EXTRACT_BLOB, "captured extract drift; reconcile explicit revision")
    source = json.loads(raw)
    d = reader["dating"]
    require(reader["format"] == "satac-dadan-reader-review-v1"
            and d["format"] == "satac-dadan-dating-review-v1"
            and d["extract_sha256"] == hashlib.sha256(raw).hexdigest()
            and d["sources"] == source["sources"]
            and d["reference_as_reported"] == source["reference"]
            and d["reference_url"] == source["reference_url"], "source provenance drift")
    require(all(d[k] is False for k in (
        "canonical_identity_resolved", "calendar_normalized", "recalibrated",
        "original_bytes_verified", "source_independently_reverified", "geometry_asserted",
        "local_presence_asserted", "temporal_extent_asserted", "public_dispatch_allowed"))
        and d["canonical_writes"] == 0 and d["publication_decision"] is None
        and reader["publication_decision"] is None and reader["public_dispatch_allowed"] is False,
        "unsupported promotion")
    contexts = {}
    require(len(d["contexts"]) == len(source["contexts"]) == d["context_count"] == 2,
            "context count drift")
    for row, actual in zip(source["contexts"], d["contexts"], strict=True):
        ident = row["ID_DB"]
        expected = {"reference_key": f"dateback_4zhyzu_v4_context_{ident}",
                    "entity_id": None, "source_row_id": ident, "description": row["Context_ID"],
                    "taxon_as_reported": row["Taxon"],
                    "fragment_inventory_as_reported": row["Number"],
                    "excavation_year_as_reported": row["Exca_years"],
                    "reported_context_window": window(row["Context_start"], row["Context_finish"]),
                    "source":{"key":"dateback_4zhyzu_v4","locator":f"ID_DB={ident}"}}
        require(actual == expected and ident not in contexts, "context provenance drift")
        contexts[ident] = actual
    require(len(d["measurements"]) == len(source["measurements"]) ==
            d["measurement_count"] == d["distinct_sample_reference_keys"] == 3,
            "measurement count drift")
    definitions = {v["id"]:v["version"] for v in json.loads(REGISTRY.read_bytes())["definitions"]}
    samples, measurements, locators, labs = set(), set(), set(), set()
    links, discrepancies, rows = Counter(), [], []
    for row, actual in zip(source["measurements"], d["measurements"], strict=True):
        ident, ctx = row["ID_C14"], row["ID_DB"]
        ref = f"dateback_c5n9cm_v2_sample_{ident}"
        measurement_ref = f"dateback_c5n9cm_v2_measurement_{ident}"
        locator = f'ID_C14={ident}; ID_DB={ctx}; C14_lab_code={row["C14_lab_code"]}'
        c14_window = window(row["Context_start"], row["Context_finish"])
        calibrated = {**window(row["C14_calibrated_from"],row["C14_calibrated_to"]),
                      "curve":row["Calibration_curve"],"probability":None}
        obs = actual["observation"]
        validate(obs, definitions)
        require({k:v for k,v in actual.items() if k != "observation"} ==
                {"reference_key":measurement_ref,"source_row_id":ident,"sample_reference_key":ref,
                 "context_reference_key":contexts[ctx]["reference_key"],
                 "sample_number_as_reported":row["C14_sample_number"],
                 "lab_code_as_reported":row["C14_lab_code"],
                 "anatomical_part_as_reported":row["C14_anato_part"],
                 "preservation_as_reported":row["C14_preserv"],
                 "c14_context_description":row["Context_ID"],"c14_context_window":c14_window,
                 "reported_plus_minus":{"value":str(row["C14_BP_plus_minus"]),
                                         "unit":"radiocarbon_years_bp","confidence":None},
                 "reported_calibrated_window":calibrated,"source_locator":locator},
                "dating provenance drift")
        require(obs["subject"]["reference_key"] == ref and obs["subject"]["entity_id"] is None
                and obs["metric"] == {"definition_id":"agriculture","definition_version":1,
                                      "quantity":"reported_radiocarbon_age",
                                      "unit":"radiocarbon_years_bp","kind":"continuous"}
                and obs["scope"]["key"] == "reported_individual_date_palm_sample"
                and obs["stratum"]["key"] == "reported_charred_"+row["C14_anato_part"].lower()
                and obs["method"]["key"] == "reported_radiocarbon_age"
                and obs["value"] == str(row["C14_BP"]) and obs["missing_reason"] is None
                and obs["time"]["kind"] == "unknown" and obs["uncertainty"] is None
                and obs["source"] == {"key":"dateback_c5n9cm_v2","locator":locator,"basis":"secondary_report"},
                "numeric observation provenance drift")
        require(ref not in samples and measurement_ref not in measurements
                and locator not in locators and row["C14_lab_code"] not in labs,
                "source-scoped identity collision")
        samples.add(ref); measurements.add(measurement_ref); locators.add(locator); labs.add(row["C14_lab_code"])
        links[ctx] += 1
        main = contexts[ctx]["reported_context_window"]
        if main != c14_window:
            discrepancies.append({"context_id":ctx,"measurement_id":ident,
                                  "main_context_window":main,"c14_context_window":c14_window,
                                  "reconciled":False})
        rows.append({"record":ident,"context":ctx,"bp":obs["value"],
                     "plus_minus":actual["reported_plus_minus"]["value"],
                     "calibrated":calibrated})
    require(links == {113:2,115:1} and discrepancies == d["context_window_discrepancies"]
            and len(discrepancies) == 1 and discrepancies[0]["measurement_id"] == 40,
            "context discrepancy drift")
    pairs = domestic + external
    counts = (len(domestic),len(external),len({r["target_article"] for r,_ in pairs}),
              sum(r["sections_after"]-r["sections_before"] for r,_ in pairs),
              sum(r["new_source_count"] for r,_ in pairs))
    require(counts == (43,2,45,71,54), "editorial inventory drift; reconcile next batch")
    matches = [(r,m) for r,m in domestic if r["seed_id"] == "dadan-palm-archaeobotany"]
    require(len(matches) == 1, "editorial seed drift")
    r,m = matches[0]
    article = r["article_preview"]
    expected_sections = [{"title":x["title"],"text":x["text"]} for x in m["sections"]]
    require(d["article"] == source["article"] == m["article_id"] == article["id"]
            and r["source_bibliography_keys"]["excavation"] == "dadan"
            and r["new_source_count"] == 1
            and (r["sections_before"],r["sections_after"]) == (3,5)
            and len(article["sources"]) == 2
            and article["sections"][-2:] == expected_sections
            and m["publication_decision"] is None and r["publication_decision"] is None
            and m["local_presence_asserted"] is False and m["temporal_extent_asserted"] is False
            and reader["article"] == {"id":article["id"],"title":article["title"],
                                      "sections":expected_sections,"bibliography":r["bibliography_preview"]},
            "editorial reader provenance drift")
    return {"format":"satac-d24-z-audit-v1","extract_blob":blob,"extract_sha256":d["extract_sha256"],
            "context_count":len(contexts),"exact_bp_matches":len(rows),
            "exact_plus_minus_matches":len(rows),"exact_calibrated_window_matches":len(rows),
            "sample_reference_keys":len(samples),"measurement_reference_keys":len(measurements),
            "laboratory_codes":len(labs),"measurement_locators":len(locators),
            "context_links":dict(links),"dating_rows":rows,"context_window_discrepancies":discrepancies,
            "editorial_preview":{"domestic":counts[0],"external":counts[1],"articles":counts[2],
                                 "added_sections":counts[3],"added_bibliography":counts[4]},
            "scope":"captured_extract_and_offline_reader_audit_only",
            "source_independently_reverified":False,"original_bytes_verified":False,
            "canonical_identity_resolved":False,"calendar_normalized":False,"recalibrated":False,
            "release_membership_verified":False,"canonical_writes":0,
            "publication_decision":None,"public_dispatch_allowed":False}


def report():
    return audit(DATA.read_bytes(), reader_report(), batch_candidates(), batch_candidates(True))


if __name__ == "__main__":
    print(json.dumps(report(), ensure_ascii=False, indent=2, sort_keys=True))
