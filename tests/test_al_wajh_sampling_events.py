import unittest
from pipelines.al_wajh_sampling_events import report, association_specs
from pipelines.audit_editorial_contexts import read_context_rows


class AlWajhSamplingEventTests(unittest.TestCase):
    def test_metadata_only_and_exact_registry(self):
        r = report()
        self.assertEqual(r,report())
        self.assertEqual(len(r["entities"]),3)
        self.assertEqual(len({c["subject"] for c in r["claims"]}),3)
        self.assertEqual(len({tuple(c["geometry"]["coordinates"]) for c in r["claims"]}),3)
        for c in r["claims"]:
            self.assertEqual(c["predicate"],"NAME")
            self.assertEqual(c["temporal"]["start_low"],2019)
            self.assertEqual(c["temporal"]["end_high"],2019)
            self.assertIsNone(c["geometry"]["uncertainty_m"])
            self.assertIn("لم تُسترجع قياسات الكربون",c["note"])
        registry = dict(read_context_rows())
        self.assertEqual(registry["al_wajh_carbonate_lagoon"],association_specs()["al_wajh_carbonate_lagoon"])
        self.assertFalse(r["local_presence_asserted"])
        self.assertIsNone(r["publication_decision"])
