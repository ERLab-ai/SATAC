import math
import unittest
from pipelines.multiscale_grid import (load_spec,build,report,grid,ident,point_cell,
    rect_area_km2,overlap,tile_bounds)


class MultiscaleGridTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.index=build()
        cls.tiles=cls.index["tiles"]

    def test_inventory_and_parent_partition(self):
        r=report(self.index)
        self.assertEqual([r["levels"][str(i)]["cells"] for i in range(3)],[224,896,3584])
        self.assertEqual(r["tiles_total"],4704)
        self.assertEqual(r["legacy_cells_preserved"],2480)
        self.assertEqual(r["legacy_cells_with_complete_crosswalk"],2480)
        self.assertEqual(r["article_anchors"],500)
        self.assertEqual(r["land_sea_classification"],"not_run_no_verified_land_mask")
        self.assertEqual(r,report(build()))
        for t in self.tiles.values():
            self.assertEqual(t["spatial_domain"],"unclassified")
            if t["children_ids"]:
                kids=[self.tiles[k] for k in t["children_ids"]]
                self.assertEqual(len(kids),4)
                self.assertTrue(all(k["parent_id"]==t["id"] for k in kids))
                self.assertAlmostEqual(math.fsum(k["area_km2"] for k in kids),t["area_km2"],places=6)
            for n in t["neighbor_ids"]:
                self.assertIn(t["id"],self.tiles[n]["neighbor_ids"])

    def test_half_open_boundary_and_parent(self):
        s=load_spec()
        self.assertIsNone(point_cell(s,[64,20],2))
        self.assertIsNone(point_cell(s,[32,38],2))
        self.assertIsNone(point_cell(s,[float("nan"),20],2))
        self.assertIsNone(point_cell(s,["32",20],2))
        for p in ([32,10],[39,21.5],[50.1,26.3]):
            ids=[point_cell(s,p,i) for i in range(3)]
            self.assertEqual(self.tiles[ids[2]]["parent_id"],ids[1])
            self.assertEqual(self.tiles[ids[1]]["parent_id"],ids[0])
        self.assertNotEqual(point_cell(s,[39.49,21.5],2),point_cell(s,[39.5,21.5],2))

    def test_crosswalk_not_identity_or_claim(self):
        self.assertEqual(len({r["legacy_id"] for r in self.index["legacy_crosswalk"]}),2480)
        for r in self.index["legacy_crosswalk"]:
            self.assertEqual(r["role"],"index_geometry_overlap_only")
            self.assertTrue(r["targets"])
            for h in r["targets"]:
                self.assertGreater(h["overlap_degree2"],0)
                self.assertEqual(self.tiles[h["target_id"]]["level"],2)
        for r in self.index["article_anchors"]:
            self.assertEqual(r["role"],"reference_anchor_only")
            self.assertFalse(r["local_presence_asserted"])
            self.assertIn(len(r["tile_ids"]),(0,3))

    def test_geometry_math(self):
        self.assertGreater(rect_area_km2([0,0,1,1]),rect_area_km2([0,30,1,31]))
        self.assertAlmostEqual(overlap([(0,0),(2,0),(2,2),(0,2)],[1,0,3,1]),1)
        self.assertEqual(overlap([(0,0),(2,0),(2,2),(0,2)],[2,0,3,1]),0)
        self.assertEqual(tile_bounds(0,106,50),[32,10,34,12])
