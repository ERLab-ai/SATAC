"""Isolated map pagination, masking and temporal regression on synthetic scale fixture."""
import os
from uuid import UUID
import psycopg
from fastapi.testclient import TestClient
from apps.api.main import app

RID="eeee0000-0000-4000-8000-000000000003"

def main():
    assert os.environ["GITHUB_ACTIONS"]=="true" and os.environ["SATAC_BENCHMARK_ONLY"]=="1"
    client=TestClient(app)
    def page(**params):
        response=client.get("/api/v1/map/features",params={"release":RID,"bbox":"-180,-85,180,85","lens":"location","limit":200,**params})
        assert response.status_code==200,response.text
        return response.json()
    with psycopg.connect(os.environ["SATAC_TEST_DSN"],autocommit=True) as conn:
        assert conn.info.dbname=="satac_benchmark"
        ids=[str(row[0]) for row in conn.execute("SELECT version_id FROM knowledge.release_member WHERE release_id=%s ORDER BY version_id",(UUID(RID),))]
        assert len(ids)==10000
        first=page()
        assert [f["properties"]["version_id"] for f in first["features"]]==ids[:200]
        assert first["next_after"]==ids[199]
        second=page(after=first["next_after"])
        assert [f["properties"]["version_id"] for f in second["features"]]==ids[200:400]
        assert second["next_after"]==ids[399]
        filtered=page(bbox="40,20,43,24",as_of="550",certainty="certain")
        assert len(filtered["features"])==36 and filtered["next_after"] is None
        assert page(bbox="170,-5,-170,5")["features"]==[]
        assert page(as_of="3000",certainty="certain")["features"]==[]
        with conn.transaction():
            conn.execute("SET LOCAL ROLE satac_curator")
            conn.execute("SELECT knowledge.revoke_geometry(%s,%s,1,%s,%s)",(UUID(RID),UUID(ids[0]),"isolated CI regression","ci"))
            conn.execute("SELECT knowledge.withhold_version(%s,%s,%s)",(UUID(ids[1]),"isolated CI regression","ci"))
        masked=page()
        assert [f["properties"]["version_id"] for f in masked["features"]]==ids[2:202]
        assert masked["next_after"]==ids[201]
        assert conn.execute("SELECT knowledge.verify_release(%s)",(UUID(RID),)).fetchone()==(True,)
    print("PASS: exact cursor paging, temporal and dateline filters, immediate geometry/claim masking, unchanged release digest")

if __name__=="__main__":
    main()
