import unittest
from pipelines.literary_epigraphic_entities import candidate_report


class LiteraryCandidateTests(unittest.TestCase):
    def test_reuses_recorded_research_without_fabricated_extent(self):
        r = candidate_report()
        self.assertEqual(r, candidate_report())
        self.assertEqual([e["kind"] for e in r["entities"]], ["Person","Work","Person","Artifact","Concept"])
        self.assertEqual([c["predicate"] for c in r["claims"]], ["NAME"]*5 + ["AUTHORED","ATTESTED_BY"])
        self.assertEqual({c["context_article"] for c in r["claims"]},
                         {"hajr_yamama","region_najran","early_arabic_writing"})
        self.assertTrue(all(c["basis_sections"] and c["source"]["locator"] for c in r["claims"]))
        self.assertFalse(r["local_presence_asserted"])
        self.assertFalse(r["temporal_extent_asserted"])
        self.assertEqual(r["identity_resolution"], "not_assessed")
        self.assertIsNone(r["publication_decision"])
