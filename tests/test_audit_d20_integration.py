import unittest
from collections import Counter
from pipelines.audit_d20_integration import audit_claims, audit_windows, report


class D20IntegrationAuditTests(unittest.TestCase):
    def test_recorded_baseline(self):
        r = report()
        self.assertEqual(r["record_count"], 4)
        self.assertEqual(r["distinct_subjects"], 3)
        self.assertEqual(r["predicate_counts"], {"NAME": 3, "DEPOSITION_AGE": 1})
        self.assertEqual(r["exact_registry_matches"], 3)
        self.assertEqual(r["records_with_temporal_extent"], 2)
        self.assertEqual(r["records_with_geometry"], 1)
        self.assertEqual(r["d19_recorded_matches"], 23)
        w = r["geological_windows"]
        self.assertEqual(w["distinct_recorded_envelopes"], 4)
        self.assertEqual(len(w["presets"]), 4)
        self.assertEqual(w["unmatched_recorded_envelopes"], [])
        self.assertTrue(all(x["id_occurrences"] == 1 and x["exact_recorded_envelopes"] >= 1 for x in w["presets"]))
        self.assertEqual(sum(x["exact_recorded_envelopes"] for x in w["presets"]), 5)
        self.assertFalse(r["source_validity_verified"])
        self.assertFalse(r["release_membership_verified"])
        self.assertIsNone(r["publication_decision"])

    def test_diagnostic_detects_window_drift_and_missing_association(self):
        source = "export const geologicalWindows=[{id:'example',label:'example',older:156,younger:141},] as const;"
        claims = [{"predicate": "DEPOSITION_AGE", "temporal": {"start_low": -156000000, "end_high": -142000000}}]
        w = audit_windows(source, claims)
        self.assertEqual(w["presets"][0]["exact_recorded_envelopes"], 0)
        self.assertEqual(w["unmatched_recorded_envelopes"], [(-156000000, -142000000)])
        from pipelines.arab_formation_age import report as arab_report
        rows = audit_claims([("D20-b", arab_report())], Counter())
        self.assertEqual([r["exact_registry_match_count"] for r in rows], [0, 0, None])
