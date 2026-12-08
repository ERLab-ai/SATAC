import unittest
from pipelines.traditional_resource_concepts import report, association_specs


class TraditionalResourceConceptTests(unittest.TestCase):
    def test_bounded_evidence(self):
        r = report()
        self.assertEqual(r, report())
        self.assertEqual(len(r["entities"]), 6)
        self.assertTrue(all(e["kind"] == "Concept" for e in r["entities"]))
        self.assertEqual(len(r["claims"]), 6)
        self.assertEqual(len({c["subject"] for c in r["claims"]}), 6)
        self.assertEqual(len({c["source"]["url"] for c in r["claims"]}), 4)
        self.assertEqual(len({c["locator"] for c in r["claims"]}), 6)
        self.assertTrue(all(c["predicate"] == "NAME" for c in r["claims"]))
        self.assertEqual({k: len(v) for k, v in association_specs().items()},
                         {s: 1 for s in ["dam_bint","dam_hasid","dam_aqrab","hegra_wells","sarawat_terrace_hydrology","rijal_almaa_local"]})
        self.assertFalse(r["geometry_asserted"])
        self.assertFalse(r["temporal_extent_asserted"])
        self.assertFalse(r["individual_travel_asserted"])
        self.assertIsNone(r["publication_decision"])
