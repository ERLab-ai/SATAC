"""D21-c: recorded sediment sampling events from PANGAEA event metadata only."""
import json
from pathlib import Path

from pipelines.article_catalog import iter_catalog
from pipelines.h3_growth import digest
from pipelines.umluj_earthquake_witness import stage_event_report

DATA = Path(__file__).resolve().parents[1] / "data/discovery/al-wajh-sampling-events.v1.json"


def report():
    raw = json.loads(DATA.read_bytes())
    if (raw["format"], raw["article"], raw["section"], raw["source"]["doi"], raw["publication_decision"]) != (
        "satac-al-wajh-sampling-events-v1", "al_wajh_carbonate_lagoon", "المنهج", "10.1594/PANGAEA.940746", None):
        raise ValueError("unexpected metadata scope")
    events = raw["events"]
    if [(e["event_label"], e["coordinates"], e["elevation_m"]) for e in events] != [
        ("Al_Wajh_1", [36.718030,25.575843], -30),
        ("Al_Wajh_2", [36.725113,25.587413], -33),
        ("Al_Wajh_3", [36.732683,25.601883], -35)]:
        raise ValueError("unexpected event metadata")
    t = raw["temporal"]
    if tuple(t[k] for k in ("start_kind","start_low","start_high","end_kind","end_low","end_high")) != ("bounded",2019,2019,"bounded",2019,2019):
        raise ValueError("unexpected campaign year")
    article = next(a for _, _, rows in iter_catalog() for a in rows if a["id"] == raw["article"])
    section, = [s for s in article["sections"] if s["title"] == raw["section"]]
    entities, claims = [], []
    for i,e in enumerate(events,1):
        if (e["key"],e["kind"]) != (f"sampling-pangaea-940746-al-wajh-{i}","Event"):
            raise ValueError("unexpected event identity")
        entities.append({"key":e["key"],"kind":e["kind"]})
        claims.append({"subject":e["key"],"predicate":"NAME","object":e["name"],"note":e["note"],
            "source":raw["source"],"locator":f"Event(s): {e['event_label']}; elevation {e['elevation_m']} m; van Veen Grab; March 2019 campaign",
            "context_source":raw["context_source"],"context_article":raw["article"],
            "section":section["title"],"section_sha256":digest({"title":section["title"],"text":section["text"]}),
            "temporal":t,"geometry":{"role":"location","type":"Point","coordinates":e["coordinates"],
                "precision_label":"موضع حدث كما في البيانات الوصفية؛ عدم اليقين غير متاح",
                "derivation":f"PANGAEA.940746 Event(s) {e['event_label']}; lon/lat only; no inferred footprint",
                "uncertainty_m":None}})
    return {"entities":entities,"claims":claims,"geometry_semantics":"reported_sampling_event_point_only",
            "identity_resolution":"not_assessed","local_presence_asserted":False,"publication_decision":None}


def association_specs():
    return {"al_wajh_carbonate_lagoon":tuple((c["subject"],"Event",digest(c),c["section"],c["section_sha256"])
        for c in report()["claims"])}


def stage(conn):
    r = report()
    result = {"entities":{},"staged_versions":[],"publication_decision":None}
    with conn.transaction():
        for e,c in zip(r["entities"],r["claims"]):
            staged = stage_event_report(conn,{"entities":[e],"claims":[c]},point_id_prefix="sampling-event-point:")
            result["entities"].update(staged["entities"])
            result["staged_versions"].extend(staged["staged_versions"])
    return result
