import unittest
from collections import Counter
from pipelines.astronomy_timekeeping_witnesses import report, association_specs


class AstronomyTimekeepingWitnessTests(unittest.TestCase):
    def test_bounded_astronomy_evidence(self):
        r = report()
        self.assertEqual(r, report())
        self.assertEqual(Counter(e["kind"] for e in r["entities"]), {"Concept": 3, "Artifact": 1})
        self.assertEqual(len(r["claims"]), 4)
        self.assertEqual(len({c["subject"] for c in r["claims"]}), 4)
        self.assertEqual(len({c["source"]["url"] for c in r["claims"]}), 4)
        self.assertEqual(len({c["locator"] for c in r["claims"]}), 4)
        self.assertTrue(all(c["predicate"] == "NAME" and c["locator"] for c in r["claims"]))
        self.assertEqual({k: len(v) for k, v in association_specs().items()},
                         {"islamic_astrolabe_history": 1, "islamic_sundials": 2, "date_palm_culture": 1})
        self.assertFalse(r["geometry_asserted"])
        self.assertFalse(r["temporal_extent_asserted"])
        self.assertFalse(r["individual_travel_asserted"])
        self.assertIsNone(r["publication_decision"])
