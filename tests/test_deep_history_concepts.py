import unittest
from pipelines.deep_history_concepts import report, association_specs


class DeepHistoryConceptTests(unittest.TestCase):
    def test_source_specific_concepts(self):
        r=report()
        self.assertEqual(r,report())
        self.assertEqual(len(r["entities"]),5)
        self.assertTrue(all(e["kind"]=="Concept" for e in r["entities"]))
        self.assertTrue(all(c["predicate"]=="NAME" for c in r["claims"]))
        self.assertEqual({k:len(v) for k,v in association_specs().items()},
                         {"hanadir_microfossils":3,"jurassic_tuwaiq_fossils":2})
        self.assertFalse(r["local_presence_asserted"])
        self.assertFalse(r["temporal_extent_asserted"])
        self.assertIsNone(r["publication_decision"])
