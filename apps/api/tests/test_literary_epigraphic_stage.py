"""Actual database staging and public read rehearsal; all changes rolled back."""
import os
import unittest
from uuid import UUID, uuid4
import psycopg
from pipelines.literary_epigraphic_entities import stage


class LiteraryStagingTests(unittest.TestCase):
    def test_disposable_stage_and_release(self):
        release = uuid4()
        with psycopg.connect(os.environ["SATAC_ADMIN_TEST_DSN"]) as conn:
            prior = conn.execute("SELECT release_id FROM knowledge.current_release").fetchone()
            try:
                result = stage(conn)
                self.assertEqual(result, stage(conn))
                versions = [UUID(v) for v in result["staged_versions"]]
                ids = {k: UUID(v) for k,v in result["entities"].items()}
                self.assertEqual(len(set(versions)), 7)
                self.assertEqual(len(set(ids.values())), 5)
                self.assertIsNone(result["publication_decision"])
                self.assertEqual(conn.execute("SELECT count(*) FROM public_read.release_claims WHERE version_id=ANY(%s)", (versions,)).fetchone()[0], 0)
                self.assertEqual(conn.execute("SELECT release_id FROM knowledge.current_release").fetchone(), prior)
                self.assertEqual(conn.execute("SELECT count(*) FROM knowledge.temporal_extent WHERE version_id=ANY(%s)", (versions,)).fetchone()[0], 0)
                self.assertEqual(conn.execute("SELECT count(*) FROM knowledge.geometry_attestation WHERE version_id=ANY(%s)", (versions,)).fetchone()[0], 0)
                # Explicit publisher call in a disposable rollback, not a deployment.
                conn.execute("SET LOCAL ROLE satac_publisher")
                conn.execute("SELECT knowledge.publish(%s,%s)", (release, versions))
                conn.execute("RESET ROLE")
                self.assertTrue(conn.execute("SELECT knowledge.verify_release(%s)", (release,)).fetchone()[0])
                conn.execute("SET LOCAL ROLE satac_reader")
                names = conn.execute("SELECT entity_id,kind FROM public_read.entity_names WHERE release_id=%s", (release,)).fetchall()
                self.assertEqual(dict(names), {ids["asha-maymun"]:"Person", ids["asha-waddi-hurayra"]:"Work",
                    ids["abraha"]:"Person", ids["murayghan-ry506"]:"Artifact", ids["jazm-script"]:"Concept"})
                rows = conn.execute("SELECT payload FROM public_read.release_claims WHERE release_id=%s", (release,)).fetchall()
                payloads = [r[0] for r in rows]
                self.assertEqual(len(payloads), 7)
                links = {(p["subject_id"],p["predicate"],p["object_id"]) for p in payloads if p["predicate"] != "NAME"}
                self.assertEqual(links, {(str(ids["asha-maymun"]),"AUTHORED",str(ids["asha-waddi-hurayra"])),
                    (str(ids["abraha"]),"ATTESTED_BY",str(ids["murayghan-ry506"]))})
                self.assertTrue(all(p.get("references") and not p.get("temporal") and not p.get("geometries")
                    and "verification_status" not in p for p in payloads))
                conn.execute("RESET ROLE")
            finally:
                conn.rollback()
            self.assertEqual(conn.execute("SELECT release_id FROM knowledge.current_release").fetchone(), prior)
            self.assertFalse(conn.execute("SELECT EXISTS(SELECT 1 FROM knowledge.release WHERE id=%s)", (release,)).fetchone()[0])
