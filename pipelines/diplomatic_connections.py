"""D19-a: bounded Saudi diplomatic connection; no travel inference."""
import json
from pathlib import Path
from pipelines.article_catalog import iter_catalog
from pipelines.h3_domestic_discovery import EXTERNAL_MANIFEST
from pipelines.h3_growth import digest
from pipelines.literary_epigraphic_entities import stage_report
from pipelines.stratigraphic_age import TEMPORAL_FIELDS

DATA=Path(__file__).resolve().parents[1]/"data/discovery/diplomatic-connections.v1.json"


def report():
    raw=json.loads(DATA.read_bytes())
    if raw["format"]!="satac-diplomatic-connections-v1":
        raise ValueError("unexpected diplomatic record")
    run=next(r for r in json.loads(EXTERNAL_MANIFEST.read_bytes())["runs"]
             if r["seed_id"]=="san-francisco-diplomacy")
    if run["article_id"]!=raw["article"]:
        raise ValueError("external connection mismatch")
    article=next(a for _,_,rows in iter_catalog() for a in rows if a["id"]==raw["article"])
    section=next(s for s in article["sections"] if s["title"]==raw["section"])
    sources={**raw["sources"],"frus":run["sources"]["frus"]}
    kinds={e["key"]:e["kind"] for e in raw["entities"]}
    if len(kinds)!=len(raw["entities"]):
        raise ValueError("duplicate identity")
    claims=[{"subject":e["key"],"predicate":"NAME","object":e["name"],"source":sources[e["source"]],
             "note":e["note"],"context_article":raw["article"],"section":section["title"],
             "section_sha256":digest({"title":section["title"],"text":section["text"]})}
            for e in raw["entities"]]
    for row in raw["relations"]:
        if (kinds[row["subject"]],row["predicate"],kinds[row["object"]]) not in {
            ("Community","PARTICIPATED_IN","Event"),("Event","ATTESTED_BY","Work")}:
            raise ValueError("unexpected diplomatic relation")
        if row["predicate"]=="PARTICIPATED_IN":
            t=row["temporal"]
            if (t["start_kind"],t["start_low"],t["start_high"],t["end_kind"],t["end_low"],t["end_high"])!=("bounded",1945,1945,"bounded",1945,1945):
                raise ValueError("unexpected participation year")
        claims.append({**row,"source":sources[row["source"]]})
    return {"version":raw["format"],"entities":[{"key":k,"kind":v} for k,v in kinds.items()],
            "claims":claims,"identity_resolution":"not_assessed","geometry_asserted":False,
            "travel_asserted":False,"publication_decision":None}


def association_specs():
    r=report()
    kinds={e["key"]:e["kind"] for e in r["entities"]}
    return {"un":tuple((c["subject"],kinds[c["subject"]],digest(c),c["section"],c["section_sha256"])
                       for c in r["claims"] if c["predicate"]=="NAME")}


def stage(conn):
    from pipelines.import_genesis_places import uid
    r=report()
    c=next(c for c in r["claims"] if c["predicate"]=="PARTICIPATED_IN")
    cid=uid("literary-claim:"+c["subject"]+":"+c["predicate"]+":"+c["object"])
    vid=uid("literary-version:"+str(cid)+":"+digest(c))
    expected=tuple(c["temporal"][k] for k in TEMPORAL_FIELDS)
    select="SELECT "+",".join(TEMPORAL_FIELDS)+" FROM knowledge.temporal_extent WHERE version_id=%s"
    with conn.transaction():
        conn.execute("SELECT pg_advisory_xact_lock(716032)")
        conn.execute("SELECT pg_advisory_xact_lock(716034)")
        result=stage_report(conn,r)
        if str(vid) not in result["staged_versions"]:
            raise ValueError("participation version mismatch")
        actual=conn.execute(select,(vid,)).fetchone()
        if actual is None:
            if conn.execute("SELECT 1 FROM knowledge.release_member WHERE version_id=%s LIMIT 1",(vid,)).fetchone():
                raise ValueError("published participation lacks date; reconcile by successor")
            conn.execute("INSERT INTO knowledge.temporal_extent(version_id,"+",".join(TEMPORAL_FIELDS)+") VALUES("+",".join(["%s"]*11)+")",(vid,*expected))
            actual=conn.execute(select,(vid,)).fetchone()
        if actual!=expected:
            raise ValueError("participation temporal mismatch")
        if conn.execute("SELECT 1 FROM knowledge.geometry_attestation WHERE version_id=%s",(vid,)).fetchone():
            raise ValueError("unexpected participation geometry")
    return result
