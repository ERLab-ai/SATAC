"""Deterministic, source-pinned, bounded bulk staging of geographic NAME claims.
The operator supplies the exact original country archive and its approved digest.
No automatic identity merge, release mutation or fabricated Arabic names.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
from uuid import UUID, uuid5

from pipelines.geonames_bulk_map import COUNTRIES, read_country
from pipelines.import_geonames_natural import load as load_initial, PRECISION

NS = UUID("ec1142ca-283e-5ae9-a4df-df0d816f9244")
MAX_BATCH = 500
def uid(key):
    return uuid5(NS,key)


def pinned_rows(archive, country, expected_sha):
    rows, source = read_country(archive,country)
    if source["archive_sha256"] != expected_sha:
        raise ValueError("archive digest mismatch")
    initial,_ = load_initial()
    known = {r["id"] for r in initial["records"]}
    return [r for r in rows if r["source_id"] not in known],source


def prepare(archive, country, expected_sha, after=0, limit=MAX_BATCH):
    if type(after) is not int or after < 0 or type(limit) is not int or not 1 <= limit <= MAX_BATCH:
        raise ValueError("invalid batch bounds")
    rows, source = pinned_rows(archive,country,expected_sha)
    eligible = [r for r in rows if r["source_id"] > after]
    return build_plan(eligible[:limit],source,after,len(eligible)-min(limit,len(eligible)))


def iter_plans(archive, country, expected_sha, after=0, limit=MAX_BATCH):
    """Read and verify the source once; each batch has the original CLI identity."""
    if type(after) is not int or after < 0 or type(limit) is not int or not 1 <= limit <= MAX_BATCH:
        raise ValueError("invalid batch bounds")
    rows, source = pinned_rows(archive,country,expected_sha)
    eligible = [r for r in rows if r["source_id"] > after]
    for offset in range(0,len(eligible),limit):
        batch=eligible[offset:offset+limit]
        yield build_plan(batch,source,after,len(eligible)-offset-len(batch))
        after=batch[-1]["source_id"]


def build_plan(batch,source,after,remaining):
    expected_sha=source["archive_sha256"]
    records = []
    for r in batch:
        ident = str(r["source_id"])
        # Use a single unambiguous source-script variant only. Never invent a
        # translation, and retain all variants in the internal source snapshot.
        variants = r["arabic_name_candidates"]
        labels = []
        if len(variants) == 1:
            labels.append(("ar",variants[0],"اسم بحروف عربية من بدائل المصدر؛ غير معتمد لغويًا"))
        if r["ascii_name"].strip():
            labels.append(("en",r["ascii_name"],"اسم منقول بالأحرف اللاتينية من المصدر؛ ليس ترجمة إنجليزية"))
        if not labels:
            records.append({"source_id":r["source_id"],"disposition":"no_eligible_name","names":[]})
            continue
        eid = uid("geonames-place:"+ident)
        names = []
        for i,(lang,label,note) in enumerate(labels):
            cid = uid("geonames-name:"+ident+":"+lang)
            vid = uid("geonames-name-version:"+ident+":"+lang+":"+expected_sha)
            names.append({"claim_id":str(cid),"version_id":str(vid),"lang":lang,"name":label,
                          "scientific_note":r["feature_code"]+"؛ "+PRECISION+"؛ "+note,
                          "geometry":r["location"] if i==0 else None})
        records.append({"source_id":r["source_id"],"entity_id":str(eid),"source_url":r["source_url"],
                        "source_line":r["source_line"],"names":names,"disposition":"stage_candidate"})
    return {"format":"satac-geonames-stage-v1","source":source,"records":records,
            "after":after,"next_after":batch[-1]["source_id"] if remaining else None,
            "remaining":remaining,
            "entities":sum(bool(r["names"]) for r in records),
            "name_versions":sum(len(r["names"]) for r in records),
            "publication_decision":None}


def stage(conn, plan):
    src = uid("geonames-country-source:"+plan["source"]["archive_sha256"])
    checksum = plan["source"]["archive_sha256"]
    title = "GeoNames — "+plan["source"]["country"]+" country snapshot (CC BY 4.0; adapted by SATAC)"
    versions = []
    with conn.transaction():
        conn.execute("SELECT pg_advisory_xact_lock(716033)")
        conn.execute("INSERT INTO knowledge.source_version(id,title,content_sha256) VALUES(%s,%s,%s) ON CONFLICT DO NOTHING",(src,title,checksum))
        if conn.execute("SELECT title,content_sha256 FROM knowledge.source_version WHERE id=%s",(src,)).fetchone()!=(title,checksum):
            raise ValueError("source mismatch")
        for r in plan["records"]:
            if not r["names"]:
                continue
            eid=UUID(r["entity_id"])
            ident=str(r["source_id"])
            conn.execute("INSERT INTO knowledge.entity(id,kind) VALUES(%s,'Place') ON CONFLICT DO NOTHING",(eid,))
            conn.execute("INSERT INTO knowledge.legacy_crosswalk(namespace,legacy_id,entity_id) VALUES('geonames',%s,%s) ON CONFLICT DO NOTHING",(ident,eid))
            if conn.execute("SELECT entity_id FROM knowledge.legacy_crosswalk WHERE namespace='geonames' AND legacy_id=%s",(ident,)).fetchone()!=(eid,):
                raise ValueError("existing source identity differs")
            for n in r["names"]:
                cid,vid=UUID(n["claim_id"]),UUID(n["version_id"])
                conn.execute("INSERT INTO knowledge.claim(id) VALUES(%s) ON CONFLICT DO NOTHING",(cid,))
                other=conn.execute("SELECT id FROM knowledge.claim_version WHERE claim_id=%s AND id<>%s LIMIT 1",(cid,vid)).fetchone()
                if other:
                    raise ValueError("existing source version requires explicit reconciliation")
                conn.execute("""INSERT INTO knowledge.claim_version(id,claim_id,subject_id,predicate,object_text,language,verification_status,scientific_note)
                  VALUES(%s,%s,%s,'NAME',%s,%s,'review_required',%s) ON CONFLICT(id) DO NOTHING""",
                  (vid,cid,eid,n["name"],n["lang"],n["scientific_note"]))
                found=conn.execute("SELECT claim_id,subject_id,predicate,object_text,language,scientific_note,synthetic,restricted FROM knowledge.claim_version WHERE id=%s",(vid,)).fetchone()
                if found!=(cid,eid,"NAME",n["name"],n["lang"],n["scientific_note"],False,False):
                    raise ValueError("existing version differs")
                locator=r["source_url"]+" | source line "+str(r["source_line"])+" | GeoNames CC BY 4.0"
                evidence=uid("geonames-evidence:"+str(vid))
                conn.execute("INSERT INTO knowledge.evidence(id,version_id,source_version_id,locator,stance) VALUES(%s,%s,%s,%s,'context') ON CONFLICT DO NOTHING",(evidence,vid,src,locator))
                if conn.execute("SELECT version_id,source_version_id,locator,stance FROM knowledge.evidence WHERE id=%s",(evidence,)).fetchone()!=(vid,src,locator,"context"):
                    raise ValueError("existing evidence differs")
                if n["geometry"] is not None:
                    lon,lat=n["geometry"]
                    gid=uid("geonames-geometry:"+str(vid))
                    conn.execute("""INSERT INTO knowledge.geometry_attestation(id,version_id,role,geom,precision_label,derivation)
                      VALUES(%s,%s,'location',ST_SetSRID(ST_MakePoint(%s,%s),4326),%s,%s) ON CONFLICT DO NOTHING""",
                      (gid,vid,lon,lat,PRECISION,r["source_url"]))
                    if conn.execute("SELECT version_id,role,ST_X(geom),ST_Y(geom),precision_label,derivation FROM knowledge.geometry_attestation WHERE id=%s",(gid,)).fetchone()!=(vid,"location",lon,lat,PRECISION,r["source_url"]):
                        raise ValueError("existing geometry differs")
                versions.append(str(vid))
    return sorted(versions)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--country",choices=COUNTRIES,default="SA")
    p.add_argument("--archive",type=Path,required=True)
    p.add_argument("--sha256",required=True)
    p.add_argument("--after",type=int,default=0)
    p.add_argument("--limit",type=int,default=MAX_BATCH)
    p.add_argument("--stage",action="store_true")
    a=p.parse_args()
    plan=prepare(a.archive,a.country,a.sha256,a.after,a.limit)
    if a.stage:
        import psycopg
        with psycopg.connect(os.environ["SATAC_IMPORT_DSN"]) as conn:
            plan["staged_versions"]=stage(conn,plan)
    print(json.dumps(plan,ensure_ascii=False,sort_keys=True))


if __name__=="__main__":
    main()
