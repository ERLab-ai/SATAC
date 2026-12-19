import unittest
from collections import Counter
from pipelines.commodity_exchange_witnesses import report, association_specs


class CommodityExchangeWitnessTests(unittest.TestCase):
    def test_scoped_commodity_evidence(self):
        r = report()
        self.assertEqual(r, report())
        self.assertEqual(Counter(e["kind"] for e in r["entities"]), {"Concept": 3, "Artifact": 2})
        self.assertEqual(len(r["claims"]), 5)
        self.assertEqual(len({c["subject"] for c in r["claims"]}), 5)
        self.assertEqual(len({c["source"]["url"] for c in r["claims"]}), 5)
        self.assertTrue(all(c["predicate"] == "NAME" and c["locator"] for c in r["claims"]))
        self.assertEqual({k: len(v) for k, v in association_specs().items()},
                         {"jeddah_market_streets": 2, "gulf_pearling": 1,
                          "faw_intercultural_landscape": 1, "sirrayn_harbour": 1})
        self.assertFalse(r["geometry_asserted"])
        self.assertFalse(r["temporal_extent_asserted"])
        self.assertFalse(r["individual_travel_asserted"])
        self.assertIsNone(r["publication_decision"])
