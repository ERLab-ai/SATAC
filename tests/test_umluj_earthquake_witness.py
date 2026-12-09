import unittest
from pipelines.umluj_earthquake_witness import report, association_specs


class UmlujEarthquakeWitnessTests(unittest.TestCase):
    def test_reported_epicenter_and_year_scope(self):
        r = report()
        self.assertEqual(r, report())
        c, = r["claims"]
        self.assertEqual(r["entities"], [{"key": "earthquake-usgs-usp000gxa6", "kind": "Event"}])
        self.assertEqual(c["predicate"], "NAME")
        self.assertEqual(c["geometry"]["coordinates"], [37.768, 25.207])
        self.assertIsNone(c["geometry"]["uncertainty_m"])
        self.assertEqual(c["temporal"]["start_low"], 2009)
        self.assertEqual(c["temporal"]["end_high"], 2009)
        self.assertNotEqual(c["source"]["url"], c["context_source"]["url"])
        self.assertEqual(len(association_specs()["red_sea_rift"]), 1)
        self.assertFalse(r["local_presence_asserted"])
        self.assertIsNone(r["publication_decision"])
