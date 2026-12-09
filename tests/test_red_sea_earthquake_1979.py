import unittest
from pipelines.red_sea_earthquake_1979 import report, association_specs
from pipelines.umluj_earthquake_witness import report as prior_report


class RedSeaEarthquake1979Tests(unittest.TestCase):
    def test_distinct_catalog_record_and_scope(self):
        r = report()
        self.assertEqual(r, report())
        c, = r["claims"]
        other, = prior_report()["claims"]
        self.assertNotEqual(c["subject"], other["subject"])
        self.assertNotEqual(c["source"]["event_id"], other["source"]["event_id"])
        self.assertEqual(c["geometry"]["coordinates"], [36.499, 25.203])
        self.assertIsNone(c["geometry"]["uncertainty_m"])
        self.assertEqual(c["temporal"]["start_low"], 1979)
        self.assertEqual(c["temporal"]["end_high"], 1979)
        self.assertIn("4.7 mb", c["note"])
        self.assertIn("mwc", c["note"])
        self.assertEqual(len(association_specs()["red_sea_rift"]), 1)
        self.assertFalse(r["local_presence_asserted"])
        self.assertIsNone(r["publication_decision"])
