"""Read the ninth original encyclopedia batch through the existing release API."""
import os
import unittest
from uuid import UUID

import psycopg
from fastapi.testclient import TestClient
from apps.api.main import app
from pipelines.import_regional_atlas import stage,load

FIRST=UUID("a2100000-0000-4000-8000-000000000001")
R=UUID("a2200000-0000-4000-8000-000000000001")

class RegionalAtlasIntegration(unittest.TestCase):
    def test_articles_and_bidirectional_reading(self):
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
                articles=get("/api/v1/articles")["articles"]
                self.assertEqual(len(articles),201)
                self.assertEqual(len([a for a in articles if a["category"]=="المناطق الإدارية"]),13)
                self.assertIn("wadi_dawasir_local",{a["id"] for a in articles})
                for item in load()["articles"]:
                    original=item["article"]
                    row=get("/api/v1/articles/"+original["id"],include_inbound="true")
                    self.assertEqual({k:row["article"][k] for k in original},original)
                    self.assertEqual(len(row["article"]["sections"]),3)
                    self.assertEqual({x["id"] for x in row["related_topics"]},set(original["related"]))
                    self.assertFalse({x["id"] for x in row["related_from"]}&set(original["related"]))
                legacy=get("/api/v1/articles/hail",include_inbound="true")
                self.assertIn("region_hail",{x["id"] for x in legacy["related_from"]})
                self.assertNotIn("region_hail",{x["id"] for x in get("/api/v1/articles/hail",FIRST,include_inbound="true")["related_from"]})
                self.assertIn("region_hail",[x["id"] for x in get("/api/v1/articles",q="منطقة حائل",era="modern")["articles"]])
            finally:
                conn.rollback()
                conn.execute("UPDATE knowledge.current_release SET release_id=%s",(prior,))
                conn.commit()
