"""Operator release tools for the recorded enrichment batch.

Use the existing authorized publisher; never write release tables directly.
"""
import hashlib
import json
import sys
from uuid import UUID

from pipelines.article_catalog import iter_catalog
from pipelines.h3_growth import digest
from pipelines.import_genesis_places import uid
from pipelines.stage_h3_bukhara_enrichment import payload
from pipelines.stage_h3_domestic_enrichment import batch_candidates

FORMAT = "satac-enrichment-proposal-v1"


def proposal(conn, expected):
    """Read the active snapshot and exact staged successors; no writes."""
    if conn.execute("SELECT release_id FROM knowledge.current_release").fetchone() != (expected,):
        raise ValueError("active release changed")
    if conn.execute("SELECT knowledge.verify_release(%s)", (expected,)).fetchone() != (True,):
        raise ValueError("active release manifest invalid")
    originals = {a["id"]: payload(a,d["sources"]) for _,d,rows in iter_catalog() for a in rows}
    candidates = batch_candidates() + batch_candidates(True)
    replacements = {}
    changes = []
    for preview, manifest in candidates:
        key = preview["target_article"]
        rows = conn.execute("""SELECT version_id, article FROM public_read.articles
            WHERE release_id=%s AND article->>'id'=%s""", (expected,key)).fetchall()
        if len(rows)!=1 or rows[0][1]!=originals[key]:
            raise ValueError("original article unavailable or changed: "+key)
        old=rows[0][0]
        new=uid("article-enrichment:"+str(old)+":"+digest(manifest))
        after=payload(preview["article_preview"],preview["bibliography_preview"])
        found=conn.execute("""SELECT supersedes_id,claim_id,subject_id,predicate,
            object_text,language,synthetic,restricted FROM knowledge.claim_version WHERE id=%s""",
            (new,)).fetchone()
        if (found is None or found[:4]!=(old,uid("article-claim:"+key),uid("article-work:"+key),"ARTICLE")
            or json.loads(found[4])!=after or found[5:]!=("ar",False,False)):
            raise ValueError("expected staged successor missing or changed: "+key)
        if conn.execute("SELECT 1 FROM knowledge.release_member WHERE version_id=%s LIMIT 1",(new,)).fetchone():
            raise ValueError("successor was already published; use existing release workflow")
        if old in replacements:
            raise ValueError("duplicate replacement")
        replacements[old]=new
        changes.append({"article_id":key,"original_version":str(old),"staged_version":str(new),
                        "added_sections":preview["sections_after"]-preview["sections_before"],
                        "added_bibliography":preview["new_source_count"]})
    members=[row[0] for row in conn.execute("SELECT version_id FROM knowledge.release_member WHERE release_id=%s ORDER BY version_id",(expected,))]
    if not set(replacements)<=set(members):
        raise ValueError("original version outside active release")
    ids=sorted(replacements.get(v,v) for v in members)
    if len(ids)!=len(set(ids)):
        raise ValueError("duplicate release membership")
    # Carried members retain their stored payload, matching knowledge.publish.
    # New successors have never been published and are projected once here.
    projection=conn.execute("""SELECT encode(public.digest(convert_to(
        jsonb_agg(coalesce(m.payload,knowledge.project(x)) ORDER BY x)::text,'UTF8'),'sha256'),'hex')
        FROM unnest(%s::uuid[]) x LEFT JOIN knowledge.release_member m
        ON m.version_id=x AND m.release_id=%s""",(ids,expected)).fetchone()[0]
    if not projection:
        raise ValueError("empty proposal")
    return {"format":FORMAT,"expected_current":str(expected),"version_ids":[str(v) for v in ids],
            "changes":changes,"projection_sha256":projection}


def prepare(conn, expected):
    with conn.transaction():
        conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        return proposal(conn,expected)


def publish(conn, args):
    raw=sys.stdin.buffer.read(2_000_001)
    if len(raw)>2_000_000 or hashlib.sha256(raw).hexdigest()!=args.manifest_sha256:
        raise ValueError("proposal digest mismatch")
    supplied=json.loads(raw)
    if supplied.get("format")!=FORMAT or supplied.get("expected_current")!=str(args.expected_current):
        raise ValueError("invalid proposal basis")
    # Match the existing publisher lock order. Take the session lock before
    # the transaction snapshot, so a competing publisher cannot make it stale.
    conn.autocommit=True
    conn.execute("SELECT pg_advisory_lock(716032)")
    try:
        with conn.transaction():
            conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
            conn.execute("SELECT pg_advisory_xact_lock(716034)")
            actual=proposal(conn,args.expected_current)
            if actual!=supplied:
                raise ValueError("proposal no longer matches staged content or active snapshot")
            ids=[UUID(v) for v in actual["version_ids"]]
            conn.execute("SET LOCAL ROLE satac_publisher")
            result=conn.execute("SELECT knowledge.publish(%s,%s)",(args.release,ids)).fetchone()[0]
            if result!=actual["projection_sha256"] or conn.execute("SELECT knowledge.verify_release(%s)",(args.release,)).fetchone()!=(True,):
                raise RuntimeError("publication digest mismatch")
            return {"release_id":str(args.release),"manifest_sha256":result,"members":len(ids),
                    "replaced_articles":len(actual["changes"])}
    finally:
        conn.execute("SELECT pg_advisory_unlock(716032)")
