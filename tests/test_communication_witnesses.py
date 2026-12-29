import unittest
from collections import Counter
from pipelines.communication_witnesses import report, association_specs


class CommunicationWitnessTests(unittest.TestCase):
    def test_bounded_communication_evidence(self):
        r = report()
        self.assertEqual(r, report())
        self.assertEqual(Counter(e["kind"] for e in r["entities"]), {"Concept": 3, "Work": 2})
        self.assertEqual(len(r["claims"]), 5)
        self.assertEqual(len({c["subject"] for c in r["claims"]}), 5)
        self.assertEqual(len({c["source"]["url"] for c in r["claims"]}), 5)
        self.assertEqual(len({c["locator"] for c in r["claims"]}), 5)
        self.assertTrue(all(c["predicate"] == "NAME" and c["locator"] for c in r["claims"]))
        self.assertEqual({k: len(v) for k, v in association_specs().items()},
                         {s: 1 for s in ["saudi_telegraph_network","hejaz_printing_press","saudi_postage_stamps","cairo_geniza_indian_ocean","ben_yiju_letters"]})
        self.assertFalse(r["geometry_asserted"])
        self.assertFalse(r["temporal_extent_asserted"])
        self.assertFalse(r["individual_travel_asserted"])
        self.assertIsNone(r["publication_decision"])
