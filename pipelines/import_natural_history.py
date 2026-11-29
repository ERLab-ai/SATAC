"""Stage original Arabic natural-history articles, separately from immutable v0.13."""
import hashlib
import json
from pathlib import Path
from pipelines.article_catalog import load_registered
from pipelines.import_encyclopedia import load as load_legacy
from pipelines.import_genesis_places import uid

SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/natural_history.v1.json"

def load_collection(path, expected, prior_ids=()):
    d=json.loads(path.read_text(encoding="utf-8"))
    _,legacy=load_legacy()
    legacy_ids={a["id"] for a in legacy["articles"]}|set(prior_ids)
    ids={r["article"]["id"] for r in d["articles"]}
    if len(ids)!=expected or len(d["articles"])!=expected or ids & legacy_ids:
        raise ValueError("invalid expansion inventory")
    for row in d["articles"]:
        a=row["article"]
        if not set(a["related"])<=ids|legacy_ids or not set(a["sources"])<=d["sources"].keys():
            raise ValueError("broken article links")
    return d

def load():
    return load_registered(SOURCE)

def stage_collection(conn,d,version_namespace,editorial_namespace,evidence_namespace):
    versions=[]
    with conn.transaction():
        conn.execute("SELECT pg_advisory_xact_lock(716034)")
        for row in d["articles"]:
            a=row["article"]
            key=a["id"]
            eid,cid,vid=uid("article-work:"+key),uid("article-claim:"+key),uid(version_namespace+":"+key)
            payload={**a,"bibliography":[{"id":s,"title":d["sources"][s][0],"url":d["sources"][s][1]} for s in a["sources"]]}
            content=json.dumps(payload,ensure_ascii=False,sort_keys=True,separators=(",",":"))
            checksum=hashlib.sha256(content.encode("utf-8")).hexdigest()
            editorial=uid(editorial_namespace+":"+key)
            conn.execute("INSERT INTO knowledge.source_version(id,title,content_sha256) VALUES(%s,%s,%s) ON CONFLICT DO NOTHING",(editorial,"SATAC — "+a["title"],checksum))
            if conn.execute("SELECT content_sha256 FROM knowledge.source_version WHERE id=%s",(editorial,)).fetchone()!=(checksum,):
                raise ValueError("article changed; stage a successor version instead")
            conn.execute("INSERT INTO knowledge.entity VALUES(%s,'Work') ON CONFLICT DO NOTHING",(eid,))
            conn.execute("INSERT INTO knowledge.claim VALUES(%s) ON CONFLICT DO NOTHING",(cid,))
            conn.execute("""INSERT INTO knowledge.claim_version(id,claim_id,subject_id,predicate,object_text,language,verification_status)
                VALUES(%s,%s,%s,'ARTICLE',%s,'ar','review_required') ON CONFLICT DO NOTHING""",(vid,cid,eid,content))
            if conn.execute("SELECT claim_id,subject_id,object_text FROM knowledge.claim_version WHERE id=%s",(vid,)).fetchone()!=(cid,eid,content):
                raise ValueError("article version mismatch")
            conn.execute("INSERT INTO knowledge.evidence(id,version_id,source_version_id,locator,stance) VALUES(%s,%s,%s,%s,'context') ON CONFLICT DO NOTHING",
                (uid(evidence_namespace+":"+key),vid,editorial,"articles/"+key))
            versions.append(vid)
    return versions


def stage(conn):
    return stage_collection(conn,load(),"natural-history-v1","natural-history-editorial-v1","natural-history-editorial-evidence")
