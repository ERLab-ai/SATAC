import random
import unittest
import h3
from pipelines.h3_foundation import cell_info, point_cell, point_prefilter_bounds


class NaturalPrefilterTests(unittest.TestCase):
    def test_coarse_global_fallback(self):
        for res in range(4):
            self.assertEqual(point_prefilter_bounds(cell_info(point_cell([40,21],res),0)),[-180.,-90.,180.,90.])

    def test_direct_points_and_vertices_in_bounds(self):
        rng=random.Random(271828)
        points=[[180,0],[-180,0],[0,90],[0,-90],[179.999,89.999],
                [-179.999,-89.999],[40,21],[45,25],[50,30]]
        points.extend([[rng.uniform(-180,180),rng.uniform(-90,90)] for _ in range(500)])
        for res in (4,5,7,10,15):
            for p in points:
                info=cell_info(point_cell(p,res),0)
                w,s,e,n=point_prefilter_bounds(info)
                for x,y in [p,*info["boundary_lonlat"]]:
                    self.assertTrue(w<=x<=e and s<=y<=n,(res,p,[x,y],[w,s,e,n]))

    def test_all_pentagons(self):
        for res in (4,7,15):
            for cell in h3.get_pentagons(res):
                info=cell_info(cell,0)
                w,s,e,n=point_prefilter_bounds(info)
                for x,y in info["boundary_lonlat"]:
                    self.assertTrue(w<=x<=e and s<=y<=n)
