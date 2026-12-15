"""D24-c: review-only DateBack dating candidate; no canonical entities or extents.

Source context windows, laboratory age, reported plus/minus, and calibrated
ranges are distinct. Reuse D11-d for the numeric value, not calendar conversion.
"""
import hashlib
import json
from pathlib import Path

from pipelines.measurement_candidate import FORMAT, validate

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data/discovery/dadan-dateback-candidate.v1.json"
REGISTRY = ROOT / "ontology/knowledge_definitions.v1.json"


def require(ok, message):
    if not ok:
        raise ValueError(message)


def bounds(lo, hi):
    require(type(lo) is int and type(hi) is int and lo <= hi < 0,
            "invalid signed source bounds")
    return {"from": str(lo), "to": str(hi),
            "scale": "source_signed_calendar_year_fields",
            "calendar_normalized": False}


def report(raw=None):
    source_bytes = DATA.read_bytes() if raw is None else raw
    d = json.loads(source_bytes)
    require((d["format"], d["article"], d["site"], d["country"], d["reference"]) ==
            ("satac-dateback-dadan-extract-v1", "dadan_early_date_palms",
             "Tall al-Sālimīyyah (al-ʿUlā)", "Saudi Arabia", "Rohmer et al. (2022)"),
            "unexpected source scope")
    require(d["publication_decision"] is None and d["calibration_probability"] is None
            and d["calendar_normalization"] == "none; signed source fields preserved"
            and all(d[k] is False for k in ("canonical_identity_resolved","original_bytes_verified",
                                          "local_presence_asserted","temporal_extent_asserted")),
            "unsupported promotion")
    sources = d["sources"]
    require({k:(v["doi"],v["dataset_version"],v["file_id"]) for k,v in sources.items()} ==
            {"main":("10.23708/4ZHYZU",4,46459),"c14":("10.23708/C5N9CM",2,46442)},
            "unexpected dataset identity")
    require(all(v["license"] == "CC BY 4.0" and v["url"].endswith("/"+str(v["file_id"]))
                for v in sources.values()), "source metadata drift")
    require(sources["c14"]["reported_file_md5"] == "044e8f25588310d8adce27a19a95e2da",
            "source metadata drift")
    definitions = {x["id"]: x["version"] for x in json.loads(REGISTRY.read_bytes())["definitions"]}
    require(definitions.get("agriculture") == 1, "unexpected thematic definition version")
    contexts, records, sample_keys, lab_codes, discrepancies = {}, [], set(), set(), []
    for row in d["contexts"]:
        require(set(row) == {"ID_DB","Context_ID","Context_start","Context_finish","Exca_years",
                             "Taxon","Dating_quality","Number","C14_date_palm"}, "context fields drift")
        ident = row["ID_DB"]
        require(type(ident) is int and ident not in contexts
                and row["Exca_years"] == "2019" and row["Taxon"] == "Phoenix dactylifera"
                and row["Dating_quality"] == "absolute" and row["C14_date_palm"] is True
                and bool(row["Context_ID"].strip()) and bool(row["Number"].strip()), "invalid context")
        contexts[ident] = {"reference_key": f"dateback_4zhyzu_v4_context_{ident}",
                           "entity_id":None, "source_row_id":ident,
                           "description":row["Context_ID"], "taxon_as_reported":row["Taxon"],
                           "fragment_inventory_as_reported":row["Number"],
                           "excavation_year_as_reported":row["Exca_years"],
                           "reported_context_window":bounds(row["Context_start"],row["Context_finish"]),
                           "source":{"key":"dateback_4zhyzu_v4","locator":f"ID_DB={ident}"}}
    require(set(contexts) == {113,115}, "context inventory drift")
    seen = set()
    for row in d["measurements"]:
        require(set(row) == {"ID_C14","ID_DB","Context_ID","Context_start","Context_finish",
            "C14_sample_number","C14_lab_code","C14_anato_part","C14_preserv","C14_BP",
            "C14_BP_plus_minus","C14_calibrated_from","C14_calibrated_to","Calibration_curve"},
            "measurement fields drift")
        ident, ctx = row["ID_C14"], row["ID_DB"]
        require(type(ident) is int and ident not in seen and type(ctx) is int and ctx in contexts,
                "invalid measurement link")
        seen.add(ident)
        key, lab = row["C14_sample_number"], row["C14_lab_code"]
        require(isinstance(key,str) and key.strip() and key not in sample_keys
                and isinstance(lab,str) and lab.strip() and lab not in lab_codes,
                "sample or laboratory code collision")
        sample_keys.add(key)
        lab_codes.add(lab)
        age, delta = row["C14_BP"], row["C14_BP_plus_minus"]
        require(type(age) is int and type(delta) is int and age > delta > 0
                and row["C14_anato_part"] in ("Seed","Petiole")
                and row["C14_preserv"] == "Charred" and row["Calibration_curve"] == "IntCal20"
                and bool(row["Context_ID"].strip()), "invalid radiocarbon measurement")
        c14_context = bounds(row["Context_start"], row["Context_finish"])
        calibrated = bounds(row["C14_calibrated_from"],row["C14_calibrated_to"])
        if c14_context != contexts[ctx]["reported_context_window"]:
            discrepancies.append({"context_id":ctx,"measurement_id":ident,
                                  "main_context_window":contexts[ctx]["reported_context_window"],
                                  "c14_context_window":c14_context,"reconciled":False})
        sample_ref = f"dateback_c5n9cm_v2_sample_{ident}"
        locator = f"ID_C14={ident}; ID_DB={ctx}; C14_lab_code={lab}"
        obs = {"version":FORMAT,
               "subject":{"reference_key":sample_ref,"entity_id":None,"label":f"عينة DateBack {key}"},
               "metric":{"definition_id":"agriculture","definition_version":1,
                         "quantity":"reported_radiocarbon_age","unit":"radiocarbon_years_bp","kind":"continuous"},
               "scope":{"key":"reported_individual_date_palm_sample","description":"عمر إشعاعي لعينة محددة في سجل DateBack، لا عمر السياق"},
               "stratum":{"key":"reported_charred_"+row["C14_anato_part"].lower(),
                          "description":row["C14_anato_part"]+"; "+row["C14_preserv"]},
               "time":{"kind":"unknown","from":None,"to":None,"original_text":"Laboratory analysis date not reported"},
               "method":{"key":"reported_radiocarbon_age","description":"Reported C14 age; laboratory procedure and uncertainty confidence not independently verified"},
               "value":str(age),"missing_reason":None,"uncertainty":None,
               "source":{"key":"dateback_c5n9cm_v2","locator":locator,"basis":"secondary_report"}}
        validate(obs,definitions)
        records.append({"reference_key":f"dateback_c5n9cm_v2_measurement_{ident}",
                        "source_row_id":ident,"sample_reference_key":sample_ref,
                        "context_reference_key":contexts[ctx]["reference_key"],
                        "sample_number_as_reported":key,"lab_code_as_reported":lab,
                        "anatomical_part_as_reported":row["C14_anato_part"],
                        "preservation_as_reported":row["C14_preserv"],
                        "c14_context_description":row["Context_ID"],
                        "c14_context_window":c14_context,"observation":obs,
                        "reported_plus_minus":{"value":str(delta),"unit":"radiocarbon_years_bp","confidence":None},
                        "reported_calibrated_window":{**calibrated,"curve":row["Calibration_curve"],"probability":None},
                        "source_locator":locator})
    require(seen == {40,41,42} and {r["source_row_id"]:r["context_reference_key"] for r in records}
            == {40:contexts[115]["reference_key"],41:contexts[113]["reference_key"],42:contexts[113]["reference_key"]},
            "measurement inventory or context join drift")
    require(len(discrepancies)==1 and discrepancies[0]["measurement_id"]==40,
            "expected context discrepancy drift")
    return {"format":"satac-dadan-dating-review-v1","article":d["article"],
            "extract_sha256":hashlib.sha256(source_bytes).hexdigest(),
            "sources":sources,"reference_as_reported":d["reference"],
            "reference_url":d["reference_url"],"contexts":list(contexts.values()),
            "measurements":records,"context_window_discrepancies":discrepancies,
            "scope":"offline_source_scoped_candidates_only","context_count":len(contexts),
            "measurement_count":len(records),"distinct_sample_reference_keys":len(sample_keys),
            "canonical_identity_resolved":False,"calendar_normalized":False,
            "recalibrated":False,"original_bytes_verified":False,"source_independently_reverified":False,
            "geometry_asserted":False,"local_presence_asserted":False,"temporal_extent_asserted":False,
            "canonical_writes":0,"publication_decision":None,"public_dispatch_allowed":False}


if __name__ == "__main__":
    print(json.dumps(report(), ensure_ascii=False, indent=2, sort_keys=True))
