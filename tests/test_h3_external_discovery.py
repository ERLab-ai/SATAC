import json
import tempfile
import unittest
from pathlib import Path

from pipelines.h3_external_discovery import SAMPLE, load, report, assess
from pipelines.h3_foundation import point_cell, cell_info


class H3ExternalDiscoveryTests(unittest.TestCase):
    def test_scoped_reference_discovery(self):
        r = report()
        self.assertEqual(r,report())
        self.assertEqual(r["source_records"],6)
        self.assertEqual(r["previous_regional_tasks_addressed"],4)
        self.assertEqual(r["new_knowledge_searches_executed"],0)
        self.assertEqual(r["local_tasks_completed"],0)
        self.assertEqual(r["canonical_writes"],0)
        self.assertIsNone(r["publication_decision"])
        self.assertEqual({t["definition_id"] for t in r["deferred_tasks"]},{"architecture","coasts"})
        for t in r["deferred_tasks"]:
            self.assertEqual(t["local_coverage"]["status"],"not_explored")
            self.assertEqual(len(t["assessments"]),6)
            for row in t["assessments"]:
                self.assertEqual(point_cell(row["point"],4),row["source_point_cell"])
                self.assertFalse(row["local_presence_asserted"])
                self.assertFalse(row["temporal_extent_asserted"])
                if row["eligible_search_hint"]:
                    self.assertIn(row["source_point_cell"],
                                  [t["cell_id"],*cell_info(t["cell_id"])["neighbor_ids"]])
            for p in t["regional_plans"]:
                self.assertEqual(p["spatial_scope"],"regional")
                self.assertEqual(p["target_cell_ids"],[])
                self.assertFalse(p["executed"])
        coastal = next(t for t in r["deferred_tasks"] if t["definition_id"]=="coasts")
        self.assertNotIn("us-ny-east-river",coastal["eligible_reference_keys"])
        self.assertIn("us-ca-golden-gate",coastal["eligible_reference_keys"])

    def test_feature_class_guard_and_invalid_snapshot(self):
        rows = load()["records"]
        city = next(r for r in rows if r["feature_kind"]=="populated_place")
        self.assertFalse(assess(city,point_cell(city["point"],4),"coasts",4)["eligible_search_hint"])
        data = load()
        data["records"].append(dict(data["records"][0]))
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)/"sample.json"
            path.write_text(json.dumps(data),encoding="utf-8")
            with self.assertRaises(ValueError):
                load(path)
