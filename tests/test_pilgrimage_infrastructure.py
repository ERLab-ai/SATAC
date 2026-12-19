import unittest
from pipelines.pilgrimage_infrastructure import report, association_specs


class PilgrimageInfrastructureTests(unittest.TestCase):
    def test_documentary_identity_and_context(self):
        r=report()
        self.assertEqual(r,report())
        self.assertEqual([e["kind"] for e in r["entities"]],["Route","Work","Work","Concept","Concept","Concept"])
        self.assertEqual([c["predicate"] for c in r["claims"]],["NAME"]*6+["ATTESTED_BY"]*2)
        self.assertEqual({k:len(v) for k,v in association_specs().items()},{"zub":5,"rabadhah_station":1})
        self.assertFalse(r["geometry_asserted"])
        self.assertFalse(r["temporal_extent_asserted"])
        self.assertFalse(r["individual_travel_asserted"])
        self.assertIsNone(r["publication_decision"])
