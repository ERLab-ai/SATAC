import importlib.util
import unittest
from pipelines.h3_viewport import normalize_bounds,plan_viewport,preview,h3_preview,MAX_CELLS,MAX_SAMPLES


class ViewportPlanningTests(unittest.TestCase):
    def test_wrapped_bounds_and_world(self):
        self.assertEqual(normalize_bounds([170,-20,-170,20]),[170,-20,190,20])
        self.assertEqual(normalize_bounds([-190,-20,-170,20]),[170,-20,190,20])
        p=plan_viewport([-180,-90,180,90],24)
        self.assertEqual(p['effective_resolution'],0)
        self.assertTrue(p['latitude_clipped'])
        self.assertEqual(p['sampling_count'],MAX_SAMPLES)
        self.assertTrue(all(-180<=x<180 and -86<y<86 for x,y in p['sampling_points']))

    def test_resolution_and_invalid_inputs(self):
        lo=plan_viewport([38,20,40,22],4)
        hi=plan_viewport([39.18999,21.48999,39.19001,21.49001],24)
        self.assertEqual(lo['requested_resolution'],4)
        self.assertEqual(hi['effective_resolution'],15)
        for bounds in ([0,0,0,1],[0,20,10,10],[0,0,361,1],[0,86,10,90],[float('nan'),0,1,1]):
            with self.assertRaises(ValueError):
                plan_viewport(bounds,4)
        with self.assertRaises(ValueError):
            plan_viewport([0,0,1,1],True)

    def test_bounded_injected_preview(self):
        calls=[]
        def seed(p,r):
            calls.append(tuple(p))
            return str(len(calls))
        def disk(c,k):
            self.assertEqual(k,1)
            return [c]+[c+':'+str(i) for i in range(6)]
        def info(c):
            return {'cell_id':c,'resolution':4,'center_lonlat':[39,21],
                    'boundary_lonlat':[],'area_km2':1,'crosses_antimeridian':False}
        r=preview([38,20,40,22],4,seed,disk,info)
        self.assertEqual(len(calls),MAX_SAMPLES)
        self.assertEqual(r['cell_count'],7*MAX_SAMPLES)
        self.assertLessEqual(r['cell_count'],MAX_CELLS)
        self.assertFalse(r['complete_coverage'])
        self.assertFalse(r['render_ready'])
        self.assertTrue(all(c['spatial_domain']=='unclassified' for c in r['cells']))
        with self.assertRaisesRegex(ValueError,'one-ring'):
            preview([38,20,40,22],4,lambda p,r:'a',lambda c,k:iter('abcdefgh'),info)


@unittest.skipUnless(importlib.util.find_spec('h3'),'H3 runtime unavailable')
class ActualH3ViewportTests(unittest.TestCase):
    def test_real_preview_at_three_extents(self):
        import h3
        for bounds,zoom in (([38,20,40,22],4),([170,-5,-170,5],6),([-180,-90,180,90],24)):
            a=h3_preview(bounds,zoom)
            self.assertGreater(a['cell_count'],0)
            self.assertLessEqual(a['cell_count'],MAX_CELLS)
            self.assertEqual(a,h3_preview(bounds,zoom))
            self.assertTrue(all(h3.is_valid_cell(c['cell_id']) for c in a['cells']))
