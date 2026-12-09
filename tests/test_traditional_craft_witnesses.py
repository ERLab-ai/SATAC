import unittest
from collections import Counter
from pipelines.traditional_craft_witnesses import report, association_specs


class TraditionalCraftWitnessTests(unittest.TestCase):
    def test_bounded_craft_evidence(self):
        r = report()
        self.assertEqual(r, report())
        self.assertEqual(Counter(e["kind"] for e in r["entities"]), {"Concept": 5, "Artifact": 1})
        self.assertEqual(len(r["claims"]), 6)
        self.assertEqual(len({c["subject"] for c in r["claims"]}), 6)
        self.assertEqual(len({c["source"]["url"] for c in r["claims"]}), 6)
        self.assertEqual(len({c["locator"] for c in r["claims"]}), 6)
        self.assertTrue(all(c["predicate"] == "NAME" for c in r["claims"]))
        self.assertEqual({k: len(v) for k, v in association_specs().items()},
                         {s: 1 for s in ["sadu_weaving","bisht_craft","palm_weaving","traditional_pottery","metal_engraving","qallafa_shipbuilding"]})
        self.assertFalse(r["geometry_asserted"])
        self.assertFalse(r["temporal_extent_asserted"])
        self.assertFalse(r["individual_travel_asserted"])
        self.assertIsNone(r["publication_decision"])
