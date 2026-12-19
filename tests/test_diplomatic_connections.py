import unittest
from pipelines.diplomatic_connections import report, association_specs


class DiplomaticConnectionTests(unittest.TestCase):
    def test_documented_connection_only(self):
        r=report()
        self.assertEqual(r,report())
        self.assertEqual([c["predicate"] for c in r["claims"]],["NAME"]*4+["PARTICIPATED_IN","ATTESTED_BY"])
        self.assertEqual(r["claims"][4]["temporal"]["start_low"],1945)
        self.assertIn("editorial footnote 1",r["claims"][4]["locator"])
        self.assertNotIn("temporal",r["claims"][5])
        self.assertEqual(len(association_specs()["un"]),4)
        self.assertFalse(r["geometry_asserted"])
        self.assertFalse(r["travel_asserted"])
        self.assertIsNone(r["publication_decision"])
