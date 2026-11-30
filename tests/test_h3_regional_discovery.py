import json
import tempfile
import unittest
from pathlib import Path
from pipelines.h3_regional_discovery import replay, MANIFEST


class RegionalDiscoveryTests(unittest.TestCase):
    def test_replay_and_bibliography_reuse(self):
        r = replay()
        self.assertEqual(r,replay())
        self.assertEqual(len(r["recorded_runs"]),2)
        self.assertEqual(r["regional_tasks_addressed"],3)
        self.assertEqual(len(r["unexecuted"]),2)
        self.assertEqual(r["local_tasks_completed"],0)
        self.assertEqual(r["catalog_articles_compared_for_url_identity"],500)
        self.assertEqual(r["canonical_writes"],0)
        self.assertIsNone(r["publication_decision"])
        for run in r["recorded_runs"]:
            self.assertEqual(run["regional_coverage"],"partial")
            for t in run["derived_tasks"]:
                self.assertEqual(t["local_coverage"]["status"],"not_explored")
                self.assertEqual(t["regional_task"]["spatial_scope"],"regional")
        h = r["article_previews"]["hatra_kingdom"]
        self.assertEqual((h["sections_before"],h["sections_after"],h["new_source_count"]),(3,4,1))
        self.assertEqual(len(h["article_preview"]["sources"]),3)
        self.assertIn("hatra_kingdom",r["recorded_runs"][1]["source_url_matches"]["unesco"])

    def test_reject_false_local_presence(self):
        m = json.loads(MANIFEST.read_bytes())
        m["runs"][0]["local_presence_asserted"] = True
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)/"record.json"
            path.write_text(json.dumps(m),encoding="utf-8")
            with self.assertRaises(ValueError):
                replay(path=path)
