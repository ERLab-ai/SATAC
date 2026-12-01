"""Operator-only pinned regional staging, release proposal and authorized publish.

The public API never imports this module. Source artifacts are supplied offline.
Each stage batch commits independently and can be replayed; publication is atomic.
"""
import hashlib
import json
from pathlib import Path
import sys
from uuid import UUID

from pipelines.geonames_bulk_map import COUNTRIES, read_country
from pipelines.import_geonames_natural import load as load_initial, stage as stage_initial, CODES, PRECISION
from pipelines.stage_geonames_bulk import MAX_BATCH, build_plan, stage, uid

MANIFEST=Path(__file__).resolve().parents[1]/"data/discovery/geonames-regional-pinned.v1.json"
FORMAT="satac-geonames-release-proposal-v1"


def load_snapshot(root):
    raw=MANIFEST.read_bytes()
    manifest=json.loads(raw)
    if manifest["format"]!="satac-geonames-pinned-region-v1" or set(manifest["archives"])!=set(COUNTRIES):
        raise ValueError("invalid pinned source manifest")
    initial,initial_sha=load_initial()
    known={r["id"] for r in initial["records"]}
    seen=set()
    plans=[]
    expected={}
    def add(source_id,source_title,source_sha,locator,n,entity):
        vid=UUID(n["version_id"])
        if vid in expected:
            raise ValueError("duplicate staged version")
        expected[vid]={"claim_id":n["claim_id"],"subject_id":entity,"predicate":"NAME",
            "object_text":n["name"],"language":n["lang"],"scientific_note":n["scientific_note"],
            "source_id":str(source_id),"source_title":source_title,"source_sha":source_sha,
            "locator":locator,"geometry":n["geometry"]}
    for r in initial["records"]:
        ident=str(r["id"])
        for lang,name in (("ar",r["name_ar"]),("en",r["name_source"])):
            note=CODES[r["feature_code"]]+"؛ "+PRECISION
            if lang=="ar" and r["arabic_name_status"]=="transliterated":
                note+="؛ الاسم العربي نقل تحريري يحتاج تحققًا"
            add(uid("geonames-natural-source:"+initial_sha+":"+ident),
                "GeoNames — "+r["name_source"]+" (CC BY 4.0; adapted by SATAC)",initial_sha,
                r["source_url"]+" | GeoNames CC BY 4.0 | "+initial["retrieved_date"],
                {"version_id":str(uid("geonames-name-version:"+ident+":"+lang+":"+initial_sha)),
                 "claim_id":str(uid("geonames-name:"+ident+":"+lang)),"lang":lang,"name":name,
                 "scientific_note":note,"geometry":[r["lon"],r["lat"]] if lang=="ar" else None},
                str(uid("geonames-place:"+ident)))
    for country in COUNTRIES:
        pin=manifest["archives"][country]
        rows,source=read_country(Path(root)/(country+".zip"),country)
        if source["archive_sha256"]!=pin["sha256"] or len(rows)!=pin["records"]:
            raise ValueError("pinned archive changed: "+country)
        ids={r["source_id"] for r in rows}
        if seen & ids:
            raise ValueError("duplicate source IDs across countries")
        seen.update(ids)
        eligible=[r for r in rows if r["source_id"] not in known]
        after=0
        for i in range(0,len(eligible),MAX_BATCH):
            chunk=eligible[i:i+MAX_BATCH]
            plan=build_plan(chunk,source,after,len(eligible)-i-len(chunk))
            if plan["entities"]!=len(chunk):
                raise ValueError("pinned source contains deferred names")
            plans.append(plan)
            after=chunk[-1]["source_id"]
            for r in plan["records"]:
                for n in r["names"]:
                    add(uid("geonames-country-source:"+pin["sha256"]),
                        "GeoNames — "+country+" country snapshot (CC BY 4.0; adapted by SATAC)",
                        pin["sha256"],r["source_url"]+" | source line "+str(r["source_line"])+" | GeoNames CC BY 4.0",
                        n,r["entity_id"])
    if not known<=seen or len(seen)!=manifest["records"] or len(expected)!=manifest["name_versions"]:
        raise ValueError("pinned inventory mismatch")
    if len({r["claim_id"] for r in expected.values()})!=len(expected):
        raise ValueError("duplicate claim identity")
    return {"manifest_sha256":hashlib.sha256(raw).hexdigest(),"initial_sha256":initial_sha,
            "records":len(seen),"plans":plans,"expected":expected}


def stage_snapshot(conn,snapshot):
    conn.autocommit=True
    found=set(stage_initial(conn))
    for plan in snapshot["plans"]:
        ids={UUID(x) for x in stage(conn,plan)}
        if found & ids:
            raise ValueError("duplicate version returned by importer")
        found.update(ids)
    if found!=set(snapshot["expected"]):
        raise ValueError("staged version inventory differs")
    return {"records":snapshot["records"],"name_versions":len(found),
            "batches":len(snapshot["plans"]),"source_manifest_sha256":snapshot["manifest_sha256"],
            "publication_decision":None}


