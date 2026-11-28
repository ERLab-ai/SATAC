"""Integration for the new content batch; previous archive remains immutable."""
import os
import unittest
from uuid import UUID
import psycopg
from fastapi.testclient import TestClient
from apps.api.main import app
from pipelines.import_watersheds_coasts_biodiversity import load,stage

FIRST=UUID("a3100000-0000-4000-8000-000000000001")
R=UUID("a3200000-0000-4000-8000-000000000001")

class WatershedsCoastsBiodiversityIntegration(unittest.TestCase):
    def test_articles_and_periods(self):
        client=TestClient(app)
        with psycopg.connect(os.environ["SATAC_ADMIN_TEST_DSN"]) as conn:
            prior=conn.execute("SELECT release_id FROM knowledge.current_release").fetchone()[0]
            try:
                ids=stage(conn)
                self.assertEqual(ids,stage(conn))
                members=[r[0] for r in conn.execute("SELECT version_id FROM knowledge.release_member WHERE release_id=%s",(FIRST,))]
                conn.execute("SELECT knowledge.publish(%s,%s)",(R,members+ids))
                conn.commit()
                def get(path,release=R,**params):
                    response=client.get(path,params={"release":str(release),**params})
                    self.assertEqual(response.status_code,200,response.text)
                    return response.json()
                result=get("/api/v1/articles",include_periods="true",include_timeline="true")
                self.assertEqual(len(result["articles"]),376)
                self.assertEqual(len(result["periods"]),60)
                self.assertEqual(len(result["timeline"]),70)
                self.assertEqual(result["periods"][0]["start"],900000000)
                self.assertEqual(len(get("/api/v1/articles",FIRST,include_periods="true")["periods"]),60)
                for item in load()["articles"]:
                    original=item["article"]
                    row=get("/api/v1/articles/"+original["id"],include_related_anchors="true")
                    self.assertEqual({k:row["article"][k] for k in original},original)
                    self.assertEqual({x["id"] for x in row["related_topics"]},set(original["related"]))
                    self.assertEqual(len(row["related_anchors"]),len(original["related"]))
                    self.assertTrue(row["article"]["bibliography"])
                self.assertIn("al_wajh_carbonate_lagoon",[x["id"] for x in get("/api/v1/articles",q="منصة الوجه الكربوناتية",era="modern")["articles"]])
                self.assertNotIn("al_wajh_carbonate_lagoon",{x["id"] for x in get("/api/v1/articles",FIRST)["articles"]})
            finally:
                conn.rollback()
                conn.execute("UPDATE knowledge.current_release SET release_id=%s",(prior,))
                conn.commit()
