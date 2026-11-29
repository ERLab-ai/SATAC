"""KDB and reference index contracts; no publication or research side effects."""
import unittest
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from pipelines.spatial_knowledge_index import (
    build_index, report, cell_view, cells_containing_anchor, load_registry,
    query_plan, review_state)


class SpatialKnowledgeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.index = build_index()
        cls.cells = cls.index["grid"]["cell_inventory"]

    def test_registry_and_full_catalog(self):
        a = report(self.index)
        self.assertEqual(a["definitions"], 52)
        self.assertEqual(a["domains"], 13)
        self.assertEqual(a["articles"], 500)
        self.assertEqual(sum(a["article_assignment_status"].values()), 500)
        self.assertEqual(a["direct_article_links"], 0)
        self.assertEqual(a["completed_cell_reviews"], 0)
        self.assertEqual(a["executed_searches"], 0)
        self.assertEqual(a["cells_with_reference_anchors"] + a["cells_without_reference_anchors"], 2480)
        self.assertEqual(a, report(build_index()))

    def test_reference_links_never_local_or_temporal_claims(self):
        for a in self.index["articles"]:
            self.assertIn(a["spatial_role"], {"unknown", "reference_anchor"})
            self.assertFalse(a["local_presence_asserted"])
            self.assertFalse(a["temporal_extent_asserted"])
            self.assertEqual(a["candidate_cell_ids"], cells_containing_anchor(self.cells, a["anchor"]))
        for cell in self.cells[::50]:
            view = cell_view(self.index, cell["cell_id"])
            self.assertEqual(view["coverage"]["status"], "not_explored")
            self.assertEqual(view["direct_articles"], [])
            self.assertEqual(view["intersecting_articles"], [])
        self.assertEqual(cells_containing_anchor(self.cells, None), [])
        self.assertEqual(cells_containing_anchor(self.cells, [-122.42, 37.77]), [])

    def test_boundary_not_forced_to_one_cell(self):
        c = next(c for c in self.cells if len(c["neighbor_ids"]) == 6)
        ring = c["geometry"]["coordinates"][0]
        point = [(ring[0][i] + ring[1][i])/2 for i in range(2)]
        hits = cells_containing_anchor(self.cells, point)
        self.assertIn(c["cell_id"], hits)
        self.assertGreaterEqual(len(hits), 2)

    def test_planning_and_review_states(self):
        c = self.cells[0]
        r = self.index["registry"]
        p = query_plan(r, c, "watercourses", "cell", "all", ["test scope"])
        self.assertFalse(p["executed"])
        self.assertEqual(p["target_cell_ids"], [c["cell_id"]])
        self.assertEqual(query_plan(r,c,"watercourses","neighbor","all")["target_cell_ids"],c["neighbor_ids"])
        self.assertEqual(query_plan(r,c,"watercourses","external","all")["target_cell_ids"],[])
        self.assertEqual(query_plan(r,c,"watercourses","cell","all")["place_terms"],[])
        with self.assertRaises(ValueError):
            query_plan(r,c,"fossil_record","cell","historical")
        with self.assertRaises(ValueError):
            review_state("no_evidence_found")
        with self.assertRaises(ValueError):
            review_state("not_applicable")
        self.assertEqual(review_state("no_evidence_found", reason="fixture search", search_ref="fixture-1")["status"],"no_evidence_found")

    def test_registry_cycle_rejected(self):
        r = load_registry()
        r["definitions"][0]["parents"] = ["earth_history"]
        with TemporaryDirectory() as d:
            p = Path(d)/"test.json"
            p.write_text(json.dumps(r),encoding="utf-8")
            with self.assertRaisesRegex(ValueError,"cyclic"):
                load_registry(p)
