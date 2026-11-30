import json
import tempfile
import unittest
from pathlib import Path

from pipelines.h3_growth_cycle import COAST, normalized, query_key, record, historical_report as report


class GrowthCycleTests(unittest.TestCase):
    def test_history_and_bounded_selection(self):
        r = report(limit=3)
        self.assertEqual(r,report(limit=3))
        self.assertEqual(r["unique_research_runs"],4)
        self.assertEqual(r["regional_original_tasks_addressed"],5)
        self.assertEqual(len(r["history"]),5)
        self.assertEqual(r["recorded_distinct_query_texts"],9)
        self.assertEqual(r["recorded_scoped_query_links"],12)
        self.assertEqual(len(r["unaddressed_original_task_ids"]),1)
        self.assertEqual(r["candidate_count"],len(r["selected"])+len(r["suppressed"])+len(r["budget_deferred"]))
        self.assertEqual(len(r["original_gaps"]),6)
        self.assertEqual(r["local_tasks_completed"],0)
        self.assertEqual(r["new_searches_executed_by_planner"],0)
        self.assertEqual(r["canonical_writes"],0)
        self.assertIsNone(r["publication_decision"])
        self.assertTrue(all(g["local_coverage"]["status"]=="not_explored" for g in r["original_gaps"]))
        self.assertLessEqual(len(r["selected"]),3)
        self.assertTrue(r["selected"])
        used = {k for h in r["history"] for k in h["query_keys"]}
        selected = {s["query_key"] for s in r["selected"]}
        self.assertFalse(used & selected)
        self.assertEqual(len(selected),len(r["selected"]))
        self.assertTrue(any(s["reason"]=="prior_scoped_plan" for s in r["suppressed"]))
        self.assertTrue(all(not s["executed"] for s in r["selected"]))
        self.assertTrue(all(s["reference"]["kind"] in {"directory_reference","external_geographic_reference"} for s in r["selected"]))
        self.assertEqual(r["selected"],report(limit=6)["selected"][:3])

    def test_exact_scope_query_duplicate_guard(self):
        self.assertEqual(normalized("  A   B  "),"a b")
        plan = {"task_id":"a","catalog_fingerprint":"x","registry_fingerprint":"y",
                "spatial_scope":"regional","definition_id":"coasts","cell_id":"test",
                "temporal_scope":"all","place_terms":["example"]}
        self.assertEqual(query_key(plan,"A B"),query_key(plan," a  b "))
        self.assertNotEqual(query_key(plan,"A B"),query_key({**plan,"task_id":"b"},"A B"))
        self.assertNotEqual(query_key(plan,"A B"),query_key({**plan,"catalog_fingerprint":"z"},"A B"))
        ledger=[]
        record(ledger,"a",plan,"run1","2026-11-29",["A B"],"candidate")
        with self.assertRaises(ValueError):
            record(ledger,"a",plan,"run2","2026-11-29",[" a  b "],"candidate")

    def test_reject_false_scope(self):
        m=json.loads(COAST.read_bytes())
        m["local_presence_asserted"]=True
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/"record.json"
            path.write_text(json.dumps(m),encoding="utf-8")
            with self.assertRaises(ValueError):
                report(coast_path=path)
        for n in (0,25,True):
            with self.assertRaises(ValueError):
                report(limit=n)
