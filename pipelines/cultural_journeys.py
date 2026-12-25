"""D16-a: curated journeys using existing EDITORIAL_JOURNEY, stage only."""
import json
from pathlib import Path

from pipelines.article_catalog import iter_catalog, read_legacy
from pipelines.h3_domestic_discovery import MANIFESTS
from pipelines.h3_growth import digest
from pipelines.multidomain_editorial import LIBRARY, LIBRARY_SECTION

DATA=Path(__file__).resolve().parents[1]/"data/discovery/cultural-journeys.v1.json"


def report():
    raw=json.loads(DATA.read_text(encoding="utf-8"))
    if raw["format"]!="satac-curated-journeys-v1":
        raise ValueError("unexpected journey record")
    catalog={a["id"]:a for _,_,rows in iter_catalog() for a in rows}
    sections={(slug,s["title"]):s for slug,a in catalog.items() for s in a["sections"]}
    for path in MANIFESTS:
        for run in json.loads(path.read_bytes())["runs"]:
            for s in run["sections"]:
                sections[(run["article_id"],s["title"])]=s
    sections[(LIBRARY,LIBRARY_SECTION["title"])]=LIBRARY_SECTION
    legacy=read_legacy()["journeys"]
    rows=raw["journeys"]
    if len({r["key"] for r in rows})!=len(rows) or len({r["ordinal"] for r in rows})!=len(rows):
        raise ValueError("duplicate journey identity")
    for row in rows:
        record=row["record"]
        if (row["ordinal"]<len(legacy) or set(record)!={"title","subtitle","art","ids"}
            or not all(isinstance(record[k],str) and record[k].strip() for k in ("title","subtitle","art"))
            or not 2<=len(record["ids"])<=100 or len(set(record["ids"]))!=len(record["ids"])
            or len(record["ids"])!=len(row["sections"])):
            raise ValueError("invalid curated journey")
        row["basis"]=[{"article_id":slug,"section":title,"section_sha256":digest({"title":sections[(slug,title)]["title"],"text":sections[(slug,title)]["text"]})}
                      for slug,title in zip(record["ids"],row["sections"])]
    return {"format":raw["format"],"journeys":rows,"semantics":"editorial_connections_not_routes",
            "publication_decision":None}


def stage(conn, proposed_members):
    """Validate exact station snapshots against an explicitly proposed release.

    No active-release change, no publication, no implied historical relation.
    Evidence is contextual reuse of the existing article evidence, not proof
    that the stations are historically connected.
    """
    from pipelines.import_genesis_places import uid

    rows=report()["journeys"]
    slugs=sorted({b["article_id"] for row in rows for b in row["basis"]})
    claims=[uid("article-claim:"+slug) for slug in slugs]
    versions=[]
    with conn.transaction():
        conn.execute("SELECT pg_advisory_xact_lock(716034)")
        found=conn.execute("""SELECT id,claim_id,subject_id,object_text,synthetic,restricted
            FROM knowledge.claim_version WHERE id=ANY(%s) AND claim_id=ANY(%s) AND predicate='ARTICLE'""",
            (list(proposed_members),claims)).fetchall()
        articles={}
        for vid,cid,eid,body,synthetic,restricted in found:
            article=json.loads(body)
            slug=article["id"]
            if (slug not in slugs or slug in articles or cid!=uid("article-claim:"+slug)
                or eid!=uid("article-work:"+slug) or synthetic or restricted):
                raise ValueError("invalid journey station version")
            articles[slug]=(vid,article)
        if set(articles)!=set(slugs):
            raise ValueError("missing journey station version")
        existing_ordinals={int(json.loads(body)["ordinal"]) for (body,) in conn.execute(
            """SELECT object_text FROM knowledge.claim_version WHERE id=ANY(%s) AND predicate='EDITORIAL_JOURNEY'""",
            (list(proposed_members),))}
        for row in rows:
            if row["ordinal"] in existing_ordinals:
                raise ValueError("journey ordinal already in proposed release")
            basis=[]
            for b in row["basis"]:
                vid,article=articles[b["article_id"]]
                section=next((s for s in article["sections"] if s["title"]==b["section"]),None)
                if section is None or digest({"title":section["title"],"text":section["text"]})!=b["section_sha256"]:
                    raise ValueError("journey station section differs: "+b["article_id"])
                basis.append(str(vid))
            key=row["key"]
            eid=uid("curated-journey-work:"+key)
            cid=uid("curated-journey-claim:"+key)
            content=json.dumps({"ordinal":row["ordinal"],"record":row["record"]},ensure_ascii=False,sort_keys=True,separators=(",",":"))
            vid=uid("curated-journey-version:"+key+":"+digest({"record":json.loads(content),"basis":basis}))
            prior=[x[0] for x in conn.execute("SELECT id FROM knowledge.claim_version WHERE claim_id=%s",(cid,))]
            if prior and prior!=[vid]:
                raise ValueError("different journey version exists; reconcile explicitly")
            conn.execute("INSERT INTO knowledge.entity VALUES(%s,'Work') ON CONFLICT DO NOTHING",(eid,))
            conn.execute("INSERT INTO knowledge.claim VALUES(%s) ON CONFLICT DO NOTHING",(cid,))
            conn.execute("""INSERT INTO knowledge.claim_version(id,claim_id,subject_id,predicate,object_text,language,verification_status)
                VALUES(%s,%s,%s,'EDITORIAL_JOURNEY',%s,'ar','review_required') ON CONFLICT(id) DO NOTHING""",(vid,cid,eid,content))
            if conn.execute("""SELECT claim_id,subject_id,predicate,object_text,language,synthetic,restricted
                FROM knowledge.claim_version WHERE id=%s""",(vid,)).fetchone()!=(cid,eid,"EDITORIAL_JOURNEY",content,"ar",False,False):
                raise ValueError("journey version mismatch")
            for b in row["basis"]:
                station_vid=articles[b["article_id"]][0]
                for old_id,sid,locator in conn.execute("""SELECT id,source_version_id,locator FROM knowledge.evidence WHERE version_id=%s ORDER BY id""",(station_vid,)):
                    ev=uid("curated-journey-evidence:"+str(vid)+":"+str(old_id))
                    where="محطة "+b["article_id"]+"؛ "+(locator or "مرجع المقال")
                    conn.execute("""INSERT INTO knowledge.evidence(id,version_id,source_version_id,locator,stance)
                        VALUES(%s,%s,%s,%s,'context') ON CONFLICT(id) DO NOTHING""",(ev,vid,sid,where))
                    if conn.execute("""SELECT version_id,source_version_id,locator,stance FROM knowledge.evidence WHERE id=%s""",(ev,)).fetchone()!=(vid,sid,where,"context"):
                        raise ValueError("journey evidence mismatch")
            versions.append(vid)
    return versions
