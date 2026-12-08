import unittest
from collections import Counter
from pipelines.education_knowledge_witnesses import report, association_specs


class EducationKnowledgeWitnessTests(unittest.TestCase):
    def test_bounded_education_evidence(self):
        r = report()
        self.assertEqual(r, report())
        self.assertEqual(Counter(e["kind"] for e in r["entities"]), {"Concept": 4, "Work": 1})
        self.assertEqual(len(r["claims"]), 5)
        self.assertEqual(len({c["subject"] for c in r["claims"]}), 5)
        self.assertEqual(len({c["source"]["url"] for c in r["claims"]}), 5)
        self.assertEqual(len({c["locator"] for c in r["claims"]}), 5)
        self.assertTrue(all(c["predicate"] == "NAME" and c["locator"] for c in r["claims"]))
        self.assertEqual({k: len(v) for k, v in association_specs().items()},
                         {s: 1 for s in ["dar_al_tawhid_school","makkah_sharia_college","king_saud_university","kaust_research","kairouan_city"]})
        self.assertFalse(r["geometry_asserted"])
        self.assertFalse(r["temporal_extent_asserted"])
        self.assertFalse(r["individual_travel_asserted"])
        self.assertIsNone(r["publication_decision"])
