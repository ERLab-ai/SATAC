"""D18-c: source-scoped Ordovician rock units using the D18-b age contract."""
import json
from decimal import Decimal, ROUND_CEILING, ROUND_FLOOR
from pathlib import Path

from pipelines.article_catalog import iter_catalog
from pipelines.h3_domestic_discovery import MANIFESTS
from pipelines.h3_growth import digest
from pipelines.stratigraphic_age import stage_age_report

DATA=Path(__file__).resolve().parents[1]/"data/discovery/ordovician-rock-units.v1.json"
PRIOR=DATA.with_name("deep-history-concepts.v1.json")


def report():
    raw=json.loads(DATA.read_text(encoding="utf-8"))
    if raw["format"]!="satac-ordovician-rock-units-v1":
        raise ValueError("unexpected Ordovician record")
    run=next(r for path in MANIFESTS for r in json.loads(path.read_bytes())["runs"]
             if r["seed_id"]=="qassim-rock-units")
    catalog={a["id"]:a for _,_,rows in iter_catalog() for a in rows}
    sources={"qasim":run["sources"]["ichnofossils"],
             "hanadir":json.loads(PRIOR.read_bytes())["sources"]["hanadir"],
             "ics":raw["calibration"]}
    entities=[{"key":e["key"],"kind":e["kind"]} for e in raw["entities"]]
    kinds={e["key"]:e["kind"] for e in entities}
    if len(kinds)!=len(entities):
        raise ValueError("duplicate rock or age identity")
    claims=[]
    for e in raw["entities"]:
        slug=e["article"]
        sections=run["sections"] if slug==run["article_id"] else catalog[slug]["sections"]
        section=next(s for s in sections if s["title"]==e["section"])
        claims.append({"subject":e["key"],"predicate":"NAME","object":e["name"],
                       "note":e["note"],"source":sources[e["source"]],
                       "context_article":slug,"section":section["title"],
                       "section_sha256":digest({"title":section["title"],"text":section["text"]})})
    for rel in raw["relations"]:
        if rel["predicate"]!="DEPOSITION_AGE" or (kinds[rel["subject"]],kinds[rel["object"]])!=("RockUnit","Concept"):
            raise ValueError("invalid age assignment")
        a=raw["age_ma"][rel["calibration"]]
        older=Decimal(str(a["older"]["central"]))+Decimal(str(a["older"]["uncertainty"]))
        younger=Decimal(str(a["younger"]["central"]))-Decimal(str(a["younger"]["uncertainty"]))
        lo=int((-older).to_integral_value(rounding=ROUND_FLOOR))*1000000
        hi=int((-younger).to_integral_value(rounding=ROUND_CEILING))*1000000
        if lo>=hi:
            raise ValueError("invalid calibration envelope")
        text=("الأردوفيسي الأوسط والمتأخر؛ 471.3 ± 1.4 إلى 443.1 ± 0.9 مليون سنة"
              if rel["calibration"]=="wide" else "الداريويلي؛ 469.4 ± 0.9 إلى 458.2 ± 0.7 مليون سنة")
        t={"start_kind":"bounded","start_low":lo,"start_high":hi,"end_kind":"bounded",
           "end_low":lo,"end_high":hi,"original_text":text+" وفق ICS 2026/06",
           "calendar":"geologic_Ma","precision_label":"نافذة عمر تقريبية؛ لا مدة ترسيب مثبتة",
           "normalization_method":"outer rounding to integer million astronomical years; modern epoch offset negligible at this precision; both endpoints uncertain within envelope"}
        claims.append({**rel,"source":sources[rel["source"]],"temporal":t,
                       "calibration_source":sources["ics"],"age_ma":a})
    return {"version":raw["format"],"entities":entities,"claims":claims,
            "identity_resolution":"not_assessed","geometry_asserted":False,
            "age_semantics":"studied_strata_age_window_not_formation_duration","publication_decision":None}


def association_specs():
    r=report()
    kinds={e["key"]:e["kind"] for e in r["entities"]}
    result={}
    for c in r["claims"]:
        if c["predicate"]=="NAME":
            result.setdefault(c["context_article"],[]).append(
                (c["subject"],kinds[c["subject"]],digest(c),c["section"],c["section_sha256"]))
    return {slug:tuple(rows) for slug,rows in result.items()}


def stage(conn):
    return stage_age_report(conn,report())
