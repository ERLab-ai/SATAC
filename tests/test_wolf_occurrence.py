import unittest
from pipelines.wolf_occurrence import report


class WolfOccurrenceTests(unittest.TestCase):
    def test_reported_annual_incident_not_range(self):
        r=report()
        self.assertEqual(r,report())
        self.assertEqual([c["predicate"] for c in r["claims"]],["NAME","TAXON_RECORDED_IN"])
        self.assertEqual(r["claims"][1]["temporal"]["year"],2025)
        self.assertNotIn("temporal",r["claims"][0])
        self.assertEqual(r["presence_semantics"],"reported_incident_within_study_period")
        self.assertTrue(r["local_presence_asserted"])
        self.assertFalse(r["geometry_imported"])
        self.assertFalse(r["distribution_asserted"])
        self.assertIsNone(r["publication_decision"])
