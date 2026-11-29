import math
import unittest
import h3
from pipelines.h3_foundation import (load_spec,point_cell,cell_info,build_sparse,
                                     direct_levels,report,RESOLUTIONS)


class H3FoundationTests(unittest.TestCase):
    def test_all_levels_and_global_geometry(self):
        self.assertEqual(load_spec()["generation"],"on_demand")
        for point in ([46.72,24.64],[39.19,21.49],[179.9,0],[-179.9,0],[0,90],[0,-90]):
            ids=direct_levels(point)
            self.assertEqual(len(ids),16)
            for res,cell in zip(RESOLUTIONS,ids):
                self.assertEqual(h3.get_resolution(cell),res)
                info=cell_info(cell)
                self.assertGreater(info["area_km2"],0)
                self.assertEqual(info["boundary_lonlat"][0],info["boundary_lonlat"][-1])
                self.assertEqual(info["hierarchy_semantics"],"logical_not_exact_geometric_containment")
                self.assertEqual(info["spatial_domain"],"unclassified")
                self.assertEqual(info["area_model"],"H3_authalic_sphere")
                for child in info["logical_child_ids"]:
                    self.assertEqual(h3.cell_to_parent(child,res),cell)
                if res==15:
                    self.assertEqual(info["logical_child_ids"],[])
        self.assertEqual(point_cell([180,0],4),point_cell([-180,0],4))
        self.assertEqual(point_cell([70,90],4),point_cell([0,90],4))

    def test_pentagons_and_bounded_expansion(self):
        self.assertEqual(h3.get_num_cells(0),122)
        for res in RESOLUTIONS:
            pentagons=h3.get_pentagons(res)
            self.assertEqual(len(pentagons),12)
            for c in pentagons:
                i=cell_info(c,2)
                self.assertTrue(i["pentagon"])
                self.assertEqual(len(i["logical_child_ids"]),6 if res<15 else 0)
                self.assertLessEqual(len(i["neighbor_ids"]),18)
                self.assertNotIn(c,i["neighbor_ids"])
        normal=point_cell([46.72,24.64],4)
        self.assertFalse(h3.is_pentagon(normal))
        self.assertEqual(len(cell_info(normal)["logical_child_ids"]),7)
        with self.assertRaises(ValueError):
            cell_info(normal,3)

    def test_validate_input(self):
        for point,res in (([0,91],4),([181,0],4),([0,float("nan")],4),
                          ([True,0],4),([0,0],16),([0,0],True),([0,0],-1)):
            with self.assertRaises(ValueError):
                point_cell(point,res)
        with self.assertRaises(ValueError):
            cell_info("bad")

    def test_sparse_reference_links(self):
        for res in (4,15):
            index=build_sparse(res)
            r=report(index)
            self.assertEqual(r["legacy_center_links"],2480)
            self.assertEqual(r["article_anchors"],500)
            self.assertFalse(r["materialized_global_grid"])
            for link in index["legacy_center_links"]:
                self.assertEqual(link["role"],"center_reference_only")
                self.assertFalse(link["geometry_equivalence"])
                self.assertFalse(link["metrics_transferred"])
                self.assertEqual(h3.get_resolution(link["cell_id"]),res)
            for a in index["article_anchors"]:
                self.assertFalse(a["local_presence_asserted"])
                self.assertFalse(a["temporal_extent_asserted"])
                if a["cell_id"]:
                    self.assertEqual(h3.get_resolution(a["cell_id"]),res)
        self.assertEqual(report(build_sparse(4)),report(build_sparse(4)))
