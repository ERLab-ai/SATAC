"""D20-d: one catalogued seismic event, with a source-reported epicenter and year."""
import json
from pathlib import Path

from pipelines.article_catalog import iter_catalog
from pipelines.h3_growth import digest
from pipelines.literary_epigraphic_entities import stage_report
from pipelines.stratigraphic_age import TEMPORAL_FIELDS

DATA = Path(__file__).resolve().parents[1] / "data/discovery/umluj-earthquake-witness.v1.json"


def report():
    raw = json.loads(DATA.read_bytes())
    if raw["format"] != "satac-umlju-earthquake-witness-v1" or raw["publication_decision"] is not None:
        raise ValueError("unexpected record")
    e, g, t = raw["entity"], raw["geometry"], raw["temporal"]
    if (e["key"], e["kind"], raw["article"], raw["section"]) != ("earthquake-usgs-usp000gxa6", "Event", "red_sea_rift", "الحرات على الحافة العربية"):
        raise ValueError("unexpected identity or context")
    if raw["source"]["event_id"] != "usp000gxa6" or raw["source"]["url"] != "https://earthquake.usgs.gov/earthquakes/eventpage/usp000gxa6":
        raise ValueError("unexpected event source")
    if (g["role"], g["type"], g["coordinates"], g["uncertainty_m"]) != ("location", "Point", [37.768, 25.207], None):
        raise ValueError("unexpected reported point")
    if tuple(t[k] for k in TEMPORAL_FIELDS[:6]) != ("bounded", 2009, 2009, "bounded", 2009, 2009) or t["original_text"] != "2009-05-19 06:38:32 UTC":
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


def stage_event_report(conn, r, *, point_id_prefix="earthquake-point:"):
    """Attach a validated catalog event's point/time and scoped context; replay safely."""
    from pipelines.import_genesis_places import uid
    c, = r["claims"]
    cid = uid("literary-claim:" + c["subject"] + ":NAME:ar")
    vid = uid("literary-version:" + str(cid) + ":" + digest(c))
    t = tuple(c["temporal"][k] for k in TEMPORAL_FIELDS)
    g = c["geometry"]
    expected = (g["role"], *g["coordinates"], g["precision_label"], g["derivation"], None, False)
    gid = uid(point_id_prefix + str(vid))
    tq = "SELECT " + ",".join(TEMPORAL_FIELDS) + " FROM knowledge.temporal_extent WHERE version_id=%s"
    gq = """SELECT role,public.ST_X(geom),public.ST_Y(geom),precision_label,derivation,uncertainty_m,restricted
            FROM knowledge.geometry_attestation WHERE version_id=%s ORDER BY id"""
    with conn.transaction():
        conn.execute("SELECT pg_advisory_xact_lock(716032)")
        conn.execute("SELECT pg_advisory_xact_lock(716034)")
        result = stage_report(conn, r)
        if result["staged_versions"] != [str(vid)]:
            raise ValueError("version mismatch")
        published = conn.execute("SELECT 1 FROM knowledge.release_member WHERE version_id=%s LIMIT 1", (vid,)).fetchone()
        if conn.execute(tq, (vid,)).fetchone() is None:
            if published:
                raise ValueError("published event requires successor")
            conn.execute("INSERT INTO knowledge.temporal_extent(version_id," + ",".join(TEMPORAL_FIELDS) + ") VALUES(" + ",".join(["%s"]*11) + ")", (vid, *t))
        if conn.execute(tq, (vid,)).fetchone() != t:
            raise ValueError("temporal mismatch")
        if not conn.execute(gq, (vid,)).fetchall():
            if published:
                raise ValueError("published point requires successor")
            conn.execute("""INSERT INTO knowledge.geometry_attestation(id,version_id,role,geom,precision_label,derivation)
                            VALUES(%s,%s,%s,public.ST_SetSRID(public.ST_MakePoint(%s,%s),4326),%s,%s)""",
                         (gid, vid, *expected[:5]))
        if conn.execute(gq, (vid,)).fetchall() != [expected]:
            raise ValueError("point mismatch")
        source = c["context_source"]
        sid = uid("article-enrichment-source:" + digest(source))
        eid = uid("literary-evidence:" + str(vid) + ":" + str(sid))
        evidence = (vid, sid, source["locator"], "context")
        q = "SELECT version_id,source_version_id,locator,stance FROM knowledge.evidence WHERE id=%s"
        if conn.execute(q, (eid,)).fetchone() is None:
            if published:
                raise ValueError("published context requires successor")
            conn.execute("INSERT INTO knowledge.source_version(id,title) VALUES(%s,%s) ON CONFLICT DO NOTHING", (sid, source["title"]))
            conn.execute("INSERT INTO knowledge.evidence(id,version_id,source_version_id,locator,stance) VALUES(%s,%s,%s,%s,%s)", (eid, *evidence))
        if conn.execute("SELECT title FROM knowledge.source_version WHERE id=%s", (sid,)).fetchone() != (source["title"],) or conn.execute(q, (eid,)).fetchone() != evidence:
            raise ValueError("context mismatch")
    return result
