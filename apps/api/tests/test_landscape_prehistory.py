"""Read the second original encyclopedia batch through the existing release API."""
import os
import unittest
from uuid import UUID

import psycopg
from fastapi.testclient import TestClient
from apps.api.main import app
from pipelines.import_landscape_prehistory import stage,load

FIRST=UUID("a1400000-0000-4000-8000-000000000001")
R=UUID("a1500000-0000-4000-8000-000000000001")

class LandscapePrehistoryIntegration(unittest.TestCase):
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
                self.assertEqual(len(get("/api/v1/articles")["articles"]),72)
                for item in load()["articles"]:
                    original=item["article"]
                    row=get("/api/v1/articles/"+original["id"],include_inbound="true")
                    self.assertEqual({k:row["article"][k] for k in original},original)
                    self.assertEqual(len(row["article"]["sections"]),3)
                    self.assertEqual({x["id"] for x in row["related_topics"]},set(original["related"]))
                    self.assertFalse({x["id"] for x in row["related_from"]}&set(original["related"]))
                legacy=get("/api/v1/articles/stones_khaybar",include_inbound="true")
                self.assertIn("khaybar_natah",{x["id"] for x in legacy["related_from"]})
                self.assertNotIn("khaybar_natah",{x["id"] for x in get("/api/v1/articles/stones_khaybar",FIRST,include_inbound="true")["related_from"]})
                self.assertIn("al_wusta",[x["id"] for x in get("/api/v1/articles",q="الوسطى",era="deep")["articles"]])
            finally:
                conn.rollback()
                conn.execute("UPDATE knowledge.current_release SET release_id=%s",(prior,))
                conn.commit()
