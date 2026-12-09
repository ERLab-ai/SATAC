import unittest
from pipelines.coral_age_witnesses import report, association_specs, age_envelope
from pipelines.audit_editorial_contexts import read_context_rows


class CoralAgeWitnessTests(unittest.TestCase):
    def test_source_age_results_and_registry(self):
        r=report()
        self.assertEqual(r,report())
        self.assertEqual(len(r["claims"]),3)
        self.assertEqual([x["arithmetic_envelope_ka"] for x in r["age_diagnostics"]],
                         [["121.3","121.7"],["120.0","121.6"],["120.7","122.3"]])
        self.assertNotEqual(r["claims"][0]["age_ka"]["uncertainty"],r["claims"][2]["age_ka"]["uncertainty"])
        self.assertEqual(r["claims"][0]["age_ka"]["central_ka"],r["claims"][2]["age_ka"]["central_ka"])
        self.assertTrue(all("geometry" not in c and "temporal" not in c for c in r["claims"]))
        self.assertEqual(dict(read_context_rows())["raised_coral_terraces"],association_specs()["raised_coral_terraces"])
        self.assertFalse(r["calendar_epoch_verified"])
        self.assertIsNone(r["publication_decision"])

    def test_invalid_age(self):
        for center,delta in (("NaN","0.2"),("121.5","-0.2"),("1","2")):
            with self.assertRaises(ValueError):
                age_envelope({"central_ka":center,"reported_plus_minus_ka":delta})
