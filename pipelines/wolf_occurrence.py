"""D17-c: source-specific reported occurrence, not an inferred distribution."""
import json
from pathlib import Path
from pipelines.h3_domestic_discovery import MANIFESTS
from pipelines.h3_growth import digest
from pipelines.literary_epigraphic_entities import stage_report
from pipelines.wolf_taxonomy import report as taxonomy_report

DATA=Path(__file__).resolve().parents[1]/"data/discovery/wolf-occurrence.v1.json"


def report():
    raw=json.loads(DATA.read_text(encoding="utf-8"))
    if raw["format"]!="satac-wolf-occurrence-v1" or raw["geometry_imported"] is not False:
        raise ValueError("unexpected recorded occurrence")
    run=next(r for path in MANIFESTS for r in json.loads(path.read_bytes())["runs"]
             if r["seed_id"]==raw["source_seed"])
    source=run["sources"][raw["source_key"]]
    if source["doi"]!=raw["doi"] or raw["subject"] not in taxonomy_report()["rank_basis"]:
        raise ValueError("recorded source or taxon mismatch")
    place=raw["place"]
    occurrence=raw["occurrence"]
    t=occurrence["temporal"]
    if t["year"]!=2025 or t["calendar"]!="gregorian":
        raise ValueError("unexpected annual occurrence bucket")
    claims=[
        {"subject":place["key"],"predicate":"NAME","object":place["name"],"note":place["note"],
         "source":source,"locator":occurrence["locator"]},
        {"subject":raw["subject"],"predicate":"TAXON_RECORDED_IN","object":place["key"],"note":occurrence["note"],
         "source":source,"locator":occurrence["locator"],"temporal":t}
    ]
    return {"version":raw["format"],"entities":[{"key":raw["subject"],"kind":"Taxon"},{"key":place["key"],"kind":"Place"}],
            "claims":claims,"full_text":raw["full_text"],"identity_resolution":"not_assessed",
            "local_presence_asserted":True,"presence_semantics":"reported_incident_within_study_period",
            "geometry_imported":False,"distribution_asserted":False,"publication_decision":None}


def stage(conn):
    from pipelines.import_genesis_places import uid
    r=report()
    c=r["claims"][1]
    subject=uid("literary-entity:"+c["subject"])
    cid=uid("literary-claim:"+c["subject"]+":"+c["predicate"]+":"+c["object"])
    vid=uid("literary-version:"+str(cid)+":"+digest(c))
    t=c["temporal"]
    expected=("bounded",t["year"],t["year"],"bounded",t["year"],t["year"],
              t["original_text"],t["calendar"],t["precision_label"],t["normalization_method"])
    with conn.transaction():
        conn.execute("SELECT pg_advisory_xact_lock(716032)")
        conn.execute("SELECT pg_advisory_xact_lock(716034)")
        if conn.execute("SELECT kind FROM knowledge.entity WHERE id=%s",(subject,)).fetchone()!=("Taxon",):
            raise ValueError("stage taxon identity first")
        staged=stage_report(conn,r)
        if str(vid) not in staged["staged_versions"]:
            raise ValueError("occurrence version mismatch")
        actual=conn.execute("""SELECT start_kind,start_low,start_high,end_kind,end_low,end_high,
            original_text,calendar,precision_label,normalization_method FROM knowledge.temporal_extent
            WHERE version_id=%s""",(vid,)).fetchone()
        if actual is None:
            if conn.execute("SELECT 1 FROM knowledge.release_member WHERE version_id=%s LIMIT 1",(vid,)).fetchone():
                raise ValueError("published occurrence lacks temporal extent; reconcile by successor")
            conn.execute("""INSERT INTO knowledge.temporal_extent(version_id,start_kind,start_low,start_high,
                end_kind,end_low,end_high,original_text,calendar,precision_label,normalization_method)
                VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",(vid,*expected))
            actual=conn.execute("""SELECT start_kind,start_low,start_high,end_kind,end_low,end_high,
                original_text,calendar,precision_label,normalization_method FROM knowledge.temporal_extent
                WHERE version_id=%s""",(vid,)).fetchone()
        if actual!=expected:
            raise ValueError("occurrence temporal extent mismatch")
        if conn.execute("SELECT 1 FROM knowledge.geometry_attestation WHERE version_id=%s",(vid,)).fetchone():
            raise ValueError("unexpected occurrence geometry")
    return staged
