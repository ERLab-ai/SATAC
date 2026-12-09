import unittest
from pipelines.arab_formation_age import report, association_specs


class ArabFormationAgeTests(unittest.TestCase):
    def test_source_scoped_age_window(self):
        r = report()
        self.assertEqual(r, report())
        self.assertEqual([e["kind"] for e in r["entities"]], ["RockUnit", "Concept"])
        self.assertEqual([c["predicate"] for c in r["claims"]], ["NAME", "NAME", "DEPOSITION_AGE"])
        c = r["claims"][-1]
        self.assertEqual(c["temporal"]["start_low"], -156000000)
        self.assertEqual(c["temporal"]["end_high"], -142000000)
        self.assertEqual(c["temporal"]["start_low"], c["temporal"]["end_low"])
        self.assertEqual(c["temporal"]["start_high"], c["temporal"]["end_high"])
        self.assertNotEqual(c["source"]["url"], c["calibration_source"]["url"])
        self.assertTrue(all("temporal" not in x for x in r["claims"][:2]))
        self.assertFalse(r["geometry_asserted"])
        self.assertEqual(len(association_specs()["arabian_platform"]), 2)
        self.assertIsNone(r["publication_decision"])
