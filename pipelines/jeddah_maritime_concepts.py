"""D19-d: maritime cultural concepts scoped to existing Jeddah articles."""
import json
from pathlib import Path
from pipelines.article_catalog import iter_catalog
from pipelines.h3_growth import digest
from pipelines.literary_epigraphic_entities import stage_report

DATA=Path(__file__).resolve().parents[1]/"data/discovery/jeddah-maritime-concepts.v1.json"


def report():
    raw=json.loads(DATA.read_bytes())
    if raw["format"]!="satac-jeddah-maritime-concepts-v1":
        raise ValueError("unexpected maritime record")
    source=raw["source"]
    if source["url"]!="https://whc.unesco.org/en/list/1361/":
        raise ValueError("unexpected maritime source")
    catalog={a["id"]:a for _,_,rows in iter_catalog() for a in rows}
    entities=raw["entities"]
    if len({e["key"] for e in entities})!=len(entities):
        raise ValueError("duplicate maritime concept")
    claims=[]
    for e in entities:
        if e["article"] not in {"jeddah","africa","ocean","java"}:
            raise ValueError("unexpected maritime scope")
        s=next(s for s in catalog[e["article"]]["sections"] if s["title"]==e["section"])
        claims.append({"subject":e["key"],"predicate":"NAME","object":e["name"],
                       "source":source,"locator":e["locator"],"note":e["note"],
                       "context_article":e["article"],"section":s["title"],
                       "section_sha256":digest({"title":s["title"],"text":s["text"]})})
    return {"version":raw["format"],"entities":[{"key":e["key"],"kind":"Concept"} for e in entities],
            "claims":claims,"identity_resolution":"not_assessed","geometry_asserted":False,
            "temporal_extent_asserted":False,"individual_travel_asserted":False,
            "publication_decision":None}


def association_specs():
    result={}
    for c in report()["claims"]:
        result.setdefault(c["context_article"],[]).append(
            (c["subject"],"Concept",digest(c),c["section"],c["section_sha256"]))
    return {slug:tuple(rows) for slug,rows in result.items()}


def stage(conn):
    return stage_report(conn,report())
