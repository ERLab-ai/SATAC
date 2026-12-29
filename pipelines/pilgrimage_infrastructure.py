"""D19-b: distinguish whole historical route, documentary works and infrastructure concepts."""
import json
from pathlib import Path
from pipelines.article_catalog import iter_catalog
from pipelines.h3_domestic_discovery import EXTERNAL_MANIFEST, MANIFESTS
from pipelines.h3_growth import digest
from pipelines.literary_epigraphic_entities import stage_report

DATA=Path(__file__).resolve().parents[1]/"data/discovery/pilgrimage-infrastructure.v1.json"


def report():
    raw=json.loads(DATA.read_bytes())
    if raw["format"]!="satac-pilgrimage-infrastructure-v1":
        raise ValueError("unexpected pilgrimage record")
    ext=next(r for r in json.loads(EXTERNAL_MANIFEST.read_bytes())["runs"]
             if r["seed_id"]=="kufa-pilgrimage")
    dom=next(r for p in MANIFESTS for r in json.loads(p.read_bytes())["runs"]
             if r["seed_id"]=="rabadhah-archaeology")
    sources={**ext["sources"],"ksu":dom["sources"]["ksu"]}
    catalog={a["id"]:a for _,_,rows in iter_catalog() for a in rows}
    kinds={e["key"]:e["kind"] for e in raw["entities"]}
    if len(kinds)!=len(raw["entities"]):
        raise ValueError("duplicate identity")
    claims=[]
    for e in raw["entities"]:
        if e["article"] not in (ext["article_id"],dom["article_id"]):
            raise ValueError("unexpected article context")
        s=next(s for s in catalog[e["article"]]["sections"] if s["title"]==e["section"])
        claims.append({"subject":e["key"],"predicate":"NAME","object":e["name"],
                       "source":sources[e["source"]],"note":e["note"],
                       "context_article":e["article"],"section":s["title"],
                       "section_sha256":digest({"title":s["title"],"text":s["text"]})})
    for row in raw["relations"]:
        if (kinds[row["subject"]],row["predicate"],kinds[row["object"]])!=("Route","ATTESTED_BY","Work"):
            raise ValueError("unexpected route relation")
        claims.append({**row,"source":sources[row["source"]]})
    return {"version":raw["format"],"entities":[{"key":k,"kind":v} for k,v in kinds.items()],
            "claims":claims,"identity_resolution":"not_assessed",
            "geometry_asserted":False,"temporal_extent_asserted":False,
            "individual_travel_asserted":False,"publication_decision":None}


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
    return stage_report(conn,report())
