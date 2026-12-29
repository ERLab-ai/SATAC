"""D17-b: bounded taxonomic identities, from the recorded wolf research.

Taxon is not a map occurrence, individual animal, habitat, or concept.
Classification is an evidence-aware edge, not an inferred hierarchy.
"""
import json
from pathlib import Path
from pipelines.h3_domestic_discovery import MANIFESTS
from pipelines.h3_growth import digest
from pipelines.literary_epigraphic_entities import stage_report

DATA=Path(__file__).resolve().parents[1]/"data/discovery/wolf-taxonomy.v1.json"


def report():
    raw=json.loads(DATA.read_text(encoding="utf-8"))
    if raw["format"]!="satac-wolf-taxonomy-v1":
        raise ValueError("unexpected taxonomy record")
    run=next(r for path in MANIFESTS for r in json.loads(path.read_bytes())["runs"]
             if r["seed_id"]==raw["seed"])
    entities=raw["entities"]
    ranks={e["key"]:e["rank"] for e in entities}
    if len(ranks)!=len(entities) or set(ranks.values())!={"species","subspecies"}:
        raise ValueError("invalid recorded ranks")
    def claim(subject,predicate,obj,row):
        section=next(s for s in run["sections"] if s["title"]==row["section"])
        if row["source"] not in section["source_ids"] or not row["note"].strip():
            raise ValueError("missing recorded basis")
        return {"subject":subject,"predicate":predicate,"object":obj,"note":row["note"],
                "source":run["sources"][row["source"]],"context_article":run["article_id"],
                "section":row["section"],"section_sha256":digest({"title":section["title"],"text":section["text"]})}
    claims=[claim(e["key"],"NAME",e["name"],e) for e in entities]
    for row in raw["relations"]:
        if row["predicate"]!="TAXON_PARENT" or (ranks[row["subject"]],ranks[row["object"]])!=("subspecies","species"):
            raise ValueError("invalid recorded classification")
        claims.append(claim(row["subject"],row["predicate"],row["object"],row))
    return {"version":raw["format"],"entities":[{"key":e["key"],"kind":"Taxon"} for e in entities],
            "claims":claims,"rank_basis":ranks,"identity_resolution":"not_assessed",
            "local_presence_asserted":False,"temporal_extent_asserted":False,"publication_decision":None}


def association_specs():
    result={}
    for c in report()["claims"]:
        if c["predicate"]=="NAME":
            result.setdefault(c["context_article"],[]).append(
                (c["subject"],"Taxon",digest(c),c["section"],c["section_sha256"]))
    return {slug:tuple(rows) for slug,rows in result.items()}


def stage(conn):
    return stage_report(conn,report())
