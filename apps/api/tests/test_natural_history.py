"""Exercise the new real encyclopedia content via its existing public API."""
import os
import unittest
from uuid import UUID

import psycopg
from fastapi.testclient import TestClient
from apps.api.main import app
from pipelines.import_natural_history import stage,load

R=UUID("a1400000-0000-4000-8000-000000000001")

class NaturalHistoryIntegration(unittest.TestCase):
    def test_expansion_and_related_topics(self):
        client=TestClient(app)
        with psycopg.connect(os.environ["SATAC_ADMIN_TEST_DSN"]) as conn:
            prior=conn.execute("SELECT release_id FROM knowledge.current_release").fetchone()[0]
            try:
                ids=stage(conn)
                self.assertEqual(ids,stage(conn))
                members=[r[0] for r in conn.execute("SELECT version_id FROM knowledge.release_member WHERE release_id=%s",(prior,))]
                conn.execute("SELECT knowledge.publish(%s,%s)",(R,members+ids))
                conn.commit()
                def get(path,**params):
                    response=client.get(path,params={"release":str(R),**params})
                    self.assertEqual(response.status_code,200,response.text)
                    return response.json()
                self.assertEqual(len(get("/api/v1/articles")["articles"]),60)
                for item in load()["articles"]:
                    original=item["article"]
                    row=get("/api/v1/articles/"+original["id"])
                    self.assertEqual({k:row["article"][k] for k in original},original)
                    self.assertEqual(len(row["article"]["sections"]),3)
                    self.assertEqual(len(row["article"]["bibliography"]),len(original["sources"]))
                    self.assertEqual({x["id"] for x in row["related_topics"]},set(original["related"]))
                self.assertIn("green_arabia",[x["id"] for x in get("/api/v1/articles",q="البحيرات",era="deep")["articles"]])
                self.assertNotIn("green_arabia",[x["id"] for x in get("/api/v1/articles",era="states")["articles"]])
                self.assertEqual(client.get("/api/v1/articles/green_arabia",params={"release":str(prior)}).status_code,404)
            finally:
                conn.rollback()
                # Keep the real-content archive available for browser coverage, but retain
                # the earlier current release for the exact legacy regression/benchmarks.
                conn.execute("UPDATE knowledge.current_release SET release_id=%s",(prior,))
                conn.commit()
