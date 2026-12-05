import unittest
from pipelines.murayghan_witnesses import report
from pipelines.literary_epigraphic_entities import candidate_report


class MurayghanWitnessTests(unittest.TestCase):
    def test_distinct_witnesses_and_recorded_provenance(self):
        r=report()
        self.assertEqual(r,report())
        self.assertEqual([c["predicate"] for c in r["claims"]],["NAME","NAME","ATTESTED_BY"])
        self.assertEqual({c["subject"] for c in r["claims"]},{"abraha","murayghan-2","murayghan-3"})
        self.assertEqual(r["claims"][2]["object"],"murayghan-3")
        self.assertTrue(all(c["locator"] and c["source"]["doi"]=="10.3406/crai.2012.93448" for c in r["claims"]))
        self.assertEqual(r["research_access"]["dasi_status"],"access_denied")
        for flag in ("transcription_imported","translation_imported","local_presence_asserted","temporal_extent_asserted"):
            self.assertFalse(r[flag])
        self.assertIsNone(r["publication_decision"])
        self.assertEqual(len(candidate_report()["claims"]),7)
