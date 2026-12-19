import unittest
from pipelines.pilgrimage_stations import report, association_specs


class PilgrimageStationTests(unittest.TestCase):
    def test_scoped_station_functions(self):
        r=report()
        self.assertEqual(r,report())
        self.assertEqual(len(r["entities"]),3)
        self.assertTrue(all(e["kind"]=="Concept" for e in r["entities"]))
        self.assertTrue(all(c["predicate"]=="NAME" and c["locator"] for c in r["claims"]))
        self.assertEqual({k:len(v) for k,v in association_specs().items()},
                         {"fayd_station":1,"naqira_station":1,"rabadhah_station":1})
        self.assertFalse(r["geometry_asserted"])
        self.assertFalse(r["temporal_extent_asserted"])
        self.assertFalse(r["individual_travel_asserted"])
        self.assertIsNone(r["publication_decision"])
