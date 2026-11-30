"""Stage the recorded Bukhara editorial successor; never publish or activate."""
import argparse
import json
import os

from pipelines.article_catalog import iter_catalog
from pipelines.h3_discovery_replay import MANIFEST, replay
from pipelines.h3_growth import digest


def payload(article, sources):
    return {**article, "bibliography": [
        {"id": k, "title": sources[k][0], "url": sources[k][1]}
        for k in article["sources"]]}


def stage(conn, expected_version):
    # Replay validates the exact catalog, scope and source manifest.
    return _stage_preview(conn, expected_version, replay(), json.loads(MANIFEST.read_bytes()))


def _stage_preview(conn, expected_version, preview, manifest):
    """Internal shared staging primitive; callers must validate recorded previews."""
    from pipelines.import_genesis_places import uid

    key = preview["target_article"]
    original, bibliography = next((a, d["sources"]) for _, d, rows in iter_catalog()
                                  for a in rows if a["id"] == key)
    before = payload(original, bibliography)
    after = payload(preview["article_preview"], preview["bibliography_preview"])
    eid, cid = uid("article-work:" + key), uid("article-claim:" + key)
    vid = uid("article-enrichment:" + str(expected_version) + ":" + digest(manifest))
    content = json.dumps(after, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    with conn.transaction():
        conn.execute("SELECT pg_advisory_xact_lock(716034)")
        old = conn.execute("""SELECT claim_id,subject_id,predicate,object_text,language,
            synthetic,restricted,verification_status FROM knowledge.claim_version WHERE id=%s""",
            (expected_version,)).fetchone()
        if (old is None or old[:3] != (cid,eid,"ARTICLE") or json.loads(old[3]) != before
                or old[4:] not in (("ar",False,False,"unreviewed"),
                                   ("ar",False,False,"review_required"),
                                   ("ar",False,False,"verified"))):
            raise ValueError("expected eligible original article snapshot not found")
        existing = conn.execute("SELECT id FROM knowledge.claim_version WHERE supersedes_id=%s",
                                (expected_version,)).fetchone()
        if existing is not None and existing[0] != vid:
            raise ValueError("different successor exists; reconcile before staging")
        conn.execute("""INSERT INTO knowledge.claim_version
            (id,claim_id,supersedes_id,subject_id,predicate,object_text,language,verification_status)
            VALUES(%s,%s,%s,%s,'ARTICLE',%s,'ar','review_required')
            ON CONFLICT(id) DO NOTHING""",(vid,cid,expected_version,eid,content))
        if conn.execute("""SELECT claim_id,supersedes_id,subject_id,object_text
            FROM knowledge.claim_version WHERE id=%s""",(vid,)).fetchone() != (cid,expected_version,eid,content):
            raise ValueError("successor snapshot mismatch")
        # Retain original evidence links without rewriting the original source or review.
        for old_id, source, locator, stance, group in conn.execute(
            """SELECT id,source_version_id,locator,stance,independence_group
               FROM knowledge.evidence WHERE version_id=%s""",(expected_version,)):
            conn.execute("""INSERT INTO knowledge.evidence
                (id,version_id,source_version_id,locator,stance,independence_group)
                VALUES(%s,%s,%s,%s,%s,%s) ON CONFLICT(id) DO NOTHING""",
                (uid("article-enrichment-inherited:"+str(vid)+":"+str(old_id)),vid,source,locator,stance,group))
        for name, source in manifest["sources"].items():
            sid = uid("article-enrichment-source:"+digest(source))
            conn.execute("""INSERT INTO knowledge.source_version(id,title)
                VALUES(%s,%s) ON CONFLICT(id) DO NOTHING""",(sid,source["title"]))
            if conn.execute("SELECT title FROM knowledge.source_version WHERE id=%s",(sid,)).fetchone() != (source["title"],):
                raise ValueError("source version mismatch")
            conn.execute("""INSERT INTO knowledge.evidence(id,version_id,source_version_id,locator,stance)
                VALUES(%s,%s,%s,%s,'context') ON CONFLICT(id) DO NOTHING""",
                (uid("article-enrichment-evidence:"+str(vid)+":"+name),vid,sid,source["locator"]))
    return vid


def main():
    from uuid import UUID
    import psycopg
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--expected-version", required=True, type=UUID)
    p.add_argument("--stage", required=True, action="store_true")
    a = p.parse_args()
    with psycopg.connect(os.environ["SATAC_IMPORT_DSN"]) as conn:
        vid = stage(conn, a.expected_version)
    print(json.dumps({"staged_version":str(vid),"publication_decision":None}))


if __name__ == "__main__":
    main()
