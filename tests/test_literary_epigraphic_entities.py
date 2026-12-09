import unittest
from pipelines.literary_epigraphic_entities import candidate_report, evidence_locator
from pipelines.coral_age_witnesses import report as coral_age_report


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

    def test_claim_specific_locator_does_not_require_source_locator(self):
        claims = coral_age_report()["claims"]
        self.assertEqual(len(claims), 3)
        for claim in claims:
            self.assertNotIn("locator", claim["source"])
            self.assertEqual(evidence_locator(claim), claim["locator"])
        self.assertEqual(evidence_locator({"locator": "specific row",
                                          "source": {"locator": "general section"}}),
                         "specific row")

    def test_locator_fallback_preserves_legacy_source_and_missing_error(self):
        for claim in candidate_report()["claims"]:
            self.assertEqual(evidence_locator(claim), claim["source"]["locator"])
        with self.assertRaises(KeyError):
            evidence_locator({"source": {}})
