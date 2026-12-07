import unittest
from pipelines.cultural_journeys import report


class CulturalJourneyTests(unittest.TestCase):
    def test_recorded_editorial_journeys(self):
        result=report()
        self.assertEqual(result,report())
        self.assertEqual(result["semantics"],"editorial_connections_not_routes")
        self.assertIsNone(result["publication_decision"])
        self.assertEqual([r["ordinal"] for r in result["journeys"]],[8,9,10,11])
        self.assertEqual([len(r["basis"]) for r in result["journeys"]],[4,4,3,4])
        for row in result["journeys"]:
            self.assertEqual([b["article_id"] for b in row["basis"]],row["record"]["ids"])
            self.assertTrue(all(len(b["section_sha256"])==64 for b in row["basis"]))
