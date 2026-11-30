"""Offline tests for bounded research execution and durable query suppression."""
import tempfile
import unittest
from pathlib import Path

from pipelines.live_discovery import open_journal, run


def plan(seed, query):
    return {"seed_id": seed, "query": query}


class LiveDiscoveryTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = Path(self.tmp.name) / "journal.sqlite"
        self.db = open_journal(self.path)
        self.calls = []

    def tearDown(self):
        self.db.close()
        self.tmp.cleanup()

    def provider(self, query, rows):
        self.calls.append((query, rows))
        return [{"doi": "10.1234/example", "evidence_status": "unverified"}], "a" * 64

    def test_preview_never_calls_provider_or_reserves(self):
        result = run(self.db, [plan("a", "alpha")], provider=self.provider)
        self.assertEqual(result["selected"], ["a"])
        self.assertEqual(self.calls, [])
        self.assertEqual(self.db.execute("SELECT count(*) FROM discovery_attempts").fetchone()[0], 0)

    def test_bounded_requests_and_persistent_dedup(self):
        plans = [plan("a", "Alpha"), plan("duplicate", " ALPHA "), plan("b", "beta")]
        result = run(self.db, plans, execute=True, limit=1, provider=self.provider)
        self.assertEqual(result["requests_reserved"], 1)
        self.db.close()
        self.db = open_journal(self.path)
        result = run(self.db, plans, execute=True, limit=1, provider=self.provider)
        self.assertEqual(result["selected"], ["b"])
        self.assertEqual(self.calls, [("Alpha", 5), ("beta", 5)])
        self.assertEqual(run(self.db, plans, execute=True, provider=self.provider)["attempts"], [])
        self.assertEqual(result["canonical_writes"], 0)
        self.assertIsNone(result["publication_decision"])

    def test_empty_and_failed_results_are_distinct(self):
        def fail(query, rows):
            if query == "empty":
                return [], "b" * 64
            raise TimeoutError()
        plans = [plan("a", "empty"), plan("b", "failure")]
        result = run(self.db, plans, execute=True, provider=fail)
        self.assertEqual([a["status"] for a in result["attempts"]], ["no_metadata_found", "failed"])
        self.assertEqual(result["local_tasks_completed"], 0)
        self.assertEqual(run(self.db, plans, execute=True, provider=fail)["attempts"], [])

    def test_budget_validation(self):
        for options in ({"limit": 0}, {"limit": 7}, {"rows": 11}):
            with self.assertRaises(ValueError):
                run(self.db, [], **options)
