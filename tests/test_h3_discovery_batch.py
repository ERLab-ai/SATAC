import json
import tempfile
import unittest
from pathlib import Path

from pipelines.h3_discovery_batch import MANIFEST, has_phrase, replay, validate_run


class DiscoveryBatchTests(unittest.TestCase):
    def test_drafts_and_cumulative_history(self):
        r = replay()
        self.assertEqual(r, replay())
        self.assertEqual(r["batch_research_runs"], 2)
        self.assertEqual(r["planning_status"],"historical_replay_only")
        self.assertEqual(r["remaining_selected_plans"],[])
        self.assertTrue(all(not x["eligible_for_active_discovery"] for x in r["results"]))
        self.assertEqual(r["results"][1]["scope_review"]["disposition"],"out_of_current_scope")
        self.assertEqual(len(r["results"]), 2)
        kut, coast = r["results"]
        self.assertIn(kut["binding"], {"selected_plan","eligible_regional_context","unlinked_regional_context"})
        self.assertEqual(coast["binding"], "explicit_followup")
        self.assertEqual(len(kut["draft"]["sections"]), 2)
        self.assertEqual(len(coast["draft"]["sections"]), 3)
        self.assertEqual(len(coast["draft"]["sources"]), 4)
        self.assertEqual(r["unique_linked_research_runs"], 5 + int(kut["original_task_id"] is not None))
        self.assertEqual(r["regional_original_tasks_addressed"], 5 + int(kut["original_task_id"] is not None))
        self.assertEqual(len(r["original_gaps"]), 6)
        for row in r["results"]:
            self.assertEqual(row["comparison"]["catalog_articles_compared"], 500)
            self.assertEqual(row["comparison"]["semantic_novelty"], "not_assessed")
            self.assertIsNone(row["draft"]["canonical_article_id"])
            self.assertIsNone(row["draft"]["publication_decision"])
            sources = {s["id"] for s in row["draft"]["sources"]}
            self.assertEqual(sources, {k for s in row["draft"]["sections"] for k in s["source_ids"]})
        self.assertTrue(all(g["local_coverage"]["status"]=="not_explored" for g in r["original_gaps"]))
        self.assertEqual(r["local_tasks_completed"], 0)
        self.assertEqual(r["canonical_writes"], 0)
        self.assertIsNone(r["publication_decision"])

    def test_lexical_boundary(self):
        self.assertTrue(has_phrase("Al-Kut city", "al kut"))
        self.assertFalse(has_phrase("الكويت", "الكوت"))
        self.assertFalse(has_phrase("San Francisco", "San Francisco Bay"))

    def test_reject_false_scope_and_unknown_source(self):
        m = json.loads(MANIFEST.read_bytes())
        m["runs"][0]["local_presence_asserted"] = True
        with self.assertRaises(ValueError):
            validate_run(m["runs"][0])
        m["runs"][0]["local_presence_asserted"] = False
        m["runs"][0]["sections"][0]["source_ids"] = ["missing"]
        with self.assertRaises(ValueError):
            validate_run(m["runs"][0])

    def test_reject_duplicate_run(self):
        m = json.loads(MANIFEST.read_bytes())
        m["runs"].append(dict(m["runs"][0]))
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp)/"batch.json"
            p.write_text(json.dumps(m), encoding="utf-8")
            with self.assertRaises(ValueError):
                replay(path=p)
