"""D19-x: bounded ancient polity witnesses; staging only."""
import json
from pathlib import Path
from pipelines.article_catalog import iter_catalog
from pipelines.h3_growth import digest
from pipelines.literary_epigraphic_entities import stage_report

DATA = Path(__file__).resolve().parents[1] / "data/discovery/ancient-polity-witnesses.v1.json"


def report():
    raw = json.loads(DATA.read_bytes())
    if raw["format"] != "satac-ancient-polity-witnesses-v1" or raw["publication_decision"] is not None:
        raise ValueError("unexpected ancient polity format or publication decision")
    sources = raw["sources"]
    expected_urls = {
        "frahm": "https://www.academia.edu/34269158/_Assyria_and_the_Far_South_The_Arabian_Peninsula_and_the_Persian_Gulf_in_E_Frahm_ed_A_Companion_to_Assyria_Blackwell_Companions_to_the_Ancient_World_Hoboken_NJ_John_Wiley_2017_299_310",
        "queens": "https://researchportal.helsinki.fi/en/publications/the-queens-of-the-arabs-during-the-neo-assyrian-period-2/",
        "minaic": "https://www.degruyterbrill.com/document/doi/10.1515/mill-2023-0002/html",
        "bosra": "https://whc.unesco.org/en/list/22"
    }
    if {k: v["url"] for k, v in sources.items()} != expected_urls:
        raise ValueError("unexpected ancient polity source")
    catalog = {}
    bibliography = {}
    for filename, data, rows in iter_catalog():
        if filename == "ancient_polities.v1.json":
            for a in rows:
                catalog[a["id"]] = a
                bibliography[a["id"]] = {data["sources"][k][1] for k in a["sources"]}
    entities = raw["entities"]
    if len({e["key"] for e in entities}) != len(entities):
        raise ValueError("duplicate ancient polity witness")
    if len(entities) != 4 or len({e["article"] for e in entities}) != 4:
        raise ValueError("unexpected ancient polity inventory")
    claims = []
    for e in entities:
        if set(e) != {"key", "kind", "name", "article", "section", "source", "locator", "note"}:
            raise ValueError("unexpected witness fields")
        if e["article"] not in {"qedar_polity", "arabian_queens", "minaic_dedan", "bosra_city"}:
            raise ValueError("unexpected article scope")
        if e["kind"] != "Concept" or not e["locator"] or not e["note"]:
            raise ValueError("invalid ancient polity witness")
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
