import unittest
from pipelines.stratigraphic_age import report, association_specs


class StratigraphicAgeTests(unittest.TestCase):
    def test_scoped_age_calibration(self):
        r=report()
        self.assertEqual(r,report())
        self.assertEqual([e["kind"] for e in r["entities"]],["RockUnit","Concept"])
        self.assertEqual([c["predicate"] for c in r["claims"]],["NAME","NAME","DEPOSITION_AGE"])
        self.assertTrue(all("temporal" not in c for c in r["claims"][:2]))
        t=r["claims"][-1]["temporal"]
        self.assertEqual((t["start_low"],t["start_high"],t["end_low"],t["end_high"]),
                         (-167000000,-160000000,-167000000,-160000000))
        self.assertEqual(len(association_specs()["jurassic_tuwaiq_fossils"]),2)
        self.assertFalse(r["geometry_asserted"])
        self.assertIsNone(r["publication_decision"])
