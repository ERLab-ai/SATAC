"""D24-z audit regression; mutations only in disposable test objects."""
import copy
import unittest

from pipelines.audit_d24_integration import audit
from pipelines.dadan_dating_candidate import DATA
from pipelines.dadan_dating_reader_review import report as reader_report
from pipelines.stage_h3_domestic_enrichment import batch_candidates


class D24IntegrationAuditTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw = DATA.read_bytes()
        cls.reader = reader_report()
        cls.domestic = batch_candidates()
        cls.external = batch_candidates(True)

    def run_audit(self, reader=None, raw=None, domestic=None):
        return audit(self.raw if raw is None else raw,
                     self.reader if reader is None else reader,
                     self.domestic if domestic is None else domestic, self.external)

    def test_exact_inventory_and_editorial_replay(self):
        r = self.run_audit()
        self.assertEqual((r["context_count"],r["exact_bp_matches"],r["exact_plus_minus_matches"],
                          r["exact_calibrated_window_matches"],r["measurement_locators"]),(2,3,3,3,3))
        self.assertEqual(r["context_links"],{113:2,115:1})
        self.assertEqual(r["editorial_preview"],{"domestic":43,"external":2,"articles":45,
                                                "added_sections":71,"added_bibliography":54})
        self.assertEqual(r["canonical_writes"],0)
        self.assertIsNone(r["publication_decision"])

    def test_numeric_and_source_drift(self):
        for path,value in (("value","2915.0"),("value","2916")):
            reader = copy.deepcopy(self.reader)
            reader["dating"]["measurements"][1]["observation"][path] = value
            with self.assertRaisesRegex(ValueError,"numeric observation provenance"):
                self.run_audit(reader)
        reader = copy.deepcopy(self.reader)
        reader["dating"]["measurements"][1]["lab_code_as_reported"] = "different laboratory"
        with self.assertRaisesRegex(ValueError,"dating provenance"):
            self.run_audit(reader)
        with self.assertRaisesRegex(ValueError,"captured extract drift"):
            self.run_audit(raw=self.raw+b" ")

    def test_distinct_context_and_calibration_limits(self):
        for fn in (
            lambda d:d["measurements"][0]["c14_context_window"].update(**{"from":"-808"}),
            lambda d:d["measurements"][1]["reported_calibrated_window"].update(probability=0.95),
            lambda d:d["measurements"][2]["reported_plus_minus"].update(confidence="2 sigma"),
            lambda d:d["context_window_discrepancies"][0].update(reconciled=True),
            lambda d:d.update(calendar_normalized=True),
        ):
            reader=copy.deepcopy(self.reader)
            fn(reader["dating"])
            with self.assertRaises(ValueError):
                self.run_audit(reader)

    def test_editorial_drift_and_no_dispatch(self):
        reader=copy.deepcopy(self.reader)
        reader["article"]["sections"][1]["text"] += " تعديل"
        with self.assertRaisesRegex(ValueError,"editorial reader provenance"):
            self.run_audit(reader)
        reader=copy.deepcopy(self.reader)
        reader["public_dispatch_allowed"]=True
        with self.assertRaisesRegex(ValueError,"unsupported promotion"):
            self.run_audit(reader)
        with self.assertRaisesRegex(ValueError,"editorial inventory drift"):
            self.run_audit(domestic=self.domestic[:-1])
