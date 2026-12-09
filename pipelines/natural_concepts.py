"""D17-a: concepts from the recorded domestic natural-history research."""
import json
from pathlib import Path

from pipelines.h3_domestic_discovery import MANIFESTS
from pipelines.h3_growth import digest
from pipelines.literary_epigraphic_entities import stage_report

DATA=Path(__file__).resolve().parents[1]/"data/discovery/natural-concepts.v1.json"


def report():
    raw=json.loads(DATA.read_text(encoding="utf-8"))
    if raw["format"]!="satac-natural-concepts-v1":
        raise ValueError("unexpected natural-concepts record")
    runs={r["seed_id"]:r for path in MANIFESTS for r in json.loads(path.read_bytes())["runs"]}
    entities=[]
    claims=[]
    for row in raw["entities"]:
        run=runs[row["seed"]]
        section=next(s for s in run["sections"] if s["title"]==row["section"])
        if row["source"] not in section["source_ids"] or not row["note"].strip():
            raise ValueError("missing recorded basis")
        entities.append({"key":row["key"],"kind":"Concept"})
        claims.append({"subject":row["key"],"predicate":"NAME","object":row["name"],
                       "note":row["note"],"source":run["sources"][row["source"]],
                       "context_article":run["article_id"],"section":row["section"],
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
