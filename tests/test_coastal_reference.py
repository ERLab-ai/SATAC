import unittest
from pipelines.coastal_reference import aggregate_h3,center,neighbors,summary,read_archive,samples
from pathlib import Path
import os


class CoastalReferenceTests(unittest.TestCase):
    def test_samples_not_area_classification(self):
        rows=[{'center_lonlat':[39,21],'mask_center':'land','opposite_class_neighbor':True,'has_metric_record':True},
              {'center_lonlat':[38.9,21],'mask_center':'nonland','opposite_class_neighbor':True,'has_metric_record':False}]
        self.assertEqual(summary(rows)['sample_count'],2)
        groups=aggregate_h3(rows,4,lambda p,r:'test-cell')
        self.assertEqual(len(groups),1)
        self.assertTrue(groups[0]['sample_mix'])
        self.assertEqual(groups[0]['spatial_domain'],'unclassified')
        self.assertIsNone(groups[0]['area_fraction'])
        self.assertEqual(groups[0]['land_center_samples'],1)
        self.assertEqual(groups[0]['nonland_center_samples'],1)
        with self.assertRaises(ValueError):
            aggregate_h3(rows,16,lambda p,r:'test-cell')

    def test_neighbor_symmetry(self):
        for k in ((564,153),(583,145)):
            self.assertEqual(len(neighbors(*k)),6)
            for n in neighbors(*k):
                self.assertIn(k,neighbors(*n))
            self.assertEqual(len(center(*k)),2)

    @unittest.skipUnless(os.getenv('SATAC_LEGACY_ARCHIVE'),'owner archive not available in CI')
    def test_owner_archive(self):
        rows=samples(*read_archive(Path(os.environ['SATAC_LEGACY_ARCHIVE'])))
        r=summary(rows)
        self.assertEqual(r['sample_count'],3283)
        self.assertEqual(r['land_centers'],2480)
        self.assertEqual(r['nonland_centers'],803)
        self.assertEqual(r['land_centers_with_opposite_neighbor'],259)
        self.assertEqual(r['nonland_centers_with_opposite_neighbor'],256)
        self.assertEqual(r['metric_records_matched'],2480)
        self.assertEqual(len({x['sample_id'] for x in rows}),3283)
