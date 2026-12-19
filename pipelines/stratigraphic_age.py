"""D18-b: a lithostratigraphic identity and a scoped age assignment.

The reference calibration is not a measured age of the whole formation.
"""
import json
from decimal import Decimal, ROUND_CEILING, ROUND_FLOOR
from pathlib import Path
from pipelines.h3_domestic_discovery import MANIFESTS
from pipelines.h3_growth import digest
from pipelines.literary_epigraphic_entities import stage_report

DATA=Path(__file__).resolve().parents[1]/"data/discovery/stratigraphic-age.v1.json"
TEMPORAL_FIELDS=("start_kind","start_low","start_high","end_kind","end_low","end_high",
                 "original_text","calendar","precision_label","normalization_method")


def report():
    raw=json.loads(DATA.read_text(encoding="utf-8"))
    if raw["format"]!="satac-stratigraphic-age-v1":
        raise ValueError("unexpected stratigraphic record")
    run=next(r for path in MANIFESTS for r in json.loads(path.read_bytes())["runs"]
             if r["seed_id"]==raw["seed"])
    section=next(s for s in run["sections"] if s["title"]==raw["section"])
    sources={"stratigraphy":run["sources"]["stratigraphy"],"ics":raw["calibration"]}
    age=raw["age_ma"]
    # Ma is a geological age calibration, not a precise civil-calendar date.
    # Outward million-year rounding leaves room for the small modern epoch offset.
    older=Decimal(str(age["older"]["central"]))+Decimal(str(age["older"]["uncertainty"]))
    younger=Decimal(str(age["younger"]["central"]))-Decimal(str(age["younger"]["uncertainty"]))
    lo=int((-older).to_integral_value(rounding=ROUND_FLOOR))*1000000
    hi=int((-younger).to_integral_value(rounding=ROUND_CEILING))*1000000
    t=raw["temporal"]
    if not lo<hi or (t["start_kind"],t["start_low"],t["start_high"],t["end_kind"],t["end_low"],t["end_high"])!=("bounded",lo,hi,"bounded",lo,hi):
        raise ValueError("calibration envelope mismatch")
    entities=[{"key":e["key"],"kind":e["kind"]} for e in raw["entities"]]
    if [e["kind"] for e in entities]!=["RockUnit","Concept"]:
        raise ValueError("invalid stratigraphic identities")
    claims=[{"subject":e["key"],"predicate":"NAME","object":e["name"],"note":e["note"],
             "source":sources[e["source"]],"context_article":run["article_id"],"section":section["title"],
             "section_sha256":digest({"title":section["title"],"text":section["text"]})}
            for e in raw["entities"]]
    rel=raw["relation"]
    if (rel["subject"],rel["predicate"],rel["object"])!=(entities[0]["key"],"DEPOSITION_AGE",entities[1]["key"]):
        raise ValueError("invalid age assignment")
    claims.append({**rel,"source":sources["stratigraphy"],"temporal":t,
                   "calibration_source":sources["ics"],"age_ma":age})
    return {"version":raw["format"],"entities":entities,"claims":claims,
            "identity_resolution":"not_assessed","geometry_asserted":False,
            "age_semantics":"studied_strata_age_window_not_formation_duration",
            "publication_decision":None}


def association_specs():
    r=report()
    kinds={e["key"]:e["kind"] for e in r["entities"]}
    return {"jurassic_tuwaiq_fossils":tuple((c["subject"],kinds[c["subject"]],digest(c),
            c["section"],c["section_sha256"]) for c in r["claims"] if c["predicate"]=="NAME")}


def stage(conn):
    return stage_age_report(conn,report())


def stage_age_report(conn,r):
    """Replay dated geological edges atomically, preserving original claim IDs."""
    from pipelines.import_genesis_places import uid
    select="SELECT "+",".join(TEMPORAL_FIELDS)+" FROM knowledge.temporal_extent WHERE version_id=%s"
    with conn.transaction():
        conn.execute("SELECT pg_advisory_xact_lock(716032)")
        conn.execute("SELECT pg_advisory_xact_lock(716034)")
        result=stage_report(conn,r)
        for c in r["claims"]:
            if c["predicate"]!="DEPOSITION_AGE":
                continue
            cid=uid("literary-claim:"+c["subject"]+":"+c["predicate"]+":"+c["object"])
            vid=uid("literary-version:"+str(cid)+":"+digest(c))
            expected=tuple(c["temporal"][k] for k in TEMPORAL_FIELDS)
            if str(vid) not in result["staged_versions"]:
                raise ValueError("age version mismatch")
            published=conn.execute("SELECT 1 FROM knowledge.release_member WHERE version_id=%s LIMIT 1",(vid,)).fetchone()
            actual=conn.execute(select,(vid,)).fetchone()
            if actual is None:
                if published:
                    raise ValueError("published age lacks calibration; reconcile by successor")
                conn.execute("INSERT INTO knowledge.temporal_extent(version_id,"+",".join(TEMPORAL_FIELDS)+") VALUES("+",".join(["%s"]*11)+")",(vid,*expected))
                actual=conn.execute(select,(vid,)).fetchone()
            if actual!=expected:
                raise ValueError("age temporal extent mismatch")
            # The chart source was staged by the age-concept NAME claim. Attach it
            # separately as calibration context, not proof of the local rock age.
            source=c["calibration_source"]
            sid=uid("article-enrichment-source:"+digest(source))
            eid=uid("literary-evidence:"+str(vid)+":"+str(sid))
            evidence=(vid,sid,source["locator"],"context")
            q="SELECT version_id,source_version_id,locator,stance FROM knowledge.evidence WHERE id=%s"
            if conn.execute(q,(eid,)).fetchone() is None:
                if published:
                    raise ValueError("published age lacks calibration evidence; reconcile by successor")
                conn.execute("INSERT INTO knowledge.evidence(id,version_id,source_version_id,locator,stance) VALUES(%s,%s,%s,%s,%s)",(eid,*evidence))
            if conn.execute(q,(eid,)).fetchone()!=evidence:
                raise ValueError("calibration evidence mismatch")
            if conn.execute("SELECT 1 FROM knowledge.geometry_attestation WHERE version_id=%s",(vid,)).fetchone():
                raise ValueError("unexpected age geometry")
    return result
