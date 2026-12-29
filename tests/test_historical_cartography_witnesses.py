import unittest
from collections import Counter
from pipelines.historical_cartography_witnesses import report, association_specs


class HistoricalCartographyWitnessTests(unittest.TestCase):
    def test_bounded_cartography_evidence(self):
        r = report()
        self.assertEqual(r, report())
        self.assertEqual(Counter(e["kind"] for e in r["entities"]), {"Work": 1, "Artifact": 2})
        self.assertEqual(len(r["claims"]), 3)
        self.assertEqual(len({c["subject"] for c in r["claims"]}), 3)
        self.assertEqual(len({c["source"]["url"] for c in r["claims"]}), 3)
        self.assertEqual(len({c["locator"] for c in r["claims"]}), 3)
        self.assertTrue(all(c["predicate"] == "NAME" and c["locator"] for c in r["claims"]))
        self.assertEqual({k: len(v) for k, v in association_specs().items()},
                         {"al_biruni": 1, "arabia_pilgrimage_map_19c": 2})
        self.assertFalse(r["geometry_asserted"])
        self.assertFalse(r["temporal_extent_asserted"])
        self.assertFalse(r["individual_travel_asserted"])
        self.assertIsNone(r["publication_decision"])
