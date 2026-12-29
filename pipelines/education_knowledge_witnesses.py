"""D19-o: bounded education and knowledge witnesses; staging only."""
import json
from pathlib import Path
from pipelines.article_catalog import iter_catalog
from pipelines.h3_growth import digest
from pipelines.literary_epigraphic_entities import stage_report

DATA = Path(__file__).resolve().parents[1] / "data/discovery/education-knowledge-witnesses.v1.json"


def report():
    raw = json.loads(DATA.read_bytes())
    if raw["format"] != "satac-education-knowledge-witnesses-v1" or raw["publication_decision"] is not None:
        raise ValueError("unexpected education knowledge evidence format or publication decision")
    sources = raw["sources"]
    expected_urls = {
        "dar": "https://saudipedia.com/%D9%85%D8%AF%D8%B1%D8%B3%D8%A9-%D8%AF%D8%A7%D8%B1-%D8%A7%D9%84%D8%AA%D9%88%D8%AD%D9%8A%D8%AF",
        "uqu": "https://uqu.edu.sa/colshria/App/About",
        "ksu": "https://chss.ksu.edu.sa/en/node/910",
        "kaust": "https://corelabs.kaust.edu.sa/labs/imaging-and-characterization-core-lab",
        "kairouan": "https://www.csmc.uni-hamburg.de/kairouan/manuscripts/manuscripts.html"
    }
    if {k: v["url"] for k, v in sources.items()} != expected_urls:
        raise ValueError("unexpected education knowledge source")
    catalog = {a["id"]: a for _, _, rows in iter_catalog() for a in rows}
    entities = raw["entities"]
    if len({e["key"] for e in entities}) != len(entities):
        raise ValueError("duplicate education knowledge witness")
    claims = []
    for e in entities:
        if set(e) != {"key", "kind", "name", "article", "section", "source", "locator", "note"}:
            raise ValueError("unexpected witness fields")
        if e["article"] not in {"dar_al_tawhid_school", "makkah_sharia_college", "king_saud_university", "kaust_research", "kairouan_city"}:
            raise ValueError("unexpected article scope")
        if e["kind"] not in {"Concept", "Work"} or not e["locator"] or not e["note"]:
            raise ValueError("invalid education knowledge witness")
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
