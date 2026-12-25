import unittest
from collections import Counter
from pipelines.maritime_historical_witnesses import report, association_specs


class MaritimeHistoricalWitnessTests(unittest.TestCase):
    def test_scoped_documentary_witnesses(self):
        r = report()
        self.assertEqual(r, report())
        self.assertEqual(Counter(e["kind"] for e in r["entities"]),
                         {"Work": 2, "Manuscript": 1, "Artifact": 2})
        self.assertEqual(len(r["claims"]), 5)
        self.assertEqual(len({c["subject"] for c in r["claims"]}), 5)
        self.assertEqual(len({c["locator"] for c in r["claims"]}), 5)
        self.assertEqual(len({c["source"]["url"] for c in r["claims"]}), 3)
        self.assertTrue(all(c["predicate"] == "NAME" for c in r["claims"]))
        self.assertEqual({k: len(v) for k, v in association_specs().items()},
                         {"jeddah": 2, "ocean": 1, "ibn_majid_navigation": 2})
        self.assertFalse(r["geometry_asserted"])
        self.assertFalse(r["temporal_extent_asserted"])
        self.assertFalse(r["individual_travel_asserted"])
        self.assertIsNone(r["publication_decision"])
