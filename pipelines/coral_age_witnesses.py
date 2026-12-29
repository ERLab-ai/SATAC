"""D21-d: source-scoped age results; no calendar conversion or inferred geometry."""
import json
from decimal import Decimal
from pathlib import Path

from pipelines.article_catalog import iter_catalog
from pipelines.h3_growth import digest
from pipelines.literary_epigraphic_entities import stage_report

DATA = Path(__file__).resolve().parents[1] / "data/discovery/coral-age-witnesses.v1.json"


def age_envelope(age):
    """Arithmetic envelope in source ka units, not a confidence interval or duration."""
    center = Decimal(age["central_ka"])
    delta = Decimal(age["reported_plus_minus_ka"])
    if not center.is_finite() or not delta.is_finite() or delta <= 0 or center <= delta:
        raise ValueError("invalid age")
    return [str(center-delta),str(center+delta)]


def report():
    raw = json.loads(DATA.read_bytes())
    if (raw["format"],raw["article"],raw["section"],raw["publication_decision"]) != (
            "satac-coral-age-witnesses-v1","raised_coral_terraces","التأريخ",None):
        raise ValueError("unexpected witness scope")
    sources = raw["sources"]
    if {k:v["doi"] for k,v in sources.items()} != {"study":"10.1016/j.margeo.2016.02.002","table":"10.1594/PANGAEA.871477"}:
        raise ValueError("unexpected source")
    a = next(a for _,_,rows in iter_catalog() for a in rows if a["id"]==raw["article"])
    section, = [s for s in a["sections"] if s["title"]==raw["section"]]
    entities,claims,ages = [],[],[]
    expected = [
        ("coral-age-manaa-2016-pooled","study","121.5","0.2","reported_plus_minus_unspecified_in_abstract","pooled_mean"),
        ("coral-age-pangaea-871477-haql-02","table","120.8","0.8","2_sigma","individual_open_system_model"),
        ("coral-age-pangaea-871477-duba-03","table","121.5","0.8","2_sigma","individual_open_system_model")]
    for e,exp in zip(raw["entities"],expected,strict=True):
        age=e["age"]
        if (e["key"],e["source"],age["central_ka"],age["reported_plus_minus_ka"],age["uncertainty"],age["scope"])!=exp or e["kind"]!="Concept":
            raise ValueError("unexpected age witness")
        if not e["locator"] or not e["note"]:
            raise ValueError("missing source context")
        entities.append({"key":e["key"],"kind":e["kind"]})
        claims.append({"subject":e["key"],"predicate":"NAME","object":e["name"],
            "source":sources[e["source"]],"locator":e["locator"],"note":e["note"],
            "context_article":raw["article"],"section":section["title"],
            "section_sha256":digest({"title":section["title"],"text":section["text"]}),"age_ka":age})
        ages.append({"subject":e["key"],"source_age":age,"arithmetic_envelope_ka":age_envelope(age)})
    return {"entities":entities,"claims":claims,"age_diagnostics":ages,
            "calendar_epoch_verified":False,"geometry_asserted":False,"temporal_extent_asserted":False,
            "identity_resolution":"not_assessed","publication_decision":None}


def association_specs():
    return {"raised_coral_terraces":tuple((c["subject"],"Concept",digest(c),c["section"],c["section_sha256"])
        for c in report()["claims"])}


def stage(conn):
    return stage_report(conn,report())


if __name__=="__main__":
    print(json.dumps(report(),ensure_ascii=False,indent=2))
