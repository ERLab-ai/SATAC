import unittest
from pipelines.ordovician_rock_units import report, association_specs


class OrdovicianRockUnitsTests(unittest.TestCase):
    def test_source_scoped_age_envelopes(self):
        r=report()
        self.assertEqual(r,report())
        self.assertEqual(len(r["entities"]),5)
        self.assertEqual([c["predicate"] for c in r["claims"]],["NAME"]*5+["DEPOSITION_AGE"]*3)
        self.assertEqual({k:len(v) for k,v in association_specs().items()},
                         {"qasim_formation_ordinal":2,"hanadir_microfossils":3})
        for c,(lo,hi) in zip(r["claims"][5:],[(-473000000,-442000000),(-471000000,-457000000),(-471000000,-457000000)]):
            t=c["temporal"]
            self.assertEqual((t["start_low"],t["start_high"],t["end_low"],t["end_high"]),(lo,hi,lo,hi))
        self.assertFalse(r["geometry_asserted"])
        self.assertIsNone(r["publication_decision"])
