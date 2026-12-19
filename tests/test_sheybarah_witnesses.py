import unittest
from pipelines.sheybarah_witnesses import report,association_specs
from pipelines.audit_editorial_contexts import read_context_rows
from pipelines.literary_epigraphic_entities import evidence_locator


class SheybarahWitnessTests(unittest.TestCase):
    def test_attributed_scopes_and_exact_registry(self):
        r=report()
        self.assertEqual(r,report())
        self.assertEqual([c["scope"] for c in r["claims"]],
                         ["reported_observation","attributed_interpretation","regional_precedent"])
        self.assertEqual(r["claims"][1]["source"]["status"],"author_uploaded_comment_publication_unverified")
        self.assertEqual(len({c["subject"] for c in r["claims"]}),3)
        self.assertTrue(all(evidence_locator(c)==c["locator"] for c in r["claims"]))
        self.assertTrue(all("temporal" not in c and "geometry" not in c for c in r["claims"]))
        self.assertEqual(dict(read_context_rows())["sheybarah_stromatolites"],association_specs()["sheybarah_stromatolites"])
        self.assertFalse(r["formal_conflict_asserted"])
        self.assertFalse(r["reply_verified"])
        self.assertIsNone(r["publication_decision"])
