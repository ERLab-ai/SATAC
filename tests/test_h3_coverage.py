import importlib.util
import unittest
from pipelines.h3_coverage import polygons,coverage,MAX_CELLS,MAX_ATTEMPTS


class CoverageContractTests(unittest.TestCase):
    def test_split_world_dateline(self):
        rings=polygons([170,-80,190,80])
        self.assertEqual(len(rings),6)
        for ring in rings:
            self.assertTrue(all(-180<=lon<=180 for lat,lon in ring))
            self.assertLessEqual(max(lon for lat,lon in ring)-min(lon for lat,lon in ring),60)
        self.assertEqual(len(polygons([-180,-85,180,85])),18)

    def test_budget_fallback_and_no_false_coverage(self):
        def runner(req):
            return {'status':'over_budget'} if req['resolution'] else {
                'status':'ok','ids':[str(i) for i in range(122)],'mode':'global_base_cells'}
        result=coverage([39,21,39.0001,21.0001],22,runner)
        self.assertEqual(result['resolution'],0)
        self.assertEqual(result['cell_count'],122)
        self.assertLessEqual(len(result['attempts']),MAX_ATTEMPTS)
        self.assertFalse(result['complete_viewport_coverage'])
        self.assertFalse(result['render_ready'])

    def test_failure_is_not_success(self):
        for status in ('worker_failed','worker_timeout','invalid_worker_response'):
            a=coverage([38,20,40,22],4,lambda req:{'status':status})
            self.assertEqual(a['status'],'unavailable')
            self.assertEqual(a['cell_ids'],[])
            self.assertEqual(len(a['attempts']),1)
        for ids in (['same','same'],['x']*(MAX_CELLS+1),[]):
            a=coverage([38,20,40,22],4,lambda req:{'status':'ok','ids':ids,'mode':'h3_bbox_overlap_candidates'})
            self.assertEqual(a['status'],'unavailable')


@unittest.skipUnless(importlib.util.find_spec('h3'),'actual H3 unavailable')
class H3OverlapTests(unittest.TestCase):
    def test_actual_overlap_candidates(self):
        import h3
        for bounds,zoom in (([38,20,40,22],4),([170,-5,-170,5],6),([-180,-90,180,90],24)):
            a=coverage(bounds,zoom)
            self.assertEqual(a['status'],'candidate_set')
            self.assertLessEqual(a['cell_count'],MAX_CELLS)
            self.assertTrue(all(h3.is_valid_cell(c) and h3.get_resolution(c)==a['resolution'] for c in a['cell_ids']))
