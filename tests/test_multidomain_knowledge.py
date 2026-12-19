import unittest
from collections import Counter
from pipelines.multidomain_knowledge import report


class MultidomainKnowledgeTests(unittest.TestCase):
    def test_recorded_batch_is_bounded_and_deterministic(self):
        r=report()
        self.assertEqual(r,report())
        self.assertEqual(Counter(e["kind"] for e in r["entities"]),
                         {"Institution":3,"Person":2,"Work":2,"Manuscript":2,"Concept":3})
        self.assertEqual(Counter(c["predicate"] for c in r["claims"]),
                         {"NAME":12,"AUTHORED":2,"ATTESTED_BY":2})
        self.assertEqual(len({c["source"]["url"] for c in r["claims"]}),4)
        self.assertFalse(r["local_presence_asserted"])
        self.assertFalse(r["temporal_extent_asserted"])
        self.assertEqual(r["identity_resolution"],"not_assessed")
        self.assertIsNone(r["publication_decision"])
