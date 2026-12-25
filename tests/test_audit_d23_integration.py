"""D23-z: cross-layer regression, including tampered reader reports."""
import copy
import unittest

from pipelines.al_wajh_carbon_rows import DATA, report as row_report
from pipelines.al_wajh_toc_candidate import report as summary_report
from pipelines.al_wajh_carbon_reader_review import report as reader_report
from pipelines.audit_d23_integration import audit


class D23IntegrationAuditTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw = DATA.read_bytes()
        cls.summary = summary_report()
        cls.rows = row_report(cls.raw)
        cls.reader = reader_report()

    def run_audit(self, reader=None, summary=None):
        return audit(self.raw, self.summary if summary is None else summary,
                     self.rows, self.reader if reader is None else reader)

    def test_full_inventory(self):
        result = self.run_audit()
        self.assertEqual(result["exact_measurement_matches"],314)
        self.assertEqual(result["distinct_locators"],314)
        self.assertEqual(result["direct_h3_assignments"],2512)
        self.assertEqual(len(result["levels"]),16)
        self.assertEqual(result["existing_event_key_matches"],3)
        self.assertEqual(result["unbound_source_events"],154)
        self.assertEqual(len(result["outside_reported_range"]),4)
        self.assertFalse(result["release_membership_verified"])
        self.assertFalse(result["public_dispatch_allowed"])

    def test_exact_decimal_not_just_numeric_equivalence(self):
        d = copy.deepcopy(self.reader)
        d["samples"][0]["observations"][1]["value"] = "0.5"
        with self.assertRaisesRegex(ValueError,"measurement provenance"):
            self.run_audit(reader=d)

    def test_index_and_identity_drift(self):
        d = copy.deepcopy(self.reader)
        cell = next(iter(d["levels"]["8"]))
        d["levels"]["8"][cell].append(d["levels"]["8"][cell][0])
        with self.assertRaisesRegex(ValueError,"H3 index"):
            self.run_audit(reader=d)
        d = copy.deepcopy(self.reader)
        d["samples"][3]["existing_event_key"] = d["samples"][0]["existing_event_key"]
        with self.assertRaisesRegex(ValueError,"event binding"):
            self.run_audit(reader=d)

    def test_reconciliation_and_publication_are_not_inferred(self):
        for field in ("range_reconciled","counts_reconciled","public_dispatch_allowed"):
            d = copy.deepcopy(self.reader)
            d[field] = True
            with self.assertRaisesRegex(ValueError,"unsupported promotion"):
                self.run_audit(reader=d)
        d = copy.deepcopy(self.summary)
        d["related_study"]["reported_toc_count"] = 157
        with self.assertRaisesRegex(ValueError,"metadata drift"):
            self.run_audit(summary=d)
