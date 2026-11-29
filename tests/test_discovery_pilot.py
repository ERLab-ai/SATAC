import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from pipelines.discovery_pilot import MANIFEST, replay, source_key, fingerprint


class DiscoveryPilotTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.report = replay()

    def test_actual_recorded_scopes(self):
        r = self.report
        self.assertEqual(r["external_searches_recorded"], 6)
        self.assertEqual(r["external_searches_executed_by_replay"], 0)
        self.assertEqual(r["unique_input_fingerprints"], 6)
        self.assertEqual(r["source_candidates"], 6)
        self.assertEqual(r["source_access"]["search_snippet_only"], 2)
        self.assertGreaterEqual(r["source_identity_status"]["matched_catalog_url"], 1)
        self.assertEqual(r["new_knowledge_confirmed"], 0)
        self.assertEqual(r["direct_local_claims"], 0)
        self.assertEqual(r["published"], 0)
        self.assertEqual(r, replay())
        for run in r["runs"]:
            self.assertFalse(run["plan"]["executed"])
            self.assertEqual(run["input_fingerprint"], fingerprint(run))
            for s in run["candidates"]:
                self.assertFalse(s["local_presence_asserted"])
                self.assertFalse(s["published"])
                self.assertEqual(s["knowledge_novelty"], "not_assessed")

    def test_empty_index_search_is_not_absence(self):
        r = self.report["local_index_search"]
        self.assertEqual(r["result_count"], 0)
        self.assertEqual(r["outcome"], "no_reference_anchor_match")
        self.assertEqual(r["coverage_status"], "not_explored")

    def test_source_identity(self):
        self.assertEqual(source_key("https://doi.org/10.1371/journal.pone.0049840"),
                         source_key("https://journals.plos.org/plosone/article?id=10.1371%2Fjournal.pone.0049840"))
        self.assertNotEqual(source_key("https://example.org/?id=a"),
                            source_key("https://example.org/?id=b"))

    def test_duplicate_scope_rejected(self):
        m = json.loads(MANIFEST.read_bytes())
        m["runs"].append({**m["runs"][0], "run_id": "different-id"})
        with TemporaryDirectory() as d:
            p = Path(d)/"pilot.json"
            p.write_text(json.dumps(m), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "duplicate research scope"):
                replay(path=p)
