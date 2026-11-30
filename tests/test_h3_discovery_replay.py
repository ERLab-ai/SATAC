import json
import tempfile
import unittest
from pathlib import Path
from pipelines.h3_discovery_replay import replay,MANIFEST
from pipelines.article_catalog import iter_catalog


class H3DiscoveryReplayTests(unittest.TestCase):
    def test_preview_preserves_article_and_no_publication(self):
        r=replay()
        self.assertEqual(r,replay())
        self.assertEqual(r["catalog_articles_compared_for_url_identity"],500)
        self.assertEqual(r["recorded_queries"],2)
        self.assertEqual(r["unexecuted_queue_tasks"],5)
        self.assertEqual(r["local_coverage"]["status"],"not_explored")
        self.assertEqual(r["regional_coverage"]["status"],"partial")
        self.assertEqual(r["regional_task"]["spatial_scope"],"regional")
        self.assertEqual(r["catalog_semantic_novelty"],"not_assessed")
        self.assertEqual(r["proposed_sections"],2)
        self.assertEqual(r["canonical_writes"],0)
        self.assertIsNone(r["publication_decision"])
        original=next(a for _,_,rows in iter_catalog() for a in rows if a["id"]=="bukhara_city")
        self.assertEqual(r["article_preview"]["sections"][:3],original["sections"])
        for k in original.keys()-{"sections","sources"}:
            self.assertEqual(r["article_preview"][k],original[k])
        self.assertEqual(len(r["article_preview"]["sources"]),len(original["sources"])+2)

    def test_reject_false_scope_and_promotion(self):
        for key,value in (("local_presence_asserted",True),("publication_decision","published")):
            m=json.loads(MANIFEST.read_bytes())
            m["proposed_patch"][key]=value
            with tempfile.TemporaryDirectory() as tmp:
                p=Path(tmp)/"record.json"
                p.write_text(json.dumps(m),encoding="utf-8")
                with self.assertRaises(ValueError):
                    replay(path=p)
