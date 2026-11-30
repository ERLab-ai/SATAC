import unittest
from pipelines.h3_directory_hints import report
from pipelines.h3_foundation import point_cell, cell_info


class H3DirectoryHintsTests(unittest.TestCase):
    def test_directory_hints_preserve_scope(self):
        result = report()
        self.assertEqual(result, report())
        self.assertEqual(result["source_records_indexed"],513)
        self.assertEqual(len(result["tasks"]),6)
        self.assertEqual(result["executed_external_searches"],0)
        for t in result["tasks"]:
            self.assertFalse(t["executed"])
            self.assertEqual(t["coverage"]["status"],"not_explored")
            self.assertIsNone(t["publication_decision"])
            for field in ("direct_directory_hints","neighbor_directory_hints"):
                for entry in t[field]:
                    self.assertTrue(entry["name"])
                    self.assertFalse(entry["local_presence_asserted"])
                    self.assertFalse(entry["temporal_extent_asserted"])
                    self.assertEqual(point_cell(entry["source_point_lonlat"],4),entry["source_point_cell"])
                    if field == "direct_directory_hints":
                        self.assertEqual(entry["source_point_cell"],t["cell_id"])
                    else:
                        self.assertIn(entry["source_point_cell"],cell_info(t["cell_id"])["neighbor_ids"])
        self.assertTrue(any(t["article_anchor_hints"] for t in result["tasks"]))
