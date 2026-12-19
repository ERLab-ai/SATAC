"""D19-g: bounded commodity exchange witnesses; staging only."""
import json
from pathlib import Path
from pipelines.article_catalog import iter_catalog
from pipelines.h3_growth import digest
from pipelines.literary_epigraphic_entities import stage_report

DATA = Path(__file__).resolve().parents[1] / "data/discovery/commodity-exchange-witnesses.v1.json"


def report():
    raw = json.loads(DATA.read_bytes())
    if raw["format"] != "satac-commodity-exchange-witnesses-v1" or raw["publication_decision"] is not None:
        raise ValueError("unexpected commodity evidence format or publication decision")
    sources = raw["sources"]
    expected_urls = {
        "coffee": "https://www.cambridge.org/core/books/abs/global-coffee-economy-in-africa-asia-and-latin-america-15001989/coffee-in-the-red-sea-area-from-the-sixteenth-to-the-nineteenth-century/8EDB621854C8AF5514BF39D6325171CE",
        "mocha": "https://www.cambridge.org/core/journals/law-and-history-review/article/lost-in-translation-extraterritoriality-subjecthood-and-subjectivity-in-the-angloyemeni-treaty-of-1821/74D6E4C686D80B853DCF6A2105FA8E83",
        "pearls": "https://qdl.qa/%D8%A7%D9%84%D8%B9%D8%B1%D8%A8%D9%8A%D8%A9/archive/81055/vdc_100037114036.0x00006f",
        "censer": "https://saudipedia.com/en/pre-bce-limestone-censer",
        "sirrayn": "https://saudigazette.com.sa/article/660736/saudi-arabia/heritage-commission-announces-excavation-results-of-saudi-chinese-mission-at-al-serrain-archaeological-site-during-2025"
    }
    if {k: v["url"] for k, v in sources.items()} != expected_urls:
        raise ValueError("unexpected commodity source")
    catalog = {a["id"]: a for _, _, rows in iter_catalog() for a in rows}
    entities = raw["entities"]
    if len({e["key"] for e in entities}) != len(entities):
        raise ValueError("duplicate commodity witness")
    claims = []
    for e in entities:
        if set(e) != {"key", "kind", "name", "article", "section", "source", "locator", "note"}:
            raise ValueError("unexpected witness fields")
        if e["article"] not in {"jeddah_market_streets", "gulf_pearling", "faw_intercultural_landscape", "sirrayn_harbour"}:
            raise ValueError("unexpected article scope")
        if e["kind"] not in {"Concept", "Artifact"} or not e["locator"] or not e["note"]:
            raise ValueError("invalid commodity witness")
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
