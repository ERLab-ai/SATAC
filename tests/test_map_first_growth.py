import unittest
from pipelines.map_first_growth import report


class MapFirstGrowthTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.report = report(4, 12)

    def test_actual_catalog_gap_inventory(self):
        r = self.report
        self.assertEqual(r["legacy_cells_without_article_anchors"], 2343)
        self.assertGreater(r["saudi_directory_cells_without_article_anchors"], 0)
        self.assertEqual(r["saudi_directory_reference_cells"],
                         r["saudi_directory_cells_without_article_anchors"] +
                         r["saudi_directory_cells_with_article_anchors"])

    def test_candidates_are_distinct_direct_hints(self):
        rows = self.report["selected"]
        self.assertTrue(rows)
        self.assertLessEqual(len(rows), 12)
        self.assertEqual(len({x["cell_id"] for x in rows}), len(rows))
        for row in rows:
            self.assertEqual(row["reference_hint"]["source_point_cell"], row["cell_id"])
            self.assertEqual(row["reference_hint"]["collection"], "modern")
            self.assertEqual(row["article_anchor_count"], 0)
            self.assertEqual(row["plan"]["spatial_scope"], "cell")
            self.assertFalse(row["plan"]["local_presence_asserted"])
            self.assertFalse(row["executed"])
            self.assertIsNone(row["publication_decision"])

    def test_no_automatic_dispatch(self):
        self.assertEqual(self.report["executed_searches"], 0)
        self.assertEqual(self.report["canonical_writes"], 0)
