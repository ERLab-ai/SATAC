"""Test-only committed access decisions after the real browser journeys, in disposable clone."""
import os
import unittest
from uuid import UUID
import psycopg
from psycopg.conninfo import conninfo_to_dict
from fastapi.testclient import TestClient
from apps.api.main import app
from pipelines.import_genesis_places import uid
from test_literary_combined_release import RELEASE, DB


@unittest.skipUnless(os.environ.get("SATAC_D14_REHEARSAL") == "1", "isolated D14 clone only")
class LiteraryTextAccess(unittest.TestCase):
    def test_existing_explicit_source_decisions(self):
        for key in ("SATAC_ADMIN_TEST_DSN","SATAC_READER_DSN"):
            cfg=conninfo_to_dict(os.environ[key])
            self.assertEqual((cfg.get("dbname"),cfg.get("host")),(DB,"127.0.0.1"))
        client=TestClient(app)
        path="/api/v1/entities/"+str(uid("literary-entity:asha-waddi-hurayra"))
        def get():
            r=client.get(path,params={"release":str(RELEASE),"include_text_readings":"true","include_text_excerpts":"true"})
            self.assertEqual(r.status_code,200,r.text)
            return r.json()
        before=get()
        reading=before["text_readings"][0]
        excerpt=before["text_excerpts"][0]
        with psycopg.connect(os.environ["SATAC_ADMIN_TEST_DSN"]) as conn:
            self.assertEqual(conn.execute("SELECT current_database()").fetchone()[0],DB)
            source=UUID(reading["references"][0]["source_version_id"])
            claim_path="/api/v1/claims/"+reading["claim_id"]
            conn.execute("SET LOCAL ROLE satac_curator")
            conn.execute("SELECT knowledge.revoke_source(%s,'disposable access test','CI')",(source,))
            conn.commit()
            after=get()
            self.assertEqual(after["text_readings"][0]["object_text"],reading["object_text"])
            self.assertNotIn("references",after["text_readings"][0])
            self.assertEqual(after["text_excerpts"],before["text_excerpts"])
            conn.execute("SET LOCAL ROLE satac_curator")
            conn.execute("SELECT knowledge.revoke_embedded_source(%s,'disposable access test','CI')",(source,))
            conn.commit()
            self.assertEqual(get()["text_readings"],[])
            self.assertEqual(get()["text_excerpts"],before["text_excerpts"])
            self.assertEqual(client.get(claim_path,params={"release":str(RELEASE)}).status_code,404)
            # Explicit embedded revocation of the earlier excerpt's distinct source.
            conn.execute("SET LOCAL ROLE satac_curator")
            conn.execute("SELECT knowledge.revoke_embedded_source(%s,'disposable access test','CI')",
                         (UUID(excerpt["references"][0]["source_version_id"]),))
            conn.commit()
            self.assertEqual(get()["text_excerpts"],[])
            self.assertEqual(client.get("/api/v1/claims/"+excerpt["claim_id"],params={"release":str(RELEASE)}).status_code,404)
            self.assertEqual(get()["names"][0]["name"],before["names"][0]["name"])
            self.assertTrue(conn.execute("SELECT knowledge.verify_release(%s)",(RELEASE,)).fetchone()[0])
