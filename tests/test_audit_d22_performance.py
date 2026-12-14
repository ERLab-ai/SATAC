"""Regression audit over the exact archived #676 diagnostic records."""
import copy
import json
from pathlib import Path
import unittest

from pipelines.audit_d22_performance import audit

EVIDENCE = json.loads((Path(__file__).parent / "fixtures" / "d22-foundation-676.json").read_text(encoding="utf-8"))


class D22AuditTests(unittest.TestCase):
    def data(self):
        return copy.deepcopy(EVIDENCE["paired"]), copy.deepcopy(EVIDENCE["reports"])

    def test_verified_run(self):
        paired,reports = self.data()
        result = audit(paired,reports)
        self.assertEqual((result["cases_verified"],result["measured_requests"],result["warmup_requests"],result["serial_requests"]),
                         (8,160,32,24))
        self.assertEqual(result["public_claim_versions"], EVIDENCE["manifest"]["members"])
        self.assertEqual(result["ci_run_id"], str(EVIDENCE["source"]["run_id"]))
        self.assertEqual(EVIDENCE["archive"], [{"status":200}])
        self.assertEqual([x["comparison_requests"] for x in result["browser_comparisons"]], [1,1])
        self.assertIsNone(result["acceptance_decision"])

    def test_reject_provenance_drift(self):
        paired,reports = self.data()
        reports["api"]["checkout_sha"] = "0"*40
        with self.assertRaisesRegex(AssertionError,"provenance"):
            audit(paired,reports)

    def test_reject_pair_order_and_statistic_drift(self):
        paired,reports = self.data()
        paired["results"][0]["orders"][1] = ["before","after"]
        with self.assertRaisesRegex(AssertionError,"pair order"):
            audit(paired,reports)
        paired,reports = self.data()
        paired["results"][0]["median_paired_delta_ms"] += 10
        with self.assertRaisesRegex(AssertionError,"delta mismatch"):
            audit(paired,reports)

    def test_reject_response_and_extra_entity_lookup(self):
        paired,reports = self.data()
        paired["results"][0]["identical_public_json"] = False
        with self.assertRaisesRegex(AssertionError,"response identity"):
            audit(paired,reports)
        paired,reports = self.data()
        row = next(x for x in reports["browser-earthquake"]["metrics"]["metrics"] if x["phase"]=="comparison")
        row["api_request_families"]["entity_detail"] = 1
        row["api_requests_started"] += 1
        with self.assertRaisesRegex(AssertionError,"entity lookup"):
            audit(paired,reports)
