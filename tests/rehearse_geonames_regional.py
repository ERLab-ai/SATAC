"""Live-source integration rehearsal, strictly limited to a disposable CI database."""
import json
from collections import defaultdict
from time import perf_counter
import os
from pathlib import Path
import sys
from uuid import UUID

import psycopg
from fastapi.testclient import TestClient
from apps.api.main import app
from pipelines.geonames_bulk_map import COUNTRIES
from pipelines.h3_foundation import point_cell,cell_info,point_prefilter_bounds
from pipelines.geonames_regional_inventory import reconcile
from pipelines.import_geonames_natural import stage as stage_initial
from pipelines.stage_geonames_bulk import iter_plans, stage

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
        samples={}
        entities=0
        deferred=0
        total_batches=0
        full=os.environ.get('SATAC_GEONAMES_FULL')=='1'
        for country in COUNTRIES:
            folder=root/("geonames-"+country+"-candidate-snapshot")
            archive=folder/"geonames"/(country+".zip")
            plans=iter_plans(archive,country,report["sources"][country]["archive_sha256"])
            saved=json.loads((folder/"map-preview"/"first-stage-plan.json").read_text())
            country_entities=0
            country_versions=0
            country_deferred=0
            batches=0
            for plan in plans:
                if batches==0:
                    assert saved==plan
                ids=stage(conn,plan)
                if batches==0 or plan["next_after"] is None:
                    assert ids==stage(conn,plan)
                assert len(ids)==plan["name_versions"]
                added.extend(ids)
                country_entities+=plan["entities"]
                country_versions+=len(ids)
                country_deferred+=len(plan["records"])-plan["entities"]
                if batches==0:
                    sample=next((n for r in plan["records"] for n in r["names"] if n["geometry"] is not None),None)
                    if sample:
                        samples[country]=sample
                        if first is None:
                            first=sample
                batches+=1
                if not full:
                    break
            entities+=country_entities
            deferred+=country_deferred
            total_batches+=batches
            print(json.dumps({"country":country,"staged_entities":country_entities,
                  "staged_name_versions":country_versions,"deferred_no_name":country_deferred,
                  "batches":batches,"boundary_batch_replay":True}),flush=True)
        if full:
            assert entities+deferred+9==report["records"]
        assert conn.execute("SELECT count(*) FROM knowledge.legacy_crosswalk WHERE namespace='geonames'").fetchone()==(entities+9,)
        assert conn.execute("SELECT count(*) FROM knowledge.geometry_attestation").fetchone()==(entities+9,)
        assert len(added)==len(set(added))
        assert not set(map(str,baseline)) & set(added)
        assert conn.execute("SELECT release_id FROM knowledge.current_release").fetchone()==(BASE,)
        assert conn.execute("SELECT count(*) FROM public_read.release_claims WHERE release_id=%s",(BASE,)).fetchone()==(len(baseline),)
        assert conn.execute("SELECT count(*) FROM public_read.release_claims WHERE version_id=ANY(%s::uuid[])",([UUID(x) for x in added],)).fetchone()==(0,)
        client=TestClient(app)
        def features(release,sample,**extra):
            lon,lat=sample["geometry"]
            bbox=",".join(map(str,[lon-.0001,lat-.0001,lon+.0001,lat+.0001]))
            response=client.get("/api/v1/map/features",params={"release":str(release),"bbox":bbox,"limit":200,**extra})
            assert response.status_code==200,response.text
            return response.json()["features"]
        assert first["version_id"] not in {f["properties"]["version_id"] for f in features(BASE,first)}
        publish(conn,NEXT,[*baseline,*added])
        assert conn.execute("SELECT release_id FROM knowledge.current_release").fetchone()==(NEXT,)
        assert conn.execute("SELECT count(*) FROM public_read.release_claims WHERE release_id=%s",(NEXT,)).fetchone()==(len(baseline)+len(added),)
        assert first["version_id"] in {f["properties"]["version_id"] for f in features(NEXT,first)}
        assert first["version_id"] not in {f["properties"]["version_id"] for f in features(NEXT,first,as_of="1000")}
        assert first["version_id"] not in {f["properties"]["version_id"] for f in features(BASE,first)}
        for country,sample in samples.items():
            assert sample["version_id"] in {f["properties"]["version_id"] for f in features(NEXT,sample)},country
        if full:
            # Compare every real source point against its candidate bounds,
            # then compare both benchmark cells with independent direct assignment.
            geo=conn.execute("SELECT version_id,ST_X(geom),ST_Y(geom) FROM knowledge.geometry_attestation").fetchall()
            benchmark=[]
            for res in (4,7):
                grouped=defaultdict(set)
                bounds={}
                for vid,lon,lat in geo:
                    cell=point_cell([lon,lat],res)
                    if cell not in bounds:
                        bounds[cell]=point_prefilter_bounds(cell_info(cell,0))
                    w,s,e,n=bounds[cell]
                    assert w<=lon<=e and s<=lat<=n,(cell,lon,lat)
                    grouped[cell].add(str(vid))
                target=max(grouped,key=lambda c:len(grouped[c])) if res==4 else min(grouped,key=lambda c:len(grouped[c]))
                expected=grouped[target]
                cursor=None
                found=[]
                timings=[]
                scanned=0
                for _ in range(20):
                    params={"release":str(NEXT),"limit":200}
                    if cursor:
                        params["after"]=cursor
                    start=perf_counter()
                    response=client.get("/api/v1/h3/cells/"+target+"/natural-features",params=params)
                    timings.append(round((perf_counter()-start)*1000,1))
                    assert response.status_code==200,response.text
                    page=response.json()
                    assert page["candidate_prefilter"]=="conservative_spherical_cap_bbox"
                    scanned+=page["scanned_source_points"]
                    found.extend(p["version_id"] for p in page["points"])
                    if page["complete"]:
                        assert page["next_after"] is None
                        break
                    assert page["next_after"] and page["next_after"]!=cursor
                    cursor=page["next_after"]
                else:
                    raise AssertionError("pagination did not terminate")
                assert set(found)==expected and len(found)==len(expected)
                assert scanned<len(geo)
                assert len(timings)<9
                benchmark.append({"resolution":res,"cell":target,"points":len(expected),
                                  "pages":len(timings),"scanned_candidates":scanned,"page_ms":timings})
            print(json.dumps({"all_source_points_within_prefilter":len(geo),
                              "h3_prefilter_benchmarks":benchmark}),flush=True)
        print(json.dumps({"regional_records":report["records"],"baseline_entities":9,
              "full_rehearsal":full,"total_batches":total_batches,"deferred_no_name":deferred,"countries_sampled":sorted(samples),
              "new_entities":entities,"new_name_versions":len(added),
              "fixture_release_members":len(baseline)+len(added),"idempotent":True,
              "unpublished_isolation":True,"public_map_visible":True,"historical_exclusion":True,
              "production_publication":False}))


if __name__=="__main__":
    main(sys.argv[1])
