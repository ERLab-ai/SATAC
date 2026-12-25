"""D21-e: attributed Sheybarah observations, criticism and a regional precedent."""
import json
from pathlib import Path
from pipelines.article_catalog import iter_catalog
from pipelines.h3_growth import digest
from pipelines.literary_epigraphic_entities import stage_report

DATA = Path(__file__).resolve().parents[1] / "data/discovery/sheybarah-witnesses.v1.json"


def report():
    raw = json.loads(DATA.read_bytes())
    if (raw["format"],raw["article"],raw["publication_decision"]) != (
            "satac-sheybarah-witnesses-v1","sheybarah_stromatolites",None):
        raise ValueError("unexpected witness scope")
    sources=raw["sources"]
    if (sources["study"]["doi"],sources["comment"]["doi_reported"],sources["precedent"]["doi"]) != (
            "10.1130/G51793.1","10.1130/G53133C.1","10.1111/sed.12783"):
        raise ValueError("unexpected source")
    if sources["comment"]["status"]!="author_uploaded_comment_publication_unverified":
        raise ValueError("comment status not established")
    article=next(a for _,_,rows in iter_catalog() for a in rows if a["id"]==raw["article"])
    expected=[
        ("sheybarah-vahrenkamp-2024-field-observation","السياق","study","reported_observation"),
        ("sheybarah-landing-bowser-2025-fabric-comment","البنية","comment","attributed_interpretation"),
        ("sheybarah-paul-2021-regional-precedent","الدلالة","precedent","regional_precedent")]
    entities,claims=[],[]
    for e,exp in zip(raw["entities"],expected,strict=True):
        if (e["key"],e["section"],e["source"],e["scope"])!=exp or e["kind"]!="Concept":
            raise ValueError("unexpected witness identity")
        if not e["locator"] or not e["note"]:
            raise ValueError("missing locator or attribution")
        section,=[s for s in article["sections"] if s["title"]==e["section"]]
        entities.append({"key":e["key"],"kind":e["kind"]})
        claims.append({"subject":e["key"],"predicate":"NAME","object":e["name"],
            "source":sources[e["source"]],"locator":e["locator"],"note":e["note"],
            "context_article":raw["article"],"section":section["title"],
            "section_sha256":digest({"title":section["title"],"text":section["text"]}),"scope":e["scope"]})
    return {"entities":entities,"claims":claims,"formal_conflict_asserted":False,
            "reply_verified":False,"geometry_asserted":False,"temporal_extent_asserted":False,
            "identity_resolution":"not_assessed","publication_decision":None}


def association_specs():
    return {"sheybarah_stromatolites":tuple((c["subject"],"Concept",digest(c),c["section"],c["section_sha256"])
        for c in report()["claims"])}


def stage(conn):
    return stage_report(conn,report())
