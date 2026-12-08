"""D19-m: bounded land transport concepts; staging only."""
import json
from pathlib import Path
from pipelines.article_catalog import iter_catalog
from pipelines.h3_growth import digest
from pipelines.literary_epigraphic_entities import stage_report

DATA = Path(__file__).resolve().parents[1] / "data/discovery/land-transport-concepts.v1.json"


def report():
    raw = json.loads(DATA.read_bytes())
    if raw["format"] != "satac-land-transport-concepts-v1" or raw["publication_decision"] is not None:
        raise ValueError("unexpected land transport evidence format or publication decision")
    sources = raw["sources"]
    expected_urls = {
        "muwaylih": "https://saudipedia.com/%D9%82%D9%84%D8%B9%D8%A9-%D8%A7%D9%84%D9%85%D9%88%D9%8A%D9%84%D8%AD-%D8%A7%D9%84%D8%AA%D8%A7%D8%B1%D9%8A%D8%AE%D9%8A%D8%A9",
        "hejaz": "https://whc.unesco.org/en/tentativelists/6026",
        "museum": "https://saudipedia.com/en/the-railway-museum",
        "dryport": "https://saudipedia.com/en/transportation-in-riyadh-city"
    }
    if {k: v["url"] for k, v in sources.items()} != expected_urls:
        raise ValueError("unexpected land transport source")
    catalog = {a["id"]: a for _, _, rows in iter_catalog() for a in rows}
    entities = raw["entities"]
    if len({e["key"] for e in entities}) != len(entities):
        raise ValueError("duplicate land transport concept")
    claims = []
    for e in entities:
        if set(e) != {"key", "kind", "name", "article", "section", "source", "locator", "note"}:
            raise ValueError("unexpected witness fields")
        if e["article"] not in {"egyptian_hajj", "hejaz_railway", "tabuk_railway_station", "madinah_railway_museum", "damman_riyadh_rail"}:
            raise ValueError("unexpected article scope")
        if e["kind"] != "Concept" or not e["locator"] or not e["note"]:
            raise ValueError("invalid land transport concept")
        s = next(s for s in catalog[e["article"]]["sections"] if s["title"] == e["section"])
        claims.append({"subject": e["key"], "predicate": "NAME", "object": e["name"],
                       "source": sources[e["source"]], "locator": e["locator"], "note": e["note"],
                       "context_article": e["article"], "section": s["title"],
                       "section_sha256": digest({"title": s["title"], "text": s["text"]})})
    return {"version": raw["format"], "entities": [{"key": e["key"], "kind": e["kind"]} for e in entities],
            "claims": claims, "identity_resolution": "not_assessed", "geometry_asserted": False,
            "temporal_extent_asserted": False, "individual_travel_asserted": False,
            "publication_decision": None}


def association_specs():
    r = report()
    kinds = {e["key"]: e["kind"] for e in r["entities"]}
    result = {}
    for c in r["claims"]:
        result.setdefault(c["context_article"], []).append(
            (c["subject"], kinds[c["subject"]], digest(c), c["section"], c["section_sha256"]))
    return {slug: tuple(rows) for slug, rows in result.items()}


def stage(conn):
    return stage_report(conn, report())
