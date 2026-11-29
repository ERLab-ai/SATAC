import unittest
from pipelines.h3_display import edge_parts, boundary_lines

class H3DisplayGeometryTests(unittest.TestCase):
    def test_dateline_both_directions(self):
        for a,b in (([179,10],[-179,12]),([-179,12],[179,10])):
            lines=edge_parts(a,b)
            self.assertEqual(len(lines),2)
            self.assertTrue(all(abs(p[0][0]-p[1][0])<=180 for p in lines))
            self.assertEqual(abs(lines[0][-1][0]),180)
            self.assertEqual(abs(lines[1][0][0]),180)
            self.assertAlmostEqual(lines[0][-1][1],lines[1][0][1])
    def test_mercator_clip(self):
        lines=edge_parts([0,80],[4,90])
        self.assertEqual(len(lines),1)
        self.assertAlmostEqual(lines[0][-1][1],85.05112878)
        self.assertEqual(edge_parts([0,86],[4,89]),[])
        self.assertEqual(edge_parts([0,90],[4,90]),[])
    def test_no_fake_closing_seam(self):
        lines=boundary_lines([(0,179),(1,-179),(-1,-179)])
        self.assertEqual(len(lines),5)
        self.assertTrue(all(abs(p[0][0]-p[1][0])<=180 for p in lines))
