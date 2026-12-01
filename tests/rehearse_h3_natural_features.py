"""Verify the public H3 natural-feature endpoint in disposable CI only."""
import os
from uuid import UUID

import psycopg
from fastapi.testclient import TestClient

from apps.api.main import app
from pipelines.h3_foundation import point_cell
from pipelines.import_genesis_places import import_sample
from pipelines.import_geonames_natural import stage, load

BASE=UUID("dddd0000-0000-4000-8000-000000000021")
NEXT=UUID("dddd0000-0000-4000-8000-000000000022")


def publish(conn,rid,ids):
    with conn.transaction():
        conn.execute("SET LOCAL ROLE satac_publisher")
        conn.execute("SELECT knowledge.publish(%s,%s)",(rid,sorted(ids)))
        assert conn.execute("SELECT knowledge.verify_release(%s)",(rid,)).fetchone()==(True,)


def pages(client,cell,release):
    cursor=None
    points=[]
    for _ in range(20):
        params={"release":str(release),"limit":1}
        if cursor:
            params["after"]=cursor
        response=client.get("/api/v1/h3/cells/"+cell+"/natural-features",params=params)
        assert response.status_code==200,response.text
        data=response.json()
        assert data["release_id"]==str(release) and data["cell_id"]==cell
        assert data["temporal_extent_asserted"] is False
        points.extend(data["points"])
        assert len(data["points"])<=1
        if data["complete"]:
            assert data["next_after"] is None
            return points
        assert data["next_after"] and data["next_after"]!=cursor
        cursor=data["next_after"]
    raise AssertionError("pagination did not finish")


def main():
    assert os.environ.get("GITHUB_ACTIONS")=="true"
    assert os.environ.get("SATAC_GEONAMES_REHEARSAL")=="1"
    with psycopg.connect(os.environ["SATAC_TEST_DSN"],autocommit=True) as conn:
        assert conn.info.dbname=="satac_geonames_ci"
        assert conn.execute("SELECT count(*) FROM knowledge.release").fetchone()==(0,)
        baseline=import_sample(conn)
        publish(conn,BASE,baseline)
        added=stage(conn)
        data,_=load()
        records=data["records"]
        client=TestClient(app)
        for res in (0,4,7):
            groups={}
            for r in records:
                cell=point_cell([r["lon"],r["lat"]],res)
                groups.setdefault(cell,set()).add(r["source_url"])
            for cell,expected in groups.items():
                assert pages(client,cell,BASE)==[]
            publish_needed=res==0
            if publish_needed:
                publish(conn,NEXT,[*baseline,*added])
            for cell,expected in groups.items():
                found=pages(client,cell,NEXT)
                assert {p["source_url"] for p in found}==expected
                assert len(found)==len(expected)
                assert len({p["entity_id"] for p in found})==len(expected)
                assert all(point_cell(p["location"],res)==cell and p["role"]=="reference_point_only" for p in found)
        assert client.get("/api/v1/h3/cells/invalid/natural-features",params={"release":str(NEXT)}).status_code==422
        print("PASS: exact H3 point membership at three resolutions, pagination, source URLs, previous-release isolation")


if __name__=="__main__":
    main()
