"""D19-y: bounded natural history witnesses; staging only."""
import json
from pathlib import Path
from pipelines.article_catalog import iter_catalog
from pipelines.h3_growth import digest
from pipelines.literary_epigraphic_entities import stage_report

DATA = Path(__file__).resolve().parents[1] / "data/discovery/natural-history-witnesses.v1.json"


def report():
    raw = json.loads(DATA.read_bytes())
    if raw["format"] != "satac-natural-history-witnesses-v1" or raw["publication_decision"] is not None:
        raise ValueError("unexpected natural history format or publication decision")
    sources = raw["sources"]
    expected_urls = {
        "platform": "https://pubs.usgs.gov/publication/pp560D",
        "crust": "https://www.usgs.gov/publications/thickness-saudi-arabian-crust",
        "green": "https://doi.org/10.1038/s41586-021-03863-y",
        "dahna": "https://saudipedia.com/en/al-dahna-desert"
    }
    if {k: v["url"] for k, v in sources.items()} != expected_urls:
        raise ValueError("unexpected natural history source")
    catalog = {}
    bibliography = {}
    for filename, data, rows in iter_catalog():
        if filename == "natural_history.v1.json":
            for a in rows:
                catalog[a["id"]] = a
                bibliography[a["id"]] = {data["sources"][k][1] for k in a["sources"]}
    entities = raw["entities"]
    if len({e["key"] for e in entities}) != len(entities):
        raise ValueError("duplicate natural history witness")
    if len(entities) != 4 or len({e["article"] for e in entities}) != 4:
        raise ValueError("unexpected natural history inventory")
    claims = []
    for e in entities:
        if set(e) != {"key", "kind", "name", "article", "section", "source", "locator", "note"}:
            raise ValueError("unexpected witness fields")
        if e["article"] not in {"arabian_platform", "red_sea_rift", "green_arabia", "dahna_geography"}:
            raise ValueError("unexpected article scope")
        if e["kind"] != "Concept" or not e["locator"] or not e["note"]:
            raise ValueError("invalid natural history witness")
        if e["source"] not in sources or sources[e["source"]]["url"] not in bibliography[e["article"]]:
            raise ValueError("witness source not in article bibliography")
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
