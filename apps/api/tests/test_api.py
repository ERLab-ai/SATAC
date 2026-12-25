import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from apps.api.main import app

P="00000000-0000-0000-0000-000000000001"
C1="10000000-0000-0000-0000-000000000001"
C2="10000000-0000-0000-0000-000000000002"
C3="10000000-0000-0000-0000-000000000003"
R1="40000000-0000-0000-0000-000000000001"
R2="40000000-0000-0000-0000-000000000002"


class ApiIntegration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client=TestClient(app)

    def get(self,path,params=None,status=200):
        r=self.client.get(path,params=params)
        self.assertEqual(r.status_code,status,r.text)
        return r.json()

    def test_health_and_openapi(self):
        self.assertEqual(self.get("/health"),{"status":"ok"})
        paths=self.get("/openapi.json")["paths"]
        self.assertIn("/api/v1/map/features",paths)
        self.assertFalse(any(p.startswith("/internal") for p in paths))

    def test_releases(self):
        r=self.get("/api/v1/releases",{"limit":1})
        self.assertEqual(r["releases"][0]["release_id"],R1)
        self.assertEqual(r["next_after"],R1)
        second=self.get("/api/v1/releases",{"after":R1})
        self.assertTrue(second["releases"][0]["is_current"])

    def test_unsourced_claim_no_admin_fields(self):
        r=self.get("/api/v1/claims/"+C1)
        self.assertEqual(r["release_id"],R2)
        row=r["claim"]
        self.assertEqual(set(row),{"claim_id","version_id","subject_id","predicate","object_id","scientific_note","temporal","geometries"})
        self.assertEqual(len(row["geometries"]),1)
        self.assertEqual(row["scientific_note"],"Approximate fixture")

    def test_available_reference_and_restricted_source(self):
        row=self.get("/api/v1/claims/"+C2)["claim"]
        self.assertEqual(len(row["references"]),1)
        self.assertEqual(row["references"][0]["title"],"Example source")
        self.assertEqual(row["references"][0]["locator"],"p. 1")
        self.assertEqual(row["references"][0]["stance"],"context")

    def test_withdrawal_in_historical_release(self):
        self.get("/api/v1/claims/"+C3,{"release":R1},404)
        self.get("/api/v1/claims/"+C1,{"release":"40000000-0000-0000-0000-000000000099"},404)

    def test_deep_time_exact_strings(self):
        row=self.get("/api/v1/claims/"+C2)["claim"]
        self.assertEqual(row["temporal"]["start_low"],"-999999999999999999999999999999")
        r=self.get("/api/v1/relations",{"entity_id":P,"as_of":row["temporal"]["start_low"]})
        self.assertEqual([x["claim_id"] for x in r["claims"]],[C2])

    def test_time_filters(self):
        def ids(**kw):
            return [r["claim_id"] for r in self.get("/api/v1/relations",{"entity_id":P,**kw})["claims"]]
        self.assertEqual(ids(as_of="450",certainty="possible"),[C1])
        self.assertEqual(ids(as_of="450",certainty="certain"),[])
        self.assertEqual(ids(as_of="550",certainty="certain"),[C1])
        self.assertEqual(ids(**{"from":"600","to":"650"}),[C1])

    def test_dated_entity_profile(self):
        place="00000000-0000-0000-0000-000000000002"
        path="/api/v1/entities/"+place+"/dated-profile"
        params={"release":R1,"as_of":"550","certainty":"certain"}
        r=self.get(path,params)
        self.assertEqual(r["release_id"],R1)
        self.assertEqual(r["entity_id"],place)
        self.assertEqual(r["profile_semantics"],"explicit_dated_assertions_only")
        self.assertEqual(r["knowledge_coverage"],"not_assessed")
        for k in ("identity_classification_asserted","historical_change_asserted","causality_asserted"):
            self.assertFalse(r[k])
        self.assertEqual(len(r["records"]),1)
        row=r["records"][0]
        self.assertEqual((row["claim_id"],row["predicate"],row["direction"],row["dimension"]),
                         (C1,"BORN_IN","in","people_and_settlement"))
        self.assertEqual(row["subject_id"],P)
        self.assertEqual(row["object_id"],place)
        self.assertNotIn("geometries",row)
        self.assertNotIn("publication_status",row)
        self.assertTrue(r["complete"])
        self.assertEqual(self.get(path,{**params,"as_of":"700"})["records"],[])
        self.assertEqual(self.get(path,{**params,"as_of":"450"})["records"],[])
        self.assertEqual(len(self.get(path,{**params,"as_of":"450","certainty":"possible"})["records"]),1)
        other="/api/v1/entities/00000000-0000-0000-0000-000000000003/dated-profile"
        deep="-999999999999999999999999999999"
        record=self.get(other,{"release":R1,"as_of":deep})["records"][0]
        self.assertEqual(record["claim_id"],C2)
        self.assertEqual(record["temporal"]["start_low"],deep)
        self.assertEqual([x["title"] for x in record["references"]],["Example source"])
        self.assertEqual(record["references"][0]["stance"],"context")
        self.assertEqual(self.get(other,params)["records"],[]) # withdrawn C3 cannot reappear
        person="/api/v1/entities/"+P+"/dated-profile"
        wide={"release":R1,"from":deep,"to":"650","limit":1}
        page=self.get(person,wide)
        self.assertFalse(page["complete"])
        self.assertEqual(page["records"][0]["direction"],"out")
        second=self.get(person,{**wide,"after":page["next_after"]})
        self.assertTrue(second["complete"])
        self.assertEqual({page["records"][0]["claim_id"],second["records"][0]["claim_id"]},{C1,C2})
        self.get(path,{"release":R1},422)
        self.get(path,{**params,"from":"501","to":"600"},422)
        self.get(path,{**params,"limit":51},422)
        self.get(path,{"as_of":"550"},422)
        self.get(path,{**params,"release":"40000000-0000-0000-0000-000000000099"},404)

    def test_dated_entity_profile_comparison(self):
        path="/api/v1/entities/"+P+"/dated-profile-comparison"
        params={"release":R1,"as_of":"550","certainty":"certain"}
        r=self.get(path,{**params,"compare_as_of":"560"})
        self.assertEqual(r["release_id"],R1)
        self.assertEqual(r["entity_id"],P)
        self.assertEqual(r["comparison_semantics"],"observed_dated_claim_versions_only")
        self.assertEqual(r["knowledge_coverage"],"not_assessed")
        self.assertTrue(r["complete"])
        for k in ("identity_classification_asserted","historical_change_asserted","continuity_asserted","causality_asserted"):
            self.assertFalse(r[k])
        self.assertEqual(r["left"]["records"],r["right"]["records"])
        version=r["left"]["records"][0]["version_id"]
        self.assertEqual(r["shared_observed_version_ids"],[version])
        self.assertEqual(r["left_only_observed_version_ids"],[])
        self.assertEqual(r["right_only_observed_version_ids"],[])
        r=self.get(path,{**params,"compare_as_of":"700"})
        self.assertEqual(r["right"]["records"],[])
        self.assertEqual(r["left_only_observed_version_ids"],[version])
        self.assertEqual(r["shared_observed_version_ids"],[])
        deep="-999999999999999999999999999999"
        r=self.get(path,{**params,"compare_as_of":deep})
        self.assertEqual(r["right"]["records"][0]["claim_id"],C2)
        self.assertEqual(r["right"]["records"][0]["temporal"]["start_low"],deep)
        self.assertEqual([x["title"] for x in r["right"]["records"][0]["references"]],["Example source"])
        self.assertEqual(r["right_only_observed_version_ids"],[r["right"]["records"][0]["version_id"]])
        r=self.get(path,{"release":R1,"from":deep,"to":"650","compare_as_of":deep,"limit":1})
        self.assertFalse(r["complete"])
        self.assertFalse(r["left"]["complete"])
        self.assertTrue(r["right"]["complete"])
        self.assertEqual(r["shared_observed_version_ids"],[])
        # A right-only observed version can still occur on the unshown left page.
        self.assertEqual(r["right_only_observed_version_ids"],[r["right"]["records"][0]["version_id"]])
        for extra in ({},{"compare_as_of":"550"},{"compare_from":"550","compare_to":"550"},
                      {"compare_from":"601"},{"compare_from":"700","compare_to":"601"},
                      {"compare_as_of":"560","compare_from":"501","compare_to":"600"},
                      {"compare_as_of":"560","limit":51}):
            self.get(path,{**params,**extra},422)
        self.get(path,{"as_of":"550","compare_as_of":"560"},422)
        self.get(path,{**params,"release":"40000000-0000-0000-0000-000000000099","compare_as_of":"560"},404)

    def test_keyset_and_direction(self):
        r=self.get("/api/v1/relations",{"entity_id":P,"direction":"out","limit":1,"max_depth":1})
        self.assertEqual([x["claim_id"] for x in r["claims"]],[C1])
        r2=self.get("/api/v1/relations",{"entity_id":P,"release":r["release_id"],"after":r["next_after"],"limit":1})
        self.assertEqual([x["claim_id"] for x in r2["claims"]],[C2])
        self.assertIsNone(r2["next_after"])
        self.assertEqual(self.get("/api/v1/relations",{"entity_id":P,"direction":"in"})["claims"],[])
        self.get("/api/v1/relations",{"entity_id":P,"after":r["next_after"]},422)
        self.get("/api/v1/relations",{"entity_id":P,"max_depth":2},422)

    def test_map_bbox_lens_and_withdrawal(self):
        r=self.get("/api/v1/map/features",{"bbox":"38,20,41,23","lens":"location","release":R1,"as_of":"550"})
        self.assertEqual(r["type"],"FeatureCollection")
        self.assertEqual(len(r["features"]),1)
        self.assertEqual(r["features"][0]["geometry"]["coordinates"],[39,21])
        self.assertEqual(self.get("/api/v1/map/features",{"bbox":"38,20,41,23","lens":"trade"})["features"],[])

    def test_h3_neighborhood_navigation(self):
        from pipelines.h3_foundation import point_cell,cell_info
        for point,res in (([39,21],7),([179.99,0],5),([0,90],0),([39,21],15)):
            cell=point_cell(point,res)
            info=cell_info(cell,1)
            r=self.get("/api/v1/h3/cells/"+cell+"/neighborhood",{"release":R1})
            self.assertEqual(r["release_id"],R1)
            self.assertEqual(r["cells"][0]["cell_id"],cell)
            self.assertEqual(r["cells"][0]["relation"],"selected")
            self.assertEqual({x["cell_id"] for x in r["cells"][1:]},set(info["neighbor_ids"]))
            self.assertTrue(all(x["resolution"]==res for x in r["cells"]))
            self.assertEqual(r["knowledge_coverage"],"not_assessed")
            self.assertFalse(r["local_presence_asserted"])
            self.assertFalse(r["reference_included"])
            self.assertIsNone(r["scanned_articles"])
            self.assertTrue(all("anchor_counts_by_category" not in x for x in r["cells"]))
            self.assertEqual([x["resolution"] for x in r["scale_options"]],[n for n in (res-1,res+1) if 0<=n<=15])
            for x in r["scale_options"]:
                self.assertEqual(x["cell_id"],point_cell(info["center_lonlat"],x["resolution"]))
                self.assertNotIn("anchor_counts_by_category",x)
        path="/api/v1/h3/cells/"+point_cell([39,21],7)+"/neighborhood"
        self.get(path,{"release":"40000000-0000-0000-0000-000000000099"},404)
        self.get("/api/v1/h3/cells/invalid/neighborhood",{"release":R1},422)

    def test_h3_dated_comparison(self):
        from pipelines.h3_foundation import point_cell
        cell=point_cell([39,21],7)
        path="/api/v1/h3/cells/"+cell+"/dated-comparison"
        def compare(**kw):
            return self.get(path,{"release":R1,"as_of":"550","certainty":"certain",**kw})
        r=compare(compare_as_of="700")
        self.assertEqual(r["mode"],"time")
        self.assertEqual(r["left"]["cell_id"],cell)
        self.assertEqual(r["right"]["cell_id"],cell)
        self.assertEqual([x["claim_id"] for x in r["left"]["records"]],[C1])
        self.assertEqual(r["right"]["records"],[])
        self.assertEqual(r["shared_observed_version_ids"],[])
        self.assertTrue(r["complete"])
        self.assertFalse(r["historical_change_asserted"])
        self.assertFalse(r["local_presence_asserted"])
        r=compare(compare_as_of="560")
        self.assertEqual(r["shared_observed_version_ids"],[r["left"]["records"][0]["version_id"]])
        self.assertEqual(r["right"]["records"],r["left"]["records"])
        r=compare(compare_cell=point_cell([40,22],7)) # restricted point
        self.assertEqual(r["mode"],"place")
        self.assertEqual(r["right"]["records"],[])
        self.assertEqual(r["right"]["as_of"],"550")
        r=compare(compare_from="601",compare_to="650")
        self.assertEqual(r["right"]["from"],"601")
        for kw in ({},{"compare_as_of":"550"},{"compare_from":"601"},
                   {"compare_cell":cell},{"compare_cell":point_cell([39,21],6)},
                   {"compare_cell":point_cell([40,22],7),"compare_as_of":"700"},
                   {"compare_as_of":"700","compare_from":"601","compare_to":"650"}):
            self.get(path,{"release":R1,"as_of":"550",**kw},422)
        self.get(path,{"release":R1,"compare_as_of":"700"},422)
        self.get(path,{"release":"40000000-0000-0000-0000-000000000099","as_of":"550","compare_as_of":"700"},404)

    def test_h3_extent_comparison(self):
        import json
        from uuid import UUID
        from pipelines.h3_foundation import point_cell
        cell=point_cell([39,21],7)
        path="/api/v1/h3/cells/"+cell+"/dated-comparison"
        params={"release":R1,"as_of":"550","compare_as_of":"560","compare_kind":"extents"}
        r=self.get(path,params)
        self.assertEqual(r["evidence_kind"],"extents")
        self.assertEqual(r["comparison_semantics"],"observed_extent_claim_versions_only")
        self.assertEqual(r["left"]["records"],[])
        self.assertEqual(r["right"]["records"],[])
        self.assertEqual(r["left"]["geometry_model"],"regional_spherical_intersection_v1")
        self.assertFalse(r["historical_change_asserted"])
        self.assertFalse(r["local_presence_asserted"])
        self.assertEqual(r["left"]["unsupported_extents"],0)
        self.get(path,{**params,"compare_kind":"all"},422)
        coarse="/api/v1/h3/cells/"+point_cell([39,21],2)+"/dated-comparison"
        self.get(coarse,params,422)
        # Public projection fixture only: actual spherical intersection, same
        # transaction for both pages, deliberate cursor and skipped geometry.
        fixture={"claim_id":C1,"version_id":"20000000-0000-0000-0000-000000000001",
                 "subject_id":P,"predicate":"LIVED_IN","object_text":"fixture",
                 "geometries":[{"role":"trade","precision":"approximate","geometry":{"type":"LineString","coordinates":[[38.9,21],[39.1,21]]}},
                               {"role":"distribution","precision":"approximate","geometry":{"type":"LineString","coordinates":[[-179,0],[179,0]]}}],
                 "internal_test_field":"never emitted"}
        row={"raw":json.dumps(fixture)}
        cursor=fixture["version_id"]
        with patch("apps.api.main.query_claims",side_effect=[(UUID(R1),[row],cursor),(UUID(R1),[row],None)]) as query:
            r=self.get(path,params)
            self.assertIs(query.call_args_list[0].args[0],query.call_args_list[1].args[0])
        self.assertFalse(r["complete"])
        self.assertFalse(r["left"]["complete"])
        self.assertTrue(r["right"]["complete"])
        self.assertEqual(r["shared_observed_version_ids"],[cursor])
        for side in ("left","right"):
            self.assertEqual(r[side]["unsupported_extents"],1)
            self.assertEqual(r[side]["records"][0]["extents"],[{"role":"trade","precision":"approximate","geometry_type":"LineString","spatial_match":"intersects_including_boundary"}])
            self.assertNotIn("internal_test_field",r[side]["records"][0])
            self.assertNotIn("geometries",r[side]["records"][0])

    def test_h3_dated_points(self):
        from pipelines.h3_foundation import point_cell
        def page(point,**kw):
            cell=point_cell(point,7)
            return self.get("/api/v1/h3/cells/"+cell+"/dated-points",{"release":R1,**kw})
        r=page([39,21],as_of="550",certainty="certain")
        self.assertEqual(r["role"],"dated_claim_location_point")
        self.assertEqual(r["release_id"],R1)
        self.assertFalse(r["local_presence_asserted"])
        self.assertEqual([x["claim_id"] for x in r["records"]],[C1])
        self.assertEqual([p["geometry"]["coordinates"] for p in r["records"][0]["points"]],[[39,21]])
        self.assertEqual(r["records"][0]["points"][0]["precision"],"approximate")
        self.assertTrue(r["complete"])
        self.assertEqual(page([39,21],as_of="450",certainty="certain")["records"],[])
        self.assertEqual([x["claim_id"] for x in page([39,21],as_of="450",certainty="possible")["records"]],[C1])
        self.assertEqual(page([39,21],as_of="700")["records"],[])
        self.assertEqual(page([40,22],as_of="550")["records"],[]) # restricted point
        self.assertEqual(page([39.5,21],as_of="550")["records"],[]) # different cell
        self.assertEqual([x["claim_id"] for x in page([39,21],**{"from":"600","to":"650"})["records"]],[C1])
        deep="-999999999999999999999999999999"
        for lon in (179,-179):
            r=page([lon,0],as_of=deep)
            self.assertEqual([x["claim_id"] for x in r["records"]],[C2])
            self.assertEqual([p["geometry"]["coordinates"] for p in r["records"][0]["points"]],[[lon,0]])
            self.assertEqual(r["records"][0]["temporal"]["start_low"],deep)
            self.assertEqual(len(r["records"][0]["references"]),1)
        path="/api/v1/h3/cells/"+point_cell([39,21],7)+"/dated-points"
        for q in ({},{"as_of":"1.5"},{"as_of":"550","from":"500","to":"600"},{"from":"600","to":"500"}):
            self.get(path,{"release":R1,**q},422)
        self.get(path,{"release":"40000000-0000-0000-0000-000000000099","as_of":"550"},404)
        self.get("/api/v1/h3/cells/invalid/dated-points",{"release":R1,"as_of":"550"},422)

    def test_h3_regional_extent_geometry(self):
        # Real PostGIS/H3 geometry, with explicitly synthetic shapes; no writes.
        from apps.api.main import reader
        from apps.api.h3_extents import regional_cell_polygon,match_extents
        from pipelines.h3_foundation import point_cell,cell_info
        cell=point_cell([39,21],7)
        polygon=regional_cell_polygon(cell_info(cell,0))
        self.assertIsNotNone(polygon)
        def g(kind,coords):
            return {"geometry":{"type":kind,"coordinates":coords}}
        def box(x,y,d):
            return [[x-d,y-d],[x+d,y-d],[x+d,y+d],[x-d,y+d],[x-d,y-d]]
        shapes=[g("LineString",[[38.9,21],[39.1,21]]),
                g("Polygon",[box(39,21,.1)]),
                g("LineString",[[40,22],[40.1,22]]),
                g("Polygon",[box(39,21,.2),box(39,21,.05)[::-1]]),
                g("LineString",[[-179,0],[179,0]]),
                g("Point",[39,21]),
                g("MultiLineString",[[[38.9,21],[39.1,21]],[[40,22],[40.1,22]]])]
        with reader() as conn:
            matched,skipped=match_extents(conn,polygon,shapes)
        self.assertEqual(matched,[0,1,6])
        self.assertEqual(skipped,1)
        self.assertIsNone(regional_cell_polygon(cell_info(point_cell([39,21],2),0)))
        self.assertIsNone(regional_cell_polygon(cell_info(point_cell([179.99,0],7),0)))
        self.assertIsNone(regional_cell_polygon(cell_info(point_cell([0,85],7),0)))

    def test_h3_dated_extents_contract(self):
        import json
        from uuid import UUID
        from pipelines.h3_foundation import point_cell
        path="/api/v1/h3/cells/"+point_cell([39,21],7)+"/dated-extents"
        r=self.get(path,{"release":R1,"as_of":"550"})
        self.assertEqual(r["records"],[]) # existing fixture contains points, not extents
        self.assertEqual(r["geometry_model"],"regional_spherical_intersection_v1")
        self.assertTrue(r["complete"])
        self.assertFalse(r["local_presence_asserted"])
        self.get(path,{"release":R1},422)
        self.get(path,{"release":R1,"from":"600","to":"500"},422)
        self.get(path,{"release":"40000000-0000-0000-0000-000000000099","as_of":"550"},404)
        coarse="/api/v1/h3/cells/"+point_cell([39,21],2)+"/dated-extents"
        self.get(coarse,{"release":R1,"as_of":"550"},422)
        # A synthetic already-masked projection tests response and pagination
        # with the actual geometry operator, not the publication pipeline.
        fixture={"claim_id":C1,"version_id":"20000000-0000-0000-0000-000000000001",
                 "subject_id":P,"predicate":"LIVED_IN","object_text":"fixture",
                 "geometries":[{"role":"trade","precision":"approximate","geometry":{"type":"LineString","coordinates":[[38.9,21],[39.1,21]]}},
                               {"role":"sovereignty","precision":"approximate","geometry":{"type":"LineString","coordinates":[[40,22],[40.1,22]]}}],
                 "internal_test_field":"never emitted"}
        cursor=fixture["version_id"]
        with patch("apps.api.main.query_claims",return_value=(UUID(R1),[{"raw":json.dumps(fixture)}],cursor)) as query:
            r=self.get(path,{"release":R1,"from":"501","to":"600","certainty":"possible"})
            self.assertEqual(query.call_args.args[5],"possible")
        self.assertEqual(r["next_after"],cursor)
        self.assertFalse(r["complete"])
        self.assertEqual(r["records"][0]["extents"],[{"role":"trade","precision":"approximate","geometry_type":"LineString","spatial_match":"intersects_including_boundary"}])
        self.assertNotIn("geometries",r["records"][0])
        self.assertNotIn("internal_test_field",r["records"][0])

    def test_cross_antimeridian(self):
        r=self.get("/api/v1/map/features",{"bbox":"170,-10,-170,10"})
        self.assertEqual(sorted(f["geometry"]["coordinates"][0] for f in r["features"]),[-179,179])

    def test_bad_query(self):
        for q in ({"bbox":"0,0,1,100"},{"bbox":"nan,0,1,2"},{"bbox":"0,0,1,2","as_of":"0","from":"1","to":"2"},{"bbox":"0,0,1,2","from":"1"},{"bbox":"0,0,1,2","as_of":"1.5"},{"bbox":"0,0,1,2","certainty":"certain"}):
            self.get("/api/v1/map/features",q,422)

    def test_reject_elevated_login(self):
        with patch.dict(os.environ,{"SATAC_READER_DSN":os.environ["SATAC_ADMIN_TEST_DSN"]}):
            self.assertEqual(self.get("/health",status=503)["error"]["code"],"reader_configuration_invalid")


if __name__=="__main__":
    unittest.main()
