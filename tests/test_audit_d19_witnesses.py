import unittest
from collections import Counter

from pipelines.audit_d19_witnesses import audit_batch, report
from pipelines.audit_editorial_contexts import section_digest
from pipelines.h3_growth import digest


class D19WitnessAuditTests(unittest.TestCase):
    def test_recorded_six_batch_baseline(self):
        r = report()
        self.assertEqual(r["record_count"], 23)
        for k in ("distinct_entity_keys", "distinct_article_ids",
                  "distinct_source_urls", "exact_registry_matches"):
            self.assertEqual(r[k], 23)
        self.assertEqual(r["literal_bibliography_url_matches"], 18)
        self.assertEqual(r["recorded_access_counts"],
                         {"indexed_only": 4, "html_or_alternate_html": 19})
        self.assertEqual(r["kind_counts"], {"Concept": 23})
        self.assertEqual(r["predicate_counts"], {"NAME": 23})
        self.assertEqual(sum(b["collection_articles"] for b in r["batches"].values()), 81)
        self.assertEqual(r["records_with_geometry"], 0)
        self.assertEqual(r["records_with_temporal_extent"], 0)
        self.assertTrue(all(x["locator_present"] and x["note_present"] for x in r["records"]))
        self.assertFalse(r["source_validity_verified"])
        self.assertFalse(r["spatial_coverage_measured"])
        self.assertIsNone(r["publication_decision"])

    def test_diagnostic_distinguishes_hash_and_url(self):
        section = {"title": "test", "text": "body"}
        source = {"url": "https://example.org/alternate", "access": "fixture"}
        entity = {"key": "fixture", "kind": "Concept", "article": "a",
                  "section": "test", "name": "fixture", "source": "s",
                  "locator": "p. 1", "note": "fixture"}
        raw = {"entities": [entity], "sources": {"s": source}}
        articles = {"a": ({"sections": [section]}, {"https://example.org/original"})}
        sh = section_digest(section)
        claim = {"subject": "fixture", "predicate": "NAME", "object": "fixture",
                 "source": source, "locator": "p. 1", "note": "fixture",
                 "context_article": "a", "section": "test", "section_sha256": sh}
        key = ("a", ("fixture", "Concept", digest(claim), "test", sh))
        row, = audit_batch("fixture", raw, articles, Counter({key: 1}), ("s",))
        self.assertEqual(row["exact_registry_match_count"], 1)
        self.assertFalse(row["literal_bibliography_url_match"])
        self.assertEqual(row["historical_access"], "indexed_only")
        row, = audit_batch("fixture", raw, articles, Counter({key: 2}), ())
        self.assertEqual(row["exact_registry_match_count"], 2)
        section["text"] = "changed"
        row, = audit_batch("fixture", raw, articles, Counter({key: 1}), ())
        self.assertEqual(row["exact_registry_match_count"], 0)
