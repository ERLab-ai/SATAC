"""D19-l: bounded mining and metallurgy concepts; staging only."""
import json
from pathlib import Path
from pipelines.article_catalog import iter_catalog
from pipelines.h3_growth import digest
from pipelines.literary_epigraphic_entities import stage_report

DATA = Path(__file__).resolve().parents[1] / "data/discovery/mining-metallurgy-concepts.v1.json"


def report():
    raw = json.loads(DATA.read_bytes())
    if raw["format"] != "satac-mining-metallurgy-concepts-v1" or raw["publication_decision"] is not None:
        raise ValueError("unexpected mining metallurgy evidence format or publication decision")
    sources = raw["sources"]
    expected_urls = {
        "mahd": "https://www.usgs.gov/publications/ore-controls-mahd-adh-dhahab-gold-mine-kingdom-saudi-arabia",
        "asham": "https://saudipedia.com/en/asham-village",
        "sayid": "https://www.mdpi.com/2076-3263/16/11/437",
        "salhtech": "https://onlinelibrary.wiley.com/doi/abs/10.1111/arcm.70015",
        "salhorg": "https://pam-journal.pl/issues/34-vol-34-issue-1-regular-issue/beyond-the-major-sites-rethinking-small-scale-copper-production-in-ancient-oman-a-preliminary-report-on-the-archaeometallurgical-survey-of-the-salh-site-ad-dhahirah-governorate-northern-oman"
    }
    if {k: v["url"] for k, v in sources.items()} != expected_urls:
        raise ValueError("unexpected mining metallurgy source")
    catalog = {a["id"]: a for _, _, rows in iter_catalog() for a in rows}
    entities = raw["entities"]
    if len({e["key"] for e in entities}) != len(entities):
        raise ValueError("duplicate mining metallurgy concept")
    claims = []
    for e in entities:
        if set(e) != {"key", "kind", "name", "article", "section", "source", "locator", "note"}:
            raise ValueError("unexpected witness fields")
        if e["article"] not in {"mahd_gold_geology", "asham_mining", "jabal_sayid_sulfides", "magan_copper"}:
            raise ValueError("unexpected article scope")
        if e["kind"] != "Concept" or not e["locator"] or not e["note"]:
            raise ValueError("invalid mining metallurgy concept")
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
