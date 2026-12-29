import unittest
from pipelines.census_editorial_review import editorial_review, LINKS

class CensusEditorialReviewTests(unittest.TestCase):
    def test_recorded_links_and_review_boundary(self):
        r=editorial_review()
        self.assertEqual([p["target"] for p in r["paths"]],[x[0] for x in LINKS])
        self.assertIsNone(r["release_id"])
        self.assertFalse(r["public_dispatch_allowed"])
        self.assertIsNone(r["publication_decision"])
        self.assertEqual(r["anchor"],r["measurement"]["origin"]["article_id"])
        for p in r["paths"]:
            self.assertEqual(p["basis"]["kind"],"catalog_related_reference")
            self.assertEqual(p["basis"]["from"],r["anchor"])
            self.assertEqual(p["basis"]["to"],p["target"])
            self.assertTrue(p["excerpt"]["text"])
            self.assertTrue(all(x["url"].startswith("https://") for x in p["references"]))
            for k in ("historical_relation_asserted","causality_asserted","local_presence_asserted"):
                self.assertIs(p[k],False)
