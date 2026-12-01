"""Live-source integration rehearsal, strictly limited to a disposable CI database."""
import json
import os
from pathlib import Path
import sys
from uuid import UUID

import psycopg
from fastapi.testclient import TestClient
from apps.api.main import app
from pipelines.geonames_bulk_map import COUNTRIES
from pipelines.geonames_regional_inventory import reconcile
from pipelines.import_geonames_natural import stage as stage_initial
from pipelines.stage_geonames_bulk import prepare, stage

BASE=UUID("dddd0000-0000-4000-8000-000000000011")
NEXT=UUID("dddd0000-0000-4000-8000-000000000012")


def publish(conn, rid, ids):
    with conn.transaction():
        conn.execute("SET LOCAL ROLE satac_publisher")
        conn.execute("SELECT knowledge.publish(%s,%s)",(rid,sorted(UUID(str(x)) for x in ids)))
        assert conn.execute("SELECT knowledge.verify_release(%s)",(rid,)).fetchone()==(True,)


def main(root):
    if os.environ.get("GITHUB_ACTIONS")!="true" or os.environ.get("SATAC_GEONAMES_REHEARSAL")!="1":
        raise RuntimeError("disposable CI only")
    root=Path(root)
    report=reconcile(root)
    with psycopg.connect(os.environ["SATAC_TEST_DSN"],autocommit=True) as conn:
        assert conn.info.dbname=="satac_geonames_ci"
        assert conn.execute("SELECT count(*) FROM knowledge.release").fetchone()==(0,)
        baseline=stage_initial(conn)
        assert len(baseline)==18
        publish(conn,BASE,baseline)
        added=[]
        first=None
        entities=0
        for country in COUNTRIES:
            folder=root/("geonames-"+country+"-candidate-snapshot")
            archive=folder/"geonames"/(country+".zip")
            plan=prepare(archive,country,report["sources"][country]["archive_sha256"])
            saved=json.loads((folder/"map-preview"/"first-stage-plan.json").read_text())
            assert saved==plan
            ids=stage(conn,plan)
            assert ids==stage(conn,plan)
            assert len(ids)==plan["name_versions"]
            added.extend(ids)
            entities+=plan["entities"]
            if first is None:
                first=next(n for r in plan["records"] for n in r["names"] if n["geometry"] is not None)
            print(json.dumps({"country":country,"staged_entities":plan["entities"],"staged_name_versions":len(ids),"idempotent":True}))
        assert len(added)==len(set(added))
        assert not set(map(str,baseline)) & set(added)
        assert conn.execute("SELECT release_id FROM knowledge.current_release").fetchone()==(BASE,)
        assert conn.execute("SELECT count(*) FROM public_read.release_claims WHERE release_id=%s",(BASE,)).fetchone()==(len(baseline),)
        assert conn.execute("SELECT count(*) FROM public_read.release_claims WHERE version_id=ANY(%s::uuid[])",([UUID(x) for x in added],)).fetchone()==(0,)
        client=TestClient(app)
        lon,lat=first["geometry"]
        bbox=",".join(map(str,[lon-.0001,lat-.0001,lon+.0001,lat+.0001]))
        def features(release,**extra):
            response=client.get("/api/v1/map/features",params={"release":str(release),"bbox":bbox,"limit":200,**extra})
            assert response.status_code==200,response.text
            return response.json()["features"]
        assert first["version_id"] not in {f["properties"]["version_id"] for f in features(BASE)}
        publish(conn,NEXT,[*baseline,*added])
        assert conn.execute("SELECT release_id FROM knowledge.current_release").fetchone()==(NEXT,)
        assert conn.execute("SELECT count(*) FROM public_read.release_claims WHERE release_id=%s",(NEXT,)).fetchone()==(len(baseline)+len(added),)
        assert first["version_id"] in {f["properties"]["version_id"] for f in features(NEXT)}
        assert first["version_id"] not in {f["properties"]["version_id"] for f in features(NEXT,as_of="1000")}
        assert first["version_id"] not in {f["properties"]["version_id"] for f in features(BASE)}
        print(json.dumps({"regional_records":report["records"],"baseline_entities":9,
              "new_entities":entities,"new_name_versions":len(added),
              "fixture_release_members":len(baseline)+len(added),"idempotent":True,
              "unpublished_isolation":True,"public_map_visible":True,"historical_exclusion":True,
              "production_publication":False}))


if __name__=="__main__":
    main(sys.argv[1])
