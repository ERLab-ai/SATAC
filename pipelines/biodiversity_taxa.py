"""D17-d: three source-specific taxon names and one habitat-use edge."""
import json
from pathlib import Path

from pipelines.article_catalog import iter_catalog
from pipelines.h3_domestic_discovery import MANIFESTS
from pipelines.h3_growth import digest
from pipelines.literary_epigraphic_entities import stage_report
from pipelines.natural_concepts import report as natural_report

DATA=Path(__file__).resolve().parents[1]/"data/discovery/biodiversity-taxa.v1.json"


def report():
    raw=json.loads(DATA.read_text(encoding="utf-8"))
    if raw["format"]!="satac-biodiversity-taxa-v1":
        raise ValueError("unexpected biodiversity record")
    catalog={a["id"]:a for _,_,rows in iter_catalog() for a in rows}
    run=next(r for path in MANIFESTS for r in json.loads(path.read_bytes())["runs"]
             if r["seed_id"]=="asir-juniper-change")
    sources={**raw["sources"],"juniper":run["sources"]["juniper"]}
    rows=raw["entities"]
    if len({r["key"] for r in rows})!=len(rows):
        raise ValueError("duplicate taxon")
    claims=[]
    for row in rows:
        slug=row["article"]
        sections=run["sections"] if slug==run["article_id"] else catalog[slug]["sections"]
        section=next(s for s in sections if s["title"]==row["section"])
        claims.append({"subject":row["key"],"predicate":"NAME","object":row["name"],
                       "note":row["note"],"source":sources[row["source"]],
                       "context_article":slug,"section":row["section"],
                       "section_sha256":digest({"title":section["title"],"text":section["text"]})})
    rel=raw["relation"]
    if rel["predicate"]!="TAXON_USES_HABITAT" or rel["subject"] not in {r["key"] for r in rows}:
        raise ValueError("invalid habitat relation")
    if not any(e["key"]==rel["object"] and e["kind"]=="Concept" for e in natural_report()["entities"]):
        raise ValueError("unknown habitat concept")
    claims.append({**rel,"source":sources[rel["source"]]})
    return {"version":raw["format"],"entities":[{"key":r["key"],"kind":"Taxon"} for r in rows]+
            [{"key":rel["object"],"kind":"Concept"}],"claims":claims,
            "identity_resolution":"not_assessed","local_presence_asserted":False,
            "temporal_extent_asserted":False,"distribution_asserted":False,"publication_decision":None}


def association_specs():
    return {c["context_article"]:((c["subject"],"Taxon",digest(c),c["section"],c["section_sha256"]),)
            for c in report()["claims"] if c["predicate"]=="NAME"}


def stage(conn):
    from pipelines.import_genesis_places import uid
    r=report()
    with conn.transaction():
        conn.execute("SELECT pg_advisory_xact_lock(716032)")
        conn.execute("SELECT pg_advisory_xact_lock(716034)")
        habitat=uid("literary-entity:"+r["claims"][-1]["object"])
        if conn.execute("SELECT kind FROM knowledge.entity WHERE id=%s",(habitat,)).fetchone()!=("Concept",):
            raise ValueError("stage recorded habitat identity first")
        return stage_report(conn,r)
