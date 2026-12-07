"""D19-c: station functions, not new place identities or inferred route edges."""
import json
from pathlib import Path
from pipelines.article_catalog import iter_catalog
from pipelines.h3_domestic_discovery import EXTERNAL_MANIFEST, MANIFESTS
from pipelines.h3_growth import digest
from pipelines.literary_epigraphic_entities import stage_report

DATA=Path(__file__).resolve().parents[1]/"data/discovery/pilgrimage-stations.v1.json"


def report():
    raw=json.loads(DATA.read_bytes())
    if raw["format"]!="satac-pilgrimage-stations-v1":
        raise ValueError("unexpected station record")
    ext=next(r for r in json.loads(EXTERNAL_MANIFEST.read_bytes())["runs"]
             if r["seed_id"]=="kufa-pilgrimage")
    dom=next(r for p in MANIFESTS for r in json.loads(p.read_bytes())["runs"]
             if r["seed_id"]=="rabadhah-archaeology")
    sources={"saudi":ext["sources"]["saudi"],"ksu":dom["sources"]["ksu"]}
    catalog={a["id"]:a for _,_,rows in iter_catalog() for a in rows}
    entities=raw["entities"]
    if len({e["key"] for e in entities})!=len(entities):
        raise ValueError("duplicate station concept")
    claims=[]
    for e in entities:
        if e["kind"]!="Concept" or e["article"] not in {"fayd_station","naqira_station","rabadhah_station"}:
            raise ValueError("unexpected station scope")
        s=next(s for s in catalog[e["article"]]["sections"] if s["title"]==e["section"])
        claims.append({"subject":e["key"],"predicate":"NAME","object":e["name"],
                       "source":sources[e["source"]],"locator":e["locator"],"note":e["note"],
                       "context_article":e["article"],"section":s["title"],
                       "section_sha256":digest({"title":s["title"],"text":s["text"]})})
    return {"version":raw["format"],"entities":[{"key":e["key"],"kind":e["kind"]} for e in entities],
            "claims":claims,"identity_resolution":"not_assessed",
            "geometry_asserted":False,"temporal_extent_asserted":False,
            "individual_travel_asserted":False,"publication_decision":None}


def association_specs():
    result={}
    for c in report()["claims"]:
        result.setdefault(c["context_article"],[]).append(
            (c["subject"],"Concept",digest(c),c["section"],c["section_sha256"]))
    return {slug:tuple(rows) for slug,rows in result.items()}


def stage(conn):
    return stage_report(conn,report())
