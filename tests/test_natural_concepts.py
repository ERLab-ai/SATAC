import unittest
from pipelines.natural_concepts import report, association_specs


class NaturalConceptTests(unittest.TestCase):
    def test_recorded_concepts(self):
        r=report()
        self.assertEqual(r,report())
        self.assertEqual(len(r["entities"]),6)
        self.assertTrue(all(e["kind"]=="Concept" for e in r["entities"]))
        self.assertTrue(all(c["predicate"]=="NAME" for c in r["claims"]))
        self.assertEqual({k:len(v) for k,v in association_specs().items()},
                         {"farasan_biosphere":4,"arabian_wolf_genetics":2})
        self.assertFalse(r["local_presence_asserted"])
        self.assertFalse(r["temporal_extent_asserted"])
        self.assertIsNone(r["publication_decision"])
