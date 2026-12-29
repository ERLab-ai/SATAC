"""D23-a regression: keep dataset summaries distinct from station witnesses."""
import copy
import json
import unittest

from pipelines.al_wajh_toc_candidate import BASIS, DATA, report


class AlWajhTocCandidateTests(unittest.TestCase):
    def setUp(self):
        self.raw = json.loads(DATA.read_bytes())
        self.basis = json.loads(BASIS.read_bytes())

    def test_recorded_summary(self):
        r = report(self.raw, self.basis)
        self.assertEqual(r["dataset"]["reported_range_pct"], ["0.09", "0.64"])
        self.assertEqual(r["reported_range_width_percentage_points"], "0.55")
        self.assertEqual(r["dataset"]["reported_toc_count"], 157)
        self.assertEqual(r["related_study"]["reported_toc_count"], 155)
        self.assertEqual(r["dataset"]["reported_data_points"], 314)
        self.assertEqual(r["reported_count_difference"], 2)
        self.assertEqual(len(r["existing_campaign_event_keys_context_only"]), 3)
        self.assertFalse(r["counts_reconciled"])
        self.assertEqual(r["station_observations"], [])
        self.assertIsNone(r["publication_decision"])

    def test_reject_unverified_promotion(self):
        for key, value in (("row_level_verified", True), ("counts_reconciled", True),
                           ("geometry_asserted", True), ("temporal_extent_asserted", True),
                           ("publication_decision", "approved"), ("station_observations", [1])):
            with self.subTest(key=key):
                raw = copy.deepcopy(self.raw)
                raw[key] = value
                with self.assertRaisesRegex(ValueError, "unsupported promotion"):
                    report(raw, self.basis)

    def test_reject_bad_scope_or_source(self):
        self.raw["dataset"]["doi"] = "other"
        with self.assertRaisesRegex(ValueError, "provenance"):
            report(self.raw, self.basis)

    def test_reject_range_or_identity_drift(self):
        self.raw["dataset"]["reported_range_pct"] = ["0.64", "0.09"]
        with self.assertRaisesRegex(ValueError, "percentage"):
            report(self.raw, self.basis)
        self.raw["dataset"]["reported_range_pct"] = ["0.09", "0.64"]
        self.basis["events"].pop()
        with self.assertRaisesRegex(ValueError, "identity"):
            report(self.raw, self.basis)
