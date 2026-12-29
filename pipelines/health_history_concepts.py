"""D19-p: bounded health history concepts; staging only."""
import json
from pathlib import Path
from pipelines.article_catalog import iter_catalog
from pipelines.h3_growth import digest
from pipelines.literary_epigraphic_entities import stage_report

DATA = Path(__file__).resolve().parents[1] / "data/discovery/health-history-concepts.v1.json"


def report():
    raw = json.loads(DATA.read_bytes())
    if raw["format"] != "satac-health-history-concepts-v1" or raw["publication_decision"] is not None:
        raise ValueError("unexpected health history evidence format or publication decision")
    sources = raw["sources"]
    expected_urls = {
        "moh": "https://www.moh.gov.sa/en/ministry/about/pages/default.aspx",
        "medicine": "https://medicine.ksu.edu.sa/en/content/about-us",
        "pharmacy": "https://pharmacy.ksu.edu.sa/en/node/2939",
        "kamaran": "https://dergipark.org.tr/tr/pub/vakanuvis/article/1803714"
    }
    if {k: v["url"] for k, v in sources.items()} != expected_urls:
        raise ValueError("unexpected health history source")
    catalog = {a["id"]: a for _, _, rows in iter_catalog() for a in rows}
    entities = raw["entities"]
    if len({e["key"] for e in entities}) != len(entities):
        raise ValueError("duplicate health history concept")
    claims = []
    for e in entities:
        if set(e) != {"key", "kind", "name", "article", "section", "source", "locator", "note"}:
            raise ValueError("unexpected witness fields")
        if e["article"] not in {"saudi_health", "saudi_education", "hajj_maritime_quarantine"}:
            raise ValueError("unexpected article scope")
        if e["kind"] != "Concept" or not e["locator"] or not e["note"]:
            raise ValueError("invalid health history concept")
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
