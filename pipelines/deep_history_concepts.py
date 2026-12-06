"""D18-a: recorded paleontological and depositional concepts; no inferred extents."""
import json
from pathlib import Path
from pipelines.article_catalog import iter_catalog
from pipelines.h3_domestic_discovery import MANIFESTS
from pipelines.h3_growth import digest
from pipelines.literary_epigraphic_entities import stage_report

DATA=Path(__file__).resolve().parents[1]/"data/discovery/deep-history-concepts.v1.json"


def report():
    raw=json.loads(DATA.read_text(encoding="utf-8"))
    if raw["format"]!="satac-deep-history-concepts-v1":
        raise ValueError("unexpected deep-history record")
    catalog={a["id"]:a for _,_,rows in iter_catalog() for a in rows}
    run=next(r for path in MANIFESTS for r in json.loads(path.read_bytes())["runs"]
             if r["seed_id"]=="tuwaiq-fossils")
    sources={**raw["sources"],"stratigraphy":run["sources"]["stratigraphy"]}
    entities=[]
    claims=[]
    for row in raw["entities"]:
        slug=row["article"]
        sections=run["sections"] if slug==run["article_id"] else catalog[slug]["sections"]
        section=next(s for s in sections if s["title"]==row["section"])
        entities.append({"key":row["key"],"kind":"Concept"})
        claims.append({"subject":row["key"],"predicate":"NAME","object":row["name"],
                       "note":row["note"],"source":sources[row["source"]],
                       "context_article":slug,"section":row["section"],
                       "section_sha256":digest({"title":section["title"],"text":section["text"]})})
    if len({e["key"] for e in entities})!=len(entities):
        raise ValueError("duplicate concept")
    return {"version":raw["format"],"entities":entities,"claims":claims,
            "identity_resolution":"not_assessed","local_presence_asserted":False,
            "temporal_extent_asserted":False,"publication_decision":None}


def association_specs():
    result={}
    for c in report()["claims"]:
        result.setdefault(c["context_article"],[]).append(
            (c["subject"],"Concept",digest(c),c["section"],c["section_sha256"]))
    return {slug:tuple(rows) for slug,rows in result.items()}


def stage(conn):
    return stage_report(conn,report())
