"""Disposable integrated release rehearsal using the exact approved source archives."""
from collections import Counter
import hashlib
import json
import os
from pathlib import Path
import sys
from time import perf_counter
from uuid import UUID

import psycopg
from fastapi.testclient import TestClient
from apps.api.main import app
from ops.manage import stage as stage_base
from ops import geonames_release as geo
from ops.enrichment_release import proposal as article_proposal
from pipelines.stage_h3_domestic_enrichment import stage_batch
from pipelines.h3_foundation import point_cell

BASE=UUID("dddd0000-0000-4000-8000-000000000031")
ARTICLES=UUID("dddd0000-0000-4000-8000-000000000032")
NEXT=UUID("dddd0000-0000-4000-8000-000000000033")


def publish_fixture(conn,rid,ids,projection):
    with conn.transaction():
        conn.execute("SET LOCAL ROLE satac_publisher")
        assert conn.execute("SELECT knowledge.publish(%s,%s)",(rid,sorted(UUID(str(v)) for v in ids))).fetchone()==(projection,)
        assert conn.execute("SELECT knowledge.verify_release(%s)",(rid,)).fetchone()==(True,)


def read_members(conn,rid):
    return {v for v, in conn.execute("SELECT version_id FROM knowledge.release_member WHERE release_id=%s",(rid,))}


def assert_rejected(action):
    try:
        action()
    except ValueError:
        return
    raise AssertionError("expected rejection")


def scan(client,cell,rid):
    points=[]
    after=None
    timings=[]
    for _ in range(100):
        params={"release":str(rid),"limit":200}
        if after:
            params["after"]=after
        start=perf_counter()
        res=client.get("/api/v1/h3/cells/"+cell+"/natural-features",params=params)
        timings.append(round((perf_counter()-start)*1000,1))
        assert res.status_code==200,res.text
        page=res.json()
        assert page["cell_id"]==cell and page["release_id"]==str(rid)
        assert page["temporal_extent_asserted"] is False
        points.extend(page["points"])
        if page["complete"]:
            assert page["next_after"] is None
            return points,timings
        assert page["next_after"] and page["next_after"]!=after
        after=page["next_after"]
    raise AssertionError("scan did not complete")


def main(root):
    assert os.environ.get("GITHUB_ACTIONS")=="true"
    assert os.environ.get("SATAC_GEONAMES_REHEARSAL")=="1"
    snapshot=geo.load_snapshot(root)
    with psycopg.connect(os.environ["SATAC_TEST_DSN"],autocommit=True) as conn:
        assert conn.info.dbname=="satac_geonames_ci"
        assert conn.execute("SELECT count(*) FROM knowledge.release").fetchone()==(0,)
        base=stage_base(conn)
        publish_fixture(conn,BASE,base["version_ids"],base["projection_sha256"])
        with conn.transaction():
            stage_batch(conn,BASE)
            stage_batch(conn,BASE,external=True)
        with conn.transaction():
            article=article_proposal(conn,BASE)
        assert len(article["changes"])==41
        publish_fixture(conn,ARTICLES,article["version_ids"],article["projection_sha256"])
        before=read_members(conn,ARTICLES)
        assert len(before)==3759
        client=TestClient(app)
        # The source set is not visible until an explicit, authorized release.
        staged=geo.stage_snapshot(conn,snapshot)
        assert staged["records"]==40145 and staged["name_versions"]==57889 and staged["batches"]==84
        assert conn.execute("SELECT release_id FROM knowledge.current_release").fetchone()==(ARTICLES,)
        assert conn.execute("SELECT count(*) FROM public_read.release_claims WHERE release_id=%s",(ARTICLES,)).fetchone()==(3759,)
        print(json.dumps({"stage":staged,"carried_members":len(before)}),flush=True)
        expected=geo.prepare(conn,ARTICLES,snapshot)
        assert expected["carried_members"]==3759 and expected["total_members"]==61648
        raw=(json.dumps(expected,sort_keys=True)+"\n").encode()
        approval=hashlib.sha256(raw).hexdigest()
        assert_rejected(lambda:geo.publish(conn,ARTICLES,NEXT,snapshot,raw,"0"*64))
        assert conn.execute("SELECT release_id FROM knowledge.current_release").fetchone()==(ARTICLES,)
        actual=geo.publish(conn,ARTICLES,NEXT,snapshot,raw,approval)
        assert actual["members"]==61648
        after=read_members(conn,NEXT)
        assert before<after and after-before==set(snapshot["expected"])
        assert read_members(conn,ARTICLES)==before
        assert_rejected(lambda:geo.publish(conn,ARTICLES,NEXT,snapshot,raw,approval))
        assert conn.execute("SELECT release_id FROM knowledge.current_release").fetchone()==(NEXT,)
        assert conn.execute("SELECT count(*) FROM public_read.articles WHERE release_id=%s",(NEXT,)).fetchone()==(500,)
        assert conn.execute("SELECT count(*) FROM public_read.cells WHERE release_id=%s",(NEXT,)).fetchone()==(2480,)
        assert conn.execute("""SELECT count(*) FROM knowledge.release_member a JOIN knowledge.release_member b
            ON a.version_id=b.version_id AND a.payload=b.payload
            WHERE a.release_id=%s AND b.release_id=%s""",(ARTICLES,NEXT)).fetchone()==(3759,)
        # Measure actual H3 card scans under full geographic load. Select by
        # source coordinates, not a hardcoded count or assumed cell.
        geo_points={str(v):r["geometry"] for v,r in snapshot["expected"].items() if r["geometry"] is not None}
        assert len(geo_points)==40145
        benchmarks=[]
        for res in (4,7):
            index={v:point_cell(coords,res) for v,coords in geo_points.items()}
            counts=Counter(index.values())
            cell=(max(counts,key=counts.get) if res==4 else min(counts,key=counts.get))
            wanted={v for v,k in index.items() if k==cell}
            old,old_ms=scan(client,cell,ARTICLES)
            assert old==[]
            found,ms=scan(client,cell,NEXT)
            assert {p["version_id"] for p in found}==wanted and len(found)==len(wanted)
            assert all(p["source_url"].startswith("https://www.geonames.org/") for p in found)
            benchmarks.append({"resolution":res,"cell":cell,"points":len(wanted),"pages":len(ms),
                               "page_ms":ms,"old_release_pages":len(old_ms)})
        print(json.dumps({"combined_release_members":len(after),"unchanged_members":len(before),
              "geographic_name_versions":len(after-before),"geographic_points":len(geo_points),
              "articles_preserved":500,"legacy_cells_preserved":2480,"h3_scan_benchmarks":benchmarks,
              "invalid_digest_rejected":True,"stale_replay_rejected":True,"production_publication":False}),flush=True)


if __name__=="__main__":
    main(Path(sys.argv[1]))
