"""D21-a: distinct 1979 catalog event for bounded spatial and temporal comparisons."""
import json
from pathlib import Path

from pipelines.article_catalog import iter_catalog
from pipelines.h3_growth import digest
from pipelines.stratigraphic_age import TEMPORAL_FIELDS
from pipelines.umluj_earthquake_witness import stage_event_report

DATA = Path(__file__).resolve().parents[1] / "data/discovery/red-sea-earthquake-1979.v1.json"


def report():
    raw = json.loads(DATA.read_bytes())
    if raw["format"] != "satac-red-sea-earthquake-1979-v1" or raw["publication_decision"] is not None:
        raise ValueError("unexpected record")
    e, g, t = raw["entity"], raw["geometry"], raw["temporal"]
    if (e["key"], e["kind"], raw["article"], raw["section"]) != ("earthquake-usgs-usp00010vz", "Event", "red_sea_rift", "من اليابسة إلى حوض بحري"):
        raise ValueError("unexpected identity or context")
    if raw["source"]["event_id"] != "usp00010vz" or raw["source"]["url"] != "https://earthquake.usgs.gov/earthquakes/eventpage/usp00010vz":
        raise ValueError("unexpected event source")
    if (g["role"], g["type"], g["coordinates"], g["uncertainty_m"]) != ("location", "Point", [36.499, 25.203], None):
        raise ValueError("unexpected reported point")
    if tuple(t[k] for k in TEMPORAL_FIELDS[:6]) != ("bounded", 1979, 1979, "bounded", 1979, 1979) or t["original_text"] != "1979-05-25 17:10:56 UTC":
        raise ValueError("unexpected event date")
    a = next(a for _, _, rows in iter_catalog() for a in rows if a["id"] == raw["article"])
    section, = [s for s in a["sections"] if s["title"] == raw["section"]]
    claim = {"subject": e["key"], "predicate": "NAME", "object": e["name"],
             "note": e["note"], "source": raw["source"], "locator": raw["source"]["locator"],
             "context_source": raw["context_source"], "context_article": raw["article"],
             "section": section["title"], "section_sha256": digest({"title": section["title"], "text": section["text"]}),
             "temporal": t, "geometry": g}
    return {"version": raw["format"], "entities": [{"key": e["key"], "kind": e["kind"]}],
            "claims": [claim], "identity_resolution": "not_assessed",
            "geometry_semantics": "reported_epicenter_point_only",
            "local_presence_asserted": False, "publication_decision": None}


def association_specs():
    c, = report()["claims"]
    return {c["context_article"]: ((c["subject"], "Event", digest(c), c["section"], c["section_sha256"]),)}


def stage(conn):
    return stage_event_report(conn, report())
