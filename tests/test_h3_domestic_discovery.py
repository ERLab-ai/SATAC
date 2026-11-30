import json
import tempfile
import unittest
from pathlib import Path

from pipelines.h3_domestic_discovery import MANIFEST, replay, next_cycle
from pipelines.h3_growth_cycle import report as active_report


class DomesticDiscoveryTests(unittest.TestCase):
    def test_replay_preserves_article_identity_and_reuses_source(self):
        r=replay()
        self.assertEqual(r,replay())
        self.assertEqual(r["recorded_runs"],2)
        self.assertEqual(r["distinct_query_texts"],6)
        self.assertEqual(r["catalog_articles_compared"],500)
        rabigh,tayma=r["results"]
        self.assertEqual((rabigh["target_article"],rabigh["sections_before"],rabigh["sections_after"]),("rabigh_local",3,5))
        self.assertEqual((tayma["target_article"],tayma["sections_before"],tayma["sections_after"]),("tayma_holocene_lake",3,4))
        self.assertEqual(tayma["new_source_count"],0)
        self.assertEqual(tayma["source_bibliography_keys"],{"short":"short"})
        self.assertIn("tayma_holocene_lake",tayma["source_url_or_doi_matches"]["short"])
        for row in r["results"]:
            self.assertEqual(row["article_preview"]["id"],row["target_article"])
            self.assertEqual(row["regional_coverage"]["status"],"partial")
            self.assertEqual(row["local_coverage"]["status"],"not_explored")
            self.assertEqual(row["semantic_novelty"],"not_assessed")
            self.assertIsNone(row["publication_decision"])
        self.assertEqual(r["local_tasks_completed"],0)
        self.assertEqual(r["canonical_writes"],0)

    def test_active_cycle_does_not_repeat_recorded_seed_queries(self):
        r=next_cycle()
        self.assertEqual(r,active_report())
        self.assertEqual([p["seed_id"] for p in r["selected"]],
            ["ahsa-water","jeddah-architecture","rabadhah-archaeology","kufa-pilgrimage","san-francisco-diplomacy"])
        self.assertEqual({p["seed_id"] for p in r["recorded_topic_queries"]},{"rabigh-coasts","tayma-palaeoclimate"})
        self.assertTrue(all(p["local_coverage"]["status"]=="not_explored" for p in r["recorded_topic_queries"]))
        self.assertEqual(r["recorded_domestic_runs"],2)
        self.assertEqual(r["new_searches_executed"],0)
        self.assertEqual(next_cycle(limit=2)["selected"],r["selected"][:2])
        self.assertEqual([p["seed_id"] for p in next_cycle(resolution=15)["selected"]],
                         [p["seed_id"] for p in r["selected"]])

    def test_scope_and_baseline_guards(self):
        for key,value in (("query","unrelated foreign topic"),("article_id","un"),
                          ("local_presence_asserted",True),("collection_blob","0"*40)):
            m=json.loads(MANIFEST.read_bytes())
            m["runs"][0][key]=value
            with tempfile.TemporaryDirectory() as tmp:
                p=Path(tmp)/"record.json"
                p.write_text(json.dumps(m),encoding="utf-8")
                with self.assertRaises(ValueError):
                    replay(path=p)
