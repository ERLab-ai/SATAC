"""D24-c: source-scoped candidate tests; tampering is test-only."""
import copy
import json
import unittest

from pipelines.dadan_dating_candidate import DATA, report
from pipelines.measurement_candidate import compare


class DadanDatingCandidateTests(unittest.TestCase):
    def setUp(self):
        self.raw = json.loads(DATA.read_bytes())
        self.d = report()

    def altered(self, fn):
        raw = copy.deepcopy(self.raw)
        fn(raw)
        return report(json.dumps(raw).encode("utf-8"))

    def test_source_inventory_and_exact_values(self):
        self.assertEqual((self.d["context_count"],self.d["measurement_count"],self.d["distinct_sample_reference_keys"]),(2,3,3))
        self.assertEqual([(r["source_row_id"],r["observation"]["value"],r["reported_plus_minus"]["value"],
                           r["reported_calibrated_window"]["from"],r["reported_calibrated_window"]["to"])
                          for r in self.d["measurements"]],
                         [(40,"2460","30","-758","-416"),(41,"2915","25","-1207","-1016"),
                          (42,"2925","25","-1215","-1019")])
        self.assertEqual([r["lab_code_as_reported"] for r in self.d["measurements"]],
                         ["Beta-547122","MUSE 21126-ECHo-4586.1.1","MUSE 21127-ECHo-4525.1.1"])
        self.assertEqual(self.d["canonical_writes"],0)
        self.assertFalse(self.d["public_dispatch_allowed"])

    def test_context_discrepancy_and_distinct_scales(self):
        x,=self.d["context_window_discrepancies"]
        self.assertEqual((x["main_context_window"]["from"],x["c14_context_window"]["from"]),("-808","-758"))
        self.assertFalse(x["reconciled"])
        for r in self.d["measurements"]:
            self.assertIsNone(r["observation"]["subject"]["entity_id"])
            self.assertEqual(r["observation"]["time"]["kind"],"unknown")
            self.assertIsNone(r["observation"]["uncertainty"])
            self.assertIsNone(r["reported_plus_minus"]["confidence"])
            self.assertIsNone(r["reported_calibrated_window"]["probability"])
            self.assertEqual(r["reported_calibrated_window"]["curve"],"IntCal20")
        a,b=[r["observation"] for r in self.d["measurements"][1:]]
        with self.assertRaisesRegex(ValueError,"context differs"):
            compare(a,b,{"agriculture":1})

    def test_invalid_joins_duplicates_and_ranges(self):
        for fn in (
            lambda d:d["measurements"][0].update(ID_DB=999),
            lambda d:d["measurements"][1].update(ID_DB=115),
            lambda d:d["measurements"][1].update(C14_sample_number=d["measurements"][0]["C14_sample_number"]),
            lambda d:d["measurements"][0].update(C14_calibrated_from=-300),
            lambda d:d["measurements"][0].update(C14_BP_plus_minus=0),
            lambda d:d["measurements"][0].update(Context_start=-808),
        ):
            with self.assertRaises(ValueError):
                self.altered(fn)

    def test_no_unsupported_promotion_or_geometry(self):
        for fn in (
            lambda d:d.update(calibration_probability=0.95),
            lambda d:d.update(temporal_extent_asserted=True),
            lambda d:d.update(publication_decision="approved"),
            lambda d:d["contexts"][0].update(geometry={"type":"Point"}),
        ):
            with self.assertRaises(ValueError):
                self.altered(fn)
