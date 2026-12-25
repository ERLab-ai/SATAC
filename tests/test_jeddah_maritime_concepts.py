import unittest
from pipelines.jeddah_maritime_concepts import report, association_specs


class JeddahMaritimeConceptTests(unittest.TestCase):
    def test_source_scoped_connections(self):
        r=report()
        self.assertEqual(r,report())
        self.assertEqual(len(r["entities"]),5)
        self.assertTrue(all(e["kind"]=="Concept" for e in r["entities"]))
        self.assertTrue(all(c["predicate"]=="NAME" and c["locator"] for c in r["claims"]))
        self.assertEqual({k:len(v) for k,v in association_specs().items()},
                         {"jeddah":2,"africa":1,"ocean":1,"java":1})
        self.assertFalse(r["geometry_asserted"])
        self.assertFalse(r["temporal_extent_asserted"])
        self.assertFalse(r["individual_travel_asserted"])
        self.assertIsNone(r["publication_decision"])
