"""D20-b: source-scoped Arab Formation age, without local geometry."""
import json
from decimal import Decimal, ROUND_CEILING, ROUND_FLOOR
from pathlib import Path

from pipelines.article_catalog import iter_catalog
from pipelines.h3_growth import digest
from pipelines.stratigraphic_age import stage_age_report

DATA = Path(__file__).resolve().parents[1] / "data/discovery/arab-formation-age.v1.json"


def report():
    raw = json.loads(DATA.read_bytes())
    if raw["format"] != "satac-arab-formation-age-v1" or raw["publication_decision"] is not None:
        raise ValueError("unexpected record")
    if (raw["article"], raw["section"]) != ("arabian_platform", "المصائد النفطية"):
        raise ValueError("unexpected article context")
    article = next(a for name, _, rows in iter_catalog()
                   if name == "natural_history.v1.json" for a in rows if a["id"] == raw["article"])
    section, = [s for s in article["sections"] if s["title"] == raw["section"]]
    sources = raw["sources"]
    entities = [{"key": e["key"], "kind": e["kind"]} for e in raw["entities"]]
    if entities != [{"key": "rock-unit-arab-formation", "kind": "RockUnit"},
                    {"key": "geologic-age-kimmeridgian-tithonian-window", "kind": "Concept"}]:
        raise ValueError("unexpected identities")
    age = raw["age_ma"]
    older = Decimal(str(age["older"]["central"])) + Decimal(str(age["older"]["uncertainty"]))
    younger = Decimal(str(age["younger"]["central"])) - Decimal(str(age["younger"]["uncertainty"]))
    lo = int((-older).to_integral_value(rounding=ROUND_FLOOR)) * 1000000
    hi = int((-younger).to_integral_value(rounding=ROUND_CEILING)) * 1000000
    t = raw["temporal"]
    if lo >= hi or (t["start_kind"], t["start_low"], t["start_high"], t["end_kind"], t["end_low"], t["end_high"]) != ("bounded", lo, hi, "bounded", lo, hi):
        raise ValueError("calibration envelope mismatch")
    claims = [{"subject": e["key"], "predicate": "NAME", "object": e["name"],
               "note": e["note"], "source": sources[e["source"]],
               "context_article": raw["article"], "section": section["title"],
               "section_sha256": digest({"title": section["title"], "text": section["text"]})}
              for e in raw["entities"]]
    rel = raw["relation"]
    if (rel["subject"], rel["predicate"], rel["object"]) != (entities[0]["key"], "DEPOSITION_AGE", entities[1]["key"]):
        raise ValueError("unexpected relation")
    claims.append({**rel, "source": sources["stratigraphy"], "temporal": t,
                   "calibration_source": sources["ics"], "age_ma": age})
    return {"version": raw["format"], "entities": entities, "claims": claims,
            "identity_resolution": "not_assessed", "geometry_asserted": False,
            "age_semantics": "source_scoped_age_window_not_formation_duration",
            "publication_decision": None}


def association_specs():
    r = report()
    kinds = {e["key"]: e["kind"] for e in r["entities"]}
    return {"arabian_platform": tuple((c["subject"], kinds[c["subject"]], digest(c),
                c["section"], c["section_sha256"]) for c in r["claims"] if c["predicate"] == "NAME")}


def stage(conn):
    return stage_age_report(conn, report())
