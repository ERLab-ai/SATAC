"""D19-w: bounded ancient civilization witnesses; staging only."""
import json
from pathlib import Path
from pipelines.article_catalog import iter_catalog
from pipelines.h3_growth import digest
from pipelines.literary_epigraphic_entities import stage_report

DATA = Path(__file__).resolve().parents[1] / "data/discovery/ancient-civilization-witnesses.v1.json"


def report():
    raw = json.loads(DATA.read_bytes())
    if raw["format"] != "satac-ancient-civilization-witnesses-v1" or raw["publication_decision"] is not None:
        raise ValueError("unexpected ancient civilization format or publication decision")
    sources = raw["sources"]
    expected_urls = {
        "ociana": "https://ociana.osu.edu/scripts_north_arabian",
        "hegra": "https://whc.unesco.org/en/list/1293/",
        "thaj": "https://saudipedia.com/en/thaj-historical-city",
        "najran": "https://saudipedia.com/en/al-okhdood-archaeological-city"
    }
    if {k: v["url"] for k, v in sources.items()} != expected_urls:
        raise ValueError("unexpected ancient civilization source")
    catalog = {a["id"]: a for _, _, rows in iter_catalog() for a in rows}
    entities = raw["entities"]
    if len({e["key"] for e in entities}) != len(entities):
        raise ValueError("duplicate ancient civilization witness")
    if len(entities) != 4 or len({e["article"] for e in entities}) != 4:
        raise ValueError("unexpected ancient civilization inventory")
    claims = []
    for e in entities:
        if set(e) != {"key", "kind", "name", "article", "section", "source", "locator", "note"}:
            raise ValueError("unexpected witness fields")
        if e["article"] not in {"dadanitic_writing", "nabataean_kingdom", "thaj_city", "najran_ukhdud"}:
            raise ValueError("unexpected article scope")
        if e["kind"] != "Concept" or not e["locator"] or not e["note"]:
            raise ValueError("invalid ancient civilization witness")
        if e["source"] not in sources or not any(
            sources[e["source"]]["url"] == v[1] for _, data, rows in iter_catalog()
            for a in rows if a["id"] == e["article"] for k in a["sources"] for v in [data["sources"][k]]
        ):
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
