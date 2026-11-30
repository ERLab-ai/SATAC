import unittest
from pathlib import Path
from pipelines.h3_growth import build, context, task, queue, report
from pipelines.h3_foundation import point_cell

class H3GrowthTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.index=build()
        cls.cell=point_cell([46.72,24.64],4)

    def test_sparse_direct_levels(self):
        r=report(self.index)
        self.assertEqual(r["articles"],500)
        self.assertEqual(r["definitions"],52)
        self.assertEqual(r["direct_level_reference_links"],8000)
        self.assertFalse(r["materialized_global_grid"])
        self.assertEqual(len(r["levels"]),16)
        for a in self.index["rows"].values():
            self.assertEqual(a["direct_level_cells"],[point_cell(a["anchor"],i) for i in range(16)])
            self.assertFalse(a["local_presence_asserted"])

    def test_context_does_not_inherit_knowledge(self):
        c=context(self.index,self.cell)
        self.assertIn("riyadh",c["local"]["reference_article_ids"])
        self.assertEqual(c["hierarchy_semantics"],"logical_not_exact_geometric_containment")
        for item in [c["local"],*c["horizontal"],*c["vertical"]]:
            self.assertEqual(item["reference_article_ids"],self.index["by_cell"].get(item["cell_id"],[]))
            self.assertEqual(item["coverage"]["status"],"not_explored")
            self.assertFalse(item["temporal_extent_asserted"])
        self.assertLessEqual(len(c["horizontal"]),6)
        self.assertLessEqual(len(c["vertical"]),8)

    def test_definition_task_scope_and_identity(self):
        t=task(self.index,self.cell,"groundwater","cell","historical",["الرياض"])
        self.assertEqual(t,task(self.index,self.cell,"groundwater","cell","historical",["الرياض"]))
        self.assertNotEqual(t["task_id"],task(self.index,self.cell,"groundwater","neighbor","historical",["الرياض"])["task_id"])
        self.assertIn("water",t["parent_definition_ids"])
        self.assertIn("watercourses",t["sibling_definition_ids"])
        self.assertEqual(t["coverage"]["status"],"not_explored")
        self.assertFalse(t["executed"])
        self.assertIsNone(t["publication_decision"])
        self.assertEqual(task(self.index,self.cell,"groundwater","external")["target_cell_ids"],[])
        with self.assertRaises(ValueError):
            task(self.index,self.cell,"fossil_record","cell","historical")

    def test_queue_bounded_and_deterministic(self):
        a=queue(self.index,4,6)
        self.assertEqual(a,queue(self.index,4,6))
        self.assertEqual(len(a["tasks"]),6)
        self.assertEqual(len({t["cell_id"] for t in a["tasks"]}),6)
        self.assertEqual(a["pool_without_reference_anchors"],a["selection_pool_cells"]-a["pool_with_reference_anchors"])
        self.assertTrue(all(t["coverage"]["status"]=="not_explored" for t in a["tasks"]))
        self.assertEqual(a["executed_searches"],0)
        self.assertEqual(a["completed_reviews"],0)
        with self.assertRaises(ValueError):
            queue(self.index,4,25)

    def test_runtime_context_explicit_inputs(self):
        root=Path(__file__).resolve().parents[1]
        rules=(root/".dockerignore").read_text().splitlines()
        for name in ("requirements-h3-ci.lock.txt","h3_display.py","h3_coverage.py","h3_viewport.py",
                     "h3_foundation.py","audit_spatial_foundation.py","audit_article_catalog.py","article_catalog.py"):
            self.assertIn("!pipelines/"+name,rules)
        self.assertIn("!ontology/",rules)
        self.assertIn("!ontology/h3_grid.v1.json",rules)
        self.assertNotIn("!ontology/**",rules)
        self.assertNotIn("!data/discovery/**",rules)
