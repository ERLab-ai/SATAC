"""D19-e: source-scoped historical maritime witnesses; staging only."""
import json
from pathlib import Path
from pipelines.article_catalog import iter_catalog
from pipelines.h3_growth import digest
from pipelines.literary_epigraphic_entities import stage_report

DATA = Path(__file__).resolve().parents[1] / "data/discovery/maritime-historical-witnesses.v1.json"


def report():
    raw = json.loads(DATA.read_bytes())
    if raw["format"] != "satac-maritime-historical-witnesses-v1":
        raise ValueError("unexpected maritime witnesses format")
    sources = raw["sources"]
    expected_urls = {
        "rutter": "https://rutter-project.org/wp-content/uploads/2024/01/R_TN_Arab_Navigation-v51-1-1.pdf",
        "chart": "https://searcharchives.bl.uk/catalog/041-002753239",
        "report": "https://www.qdl.qa/en/archive/81055/vdc_100036362871.0x00002c",
    }
    if {k: v["url"] for k, v in sources.items()} != expected_urls:
        raise ValueError("unexpected maritime witness sources")
    catalog = {a["id"]: a for _, _, rows in iter_catalog() for a in rows}
    entities = raw["entities"]
    if len({e["key"] for e in entities}) != len(entities):
        raise ValueError("duplicate maritime witness")
    claims = []
    for e in entities:
        if e["article"] not in {"jeddah", "ocean", "ibn_majid_navigation"}:
            raise ValueError("unexpected maritime witness scope")
        if e["kind"] not in {"Work", "Manuscript", "Artifact"} or not e["locator"]:
            raise ValueError("invalid maritime witness")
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
