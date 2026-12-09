import unittest
from pipelines.natural_history_witnesses import report, association_specs


class NaturalHistoryWitnessTests(unittest.TestCase):
    def test_bounded_natural_history_evidence(self):
        r = report()
        self.assertEqual(r, report())
        self.assertEqual(len(r["entities"]), 4)
        self.assertTrue(all(e["kind"] == "Concept" for e in r["entities"]))
        self.assertEqual(len(r["claims"]), 4)
        self.assertEqual(len({c["subject"] for c in r["claims"]}), 4)
        self.assertEqual(len({c["source"]["url"] for c in r["claims"]}), 4)
        self.assertTrue(all(c["predicate"] == "NAME" and c["locator"] for c in r["claims"]))
        self.assertEqual({k: len(v) for k, v in association_specs().items()},
                         {s: 1 for s in ["arabian_platform","red_sea_rift","green_arabia","dahna_geography"]})
        self.assertFalse(r["geometry_asserted"])
        self.assertFalse(r["temporal_extent_asserted"])
        self.assertFalse(r["individual_travel_asserted"])
        self.assertIsNone(r["publication_decision"])
