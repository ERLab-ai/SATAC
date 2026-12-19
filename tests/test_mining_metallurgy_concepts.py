import unittest
from pipelines.mining_metallurgy_concepts import report, association_specs


class MiningMetallurgyConceptTests(unittest.TestCase):
    def test_bounded_mining_evidence(self):
        r = report()
        self.assertEqual(r, report())
        self.assertEqual(len(r["entities"]), 5)
        self.assertTrue(all(e["kind"] == "Concept" for e in r["entities"]))
        self.assertEqual(len(r["claims"]), 5)
        self.assertEqual(len({c["subject"] for c in r["claims"]}), 5)
        self.assertEqual(len({c["source"]["url"] for c in r["claims"]}), 5)
        self.assertEqual(len({c["locator"] for c in r["claims"]}), 5)
        self.assertTrue(all(c["predicate"] == "NAME" for c in r["claims"]))
        self.assertEqual({k: len(v) for k, v in association_specs().items()},
                         {"mahd_gold_geology": 1, "asham_mining": 1, "jabal_sayid_sulfides": 1, "magan_copper": 2})
        self.assertFalse(r["geometry_asserted"])
        self.assertFalse(r["temporal_extent_asserted"])
        self.assertFalse(r["individual_travel_asserted"])
        self.assertIsNone(r["publication_decision"])
