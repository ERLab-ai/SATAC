"""D23-c regression on real recorded samples and the actual pinned H3 runtime."""
import unittest
import h3

from pipelines.al_wajh_spatial_measurement_candidate import candidate_report, cell_preview
from pipelines.measurement_candidate import compare


class AlWajhSpatialMeasurementTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = candidate_report(8)

    def test_inventory_and_exact_values(self):
        d = self.data
        self.assertEqual((d["row_count"], d["measurement_count"]), (157, 314))
        self.assertEqual(len({s["event_label"] for s in d["samples"]}), 157)
        s = d["samples"][0]
        self.assertEqual([o["value"] for o in s["observations"]], ["10.80", "0.50"])
        self.assertEqual([o["metric"]["quantity"] for o in s["observations"]],
                         ["total_carbon_content", "total_organic_carbon_content"])
        self.assertEqual(sum(len(v) for v in d["cell_index"].values()), 157)
        self.assertEqual([s["event_label"] for s in d["samples"]
                          if s["existing_event_key"]], ["Al_Wajh_1", "Al_Wajh_2", "Al_Wajh_3"])
        self.assertFalse(d["public_dispatch_allowed"])
        self.assertEqual(d["canonical_writes"], 0)
        self.assertIsNone(d["publication_decision"])

    def test_collection_and_analysis_are_distinct(self):
        for s in self.data["samples"]:
            self.assertEqual(s["sampling_context"]["reference_year"], "2019")
            self.assertIsNone(s["sampling_context"]["individual_date"])
            for o in s["observations"]:
                self.assertIsNone(o["subject"]["entity_id"])
                self.assertEqual((o["time"]["kind"], o["time"]["from"], o["time"]["to"]),
                                 ("unknown", None, None))
                self.assertIsNone(o["uncertainty"])
        a, b = self.data["samples"][0]["observations"]
        with self.assertRaisesRegex(ValueError, "context differs"):
            compare(a, b, {"geology": 1})

    def test_direct_index_at_independent_resolutions(self):
        for res in (0, 5, 8, 15):
            d = candidate_report(res)
            self.assertEqual(sum(map(len, d["cell_index"].values())), 157)
            for s in d["samples"]:
                p = s["reported_event_point"]
                self.assertEqual(s["cell_id"], h3.latlng_to_cell(
                    float(p["latitude"]), float(p["longitude"]), res))
            self.assertFalse(d["cell_statistic_asserted"])
            self.assertFalse(d["coverage_assessed"])
        self.assertEqual(len(candidate_report(0)["cell_index"]), 1)

    def test_coincident_points_remain_distinct(self):
        d = candidate_report(15)
        by_event = {s["event_label"]: s for s in d["samples"]}
        for a, b in ((105, 106), (137, 138)):
            x, y = by_event[f"Al_Wajh_{a}"], by_event[f"Al_Wajh_{b}"]
            self.assertEqual(x["cell_id"], y["cell_id"])
            self.assertNotEqual(x["observations"][0]["subject"], y["observations"][0]["subject"])
            self.assertNotEqual(x["observations"][1]["value"], y["observations"][1]["value"])

    def test_cell_preview_and_empty_semantics(self):
        c = self.data["samples"][0]["cell_id"]
        p = cell_preview(c, 8)
        self.assertEqual([s["event_label"] for s in p["samples"]], self.data["cell_index"][c])
        self.assertEqual(p["measurement_count"], 2*p["row_count"])
        empty = cell_preview(h3.latlng_to_cell(0, 0, 8), 8)
        self.assertEqual(empty["samples"], [])
        self.assertFalse(empty["coverage_assessed"])
        self.assertIn("not_evidence_of_absence", empty["empty_semantics"])
        with self.assertRaisesRegex(ValueError, "resolution mismatch"):
            cell_preview(c, 5)
        with self.assertRaises(ValueError):
            candidate_report(16)
