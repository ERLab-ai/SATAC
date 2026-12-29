"""D23-b: real extracted row inventory and fail-closed provenance checks."""
import copy
import json
import unittest

from pipelines.al_wajh_carbon_rows import DATA, META, BASIS, report


class AlWajhCarbonRowsTests(unittest.TestCase):
    def setUp(self):
        self.data = DATA.read_bytes()
        self.meta = json.loads(META.read_bytes())
        self.basis = json.loads(BASIS.read_bytes())

    def test_full_inventory(self):
        r = report(self.data, self.meta, self.basis)
        self.assertEqual((r["rows"], r["measurements"]), (157, 314))
        self.assertEqual(r["toc_range_pct"], ["0.06", "0.64"])
        self.assertEqual(r["toc_median_pct"], "0.23")
        self.assertEqual(r["tc_range_pct"], ["6.79", "12.10"])
        self.assertEqual([x["event"] for x in r["outside_reported_range"]],
                         ["Al_Wajh_117", "Al_Wajh_127", "Al_Wajh_133", "Al_Wajh_134"])
        self.assertEqual(r["coincident_coordinates"],
                         [["Al_Wajh_105", "Al_Wajh_106"], ["Al_Wajh_137", "Al_Wajh_138"]])
        self.assertEqual(len(r["existing_event_keys"]), 3)
        self.assertEqual(len(r["unbound_event_labels"]), 154)
        self.assertFalse(r["range_reconciled"])
        self.assertFalse(r["counts_reconciled"])
        self.assertIsNone(r["publication_decision"])

    def test_missing_or_duplicate_event(self):
        for data in (self.data.rsplit(b"\n", 2)[0]+b"\n",
                     self.data.replace(b"Al_Wajh_2\t", b"Al_Wajh_1\t", 1)):
            with self.assertRaisesRegex(ValueError, "inventory"):
                report(data, self.meta, self.basis)

    def test_measurement_or_precision_mismatch(self):
        for old, new, msg in ((b"25.5758\t", b"25.0000\t", "precision"),
                              (b"10.80\t0.50\t", b"10.80\t99.50\t", "measurement")):
            with self.assertRaisesRegex(ValueError, msg):
                report(self.data.replace(old,new,1), self.meta, self.basis)

    def test_existing_identity_and_scope(self):
        basis = copy.deepcopy(self.basis)
        basis["events"][0]["coordinates"][0] = 0
        with self.assertRaisesRegex(ValueError, "identity"):
            report(self.data, self.meta, basis)
        self.meta["publication_decision"] = "approved"
        with self.assertRaisesRegex(ValueError, "scope"):
            report(self.data, self.meta, self.basis)