def validate_staged(conn,snapshot):
    expected=snapshot["expected"]
    ids=sorted(expected)
    sources={UUID(e["source_id"]):(e["source_title"],e["source_sha"]) for e in expected.values()}
    actual_sources=conn.execute("SELECT id,title,content_sha256,restricted FROM knowledge.source_version WHERE id=ANY(%s::uuid[])",(list(sources),)).fetchall()
    if {row[0]:row[1:] for row in actual_sources}!={k:(*v,False) for k,v in sources.items()}:
        raise ValueError("staged source metadata differs")
    for offset in range(0,len(ids),1000):
        chunk=ids[offset:offset+1000]
        rows=conn.execute("""SELECT v.id,v.synthetic,v.restricted,knowledge.project(v.id)
            FROM knowledge.claim_version v WHERE v.id=ANY(%s::uuid[])""",(chunk,)).fetchall()
        if len(rows)!=len(chunk):
            raise ValueError("missing staged geographic versions")
        for vid,synthetic,restricted,p in rows:
            e=expected[vid]
            fields=("claim_id","subject_id","predicate","object_text","language","scientific_note")
            if synthetic or restricted or any(p.get(k)!=e[k] for k in fields) or p.get("temporal") is not None:
                raise ValueError("staged claim differs: "+str(vid))
            refs=p.get("references") or []
            if len(refs)!=1 or any(refs[0].get(k)!=v for k,v in
                {"source_version_id":e["source_id"],"title":e["source_title"],"locator":e["locator"],"stance":"context"}.items()):
                raise ValueError("staged evidence differs: "+str(vid))
            geom=p.get("geometries") or []
            if e["geometry"] is None:
                if geom:
                    raise ValueError("unexpected geographic geometry")
            elif (len(geom)!=1 or geom[0].get("role")!="location" or geom[0].get("precision")!=PRECISION
                  or geom[0].get("geometry")!={"type":"Point","coordinates":e["geometry"]}):
                raise ValueError("staged point differs: "+str(vid))
    if conn.execute("""SELECT 1 FROM knowledge.claim_review_state
        WHERE version_id=ANY(%s::uuid[]) AND verification_status='known_incorrect' LIMIT 1""",(ids,)).fetchone():
        raise ValueError("known-incorrect geographic version")
    return ids


def proposal(conn,expected_current,snapshot):
    if conn.execute("SELECT release_id FROM knowledge.current_release").fetchone()!=(expected_current,):
        raise ValueError("active release changed")
    if conn.execute("SELECT knowledge.verify_release(%s)",(expected_current,)).fetchone()!=(True,):
        raise ValueError("active release manifest invalid")
    additions=validate_staged(conn,snapshot)
    if conn.execute("SELECT 1 FROM knowledge.release_member WHERE version_id=ANY(%s::uuid[]) LIMIT 1",(additions,)).fetchone():
        raise ValueError("geographic versions already published; use existing release or reconcile")
    claims=[e["claim_id"] for e in snapshot["expected"].values()]
    if conn.execute("""SELECT 1 FROM knowledge.release_member WHERE release_id=%s
          AND payload->>'claim_id'=ANY(%s::text[]) LIMIT 1""",(expected_current,claims)).fetchone():
        raise ValueError("active release already contains a planned geographic claim")
    members=[r[0] for r in conn.execute("SELECT version_id FROM knowledge.release_member WHERE release_id=%s ORDER BY version_id",(expected_current,))]
    ids=sorted(members+additions)
    if len(ids)!=len(set(ids)):
        raise ValueError("duplicate member")
    projection=conn.execute("""SELECT encode(public.digest(convert_to(
        jsonb_agg(coalesce(m.payload,knowledge.project(x)) ORDER BY x)::text,'UTF8'),'sha256'),'hex')
        FROM unnest(%s::uuid[]) x LEFT JOIN knowledge.release_member m
          ON m.version_id=x AND m.release_id=%s""",(ids,expected_current)).fetchone()[0]
    if not projection:
        raise ValueError("empty projection")
    return {"format":FORMAT,"expected_current":str(expected_current),
            "source_manifest_sha256":snapshot["manifest_sha256"],"initial_sha256":snapshot["initial_sha256"],
            "added_records":snapshot["records"],"added_name_versions":len(additions),"carried_members":len(members),
            "total_members":len(ids),"membership_sha256":hashlib.sha256(json.dumps([str(v) for v in ids],separators=(",",":")).encode()).hexdigest(),
            "projection_sha256":projection},ids


def prepare(conn,expected_current,snapshot):
    with conn.transaction():
        conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        return proposal(conn,expected_current,snapshot)[0]


def publish(conn,expected_current,release,snapshot,raw,approved_sha):
    if len(raw)>100_000 or hashlib.sha256(raw).hexdigest()!=approved_sha:
        raise ValueError("proposal digest mismatch")
    supplied=json.loads(raw)
    if supplied.get("format")!=FORMAT or supplied.get("expected_current")!=str(expected_current):
        raise ValueError("invalid proposal basis")
    conn.autocommit=True
    conn.execute("SELECT pg_advisory_lock(716032)")
    try:
        with conn.transaction():
            conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
            conn.execute("SELECT pg_advisory_xact_lock(716034)")
            actual,ids=proposal(conn,expected_current,snapshot)
            if supplied!=actual:
                raise ValueError("proposal no longer matches staged content or active snapshot")
            conn.execute("SET LOCAL ROLE satac_publisher")
            result=conn.execute("SELECT knowledge.publish(%s,%s)",(release,ids)).fetchone()[0]
            if result!=actual["projection_sha256"] or conn.execute("SELECT knowledge.verify_release(%s)",(release,)).fetchone()!=(True,):
                raise RuntimeError("publication digest mismatch")
            return {"release_id":str(release),"manifest_sha256":result,"members":len(ids),
                    "added_records":actual["added_records"],"carried_members":actual["carried_members"]}
    finally:
        conn.execute("SELECT pg_advisory_unlock(716032)")


def run(conn,args):
    snapshot=load_snapshot(args.archive_dir)
    if args.command=="stage-geonames":
        return stage_snapshot(conn,snapshot)
    if args.command=="propose-geonames-release":
        return prepare(conn,args.expected_current,snapshot)
    return publish(conn,args.expected_current,args.release,snapshot,sys.stdin.buffer.read(100001),args.manifest_sha256)
