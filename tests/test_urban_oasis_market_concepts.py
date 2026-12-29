import unittest
from pipelines.urban_oasis_market_concepts import report, association_specs


class UrbanOasisMarketConceptTests(unittest.TestCase):
    def test_scoped_urban_functions(self):
        r = report()
        self.assertEqual(r, report())
        self.assertEqual(len(r["entities"]), 5)
        self.assertTrue(all(e["kind"] == "Concept" for e in r["entities"]))
        self.assertEqual(len(r["claims"]), 5)
        self.assertEqual(len({c["subject"] for c in r["claims"]}), 5)
        self.assertEqual(len({c["locator"] for c in r["claims"]}), 5)
        self.assertEqual(len({c["source"]["url"] for c in r["claims"]}), 4)
        self.assertTrue(all(c["predicate"] == "NAME" and c["locator"] for c in r["claims"]))
        self.assertEqual({k: len(v) for k, v in association_specs().items()},
                         {"ahsa": 2, "alula_old_town": 2, "baljurashi_local": 1})
        self.assertFalse(r["geometry_asserted"])
        self.assertFalse(r["temporal_extent_asserted"])
        self.assertFalse(r["individual_travel_asserted"])
        self.assertIsNone(r["publication_decision"])
