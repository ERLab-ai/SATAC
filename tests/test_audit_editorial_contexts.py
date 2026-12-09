import tempfile
import unittest
from pathlib import Path

from pipelines.audit_editorial_contexts import (
    build_report, read_context_rows, section_digest, report,
)


class EditorialContextAuditTests(unittest.TestCase):
    def test_catalog_snapshot_not_release_or_local_presence(self):
        section = {"title": "المعرفة", "text": "نص"}
        articles = [
            {"id": "a", "category": "example", "sections": [section]},
            {"id": "b", "category": "example", "sections": [section]},
        ]
        rows = [{"article": a, "anchor": "article:other"} for a in articles]
        association = ("key", "Concept", "claim", "المعرفة", section_digest(section))
        r = build_report([("example.json", {"articles": rows}, articles)],
                         [("a", (association, association)),
                          ("a", (("key", "Work", "claim2", "missing", "hash"),)),
                          ("unknown", (association,))])
        self.assertEqual(r["catalog_articles_with_context"], 1)
        self.assertEqual(r["catalog_articles_without_registered_context"], 1)
        self.assertEqual(r["distinct_entity_keys"], 1)
        self.assertEqual(r["duplicate_registry_slugs"], ["a"])
        self.assertEqual(r["duplicate_association_rows"], 1)
        self.assertEqual(r["entity_kind_conflicts"], ["key"])
        self.assertEqual(r["unknown_article_contexts"], ["unknown"])
        self.assertEqual(r["anchor_origins_of_context_articles"], {"inherited_article": 1})
        self.assertEqual(r["catalog_section_comparisons"],
                         {"catalog_section_matches": 2, "catalog_section_missing": 1,
                          "catalog_article_missing": 1})
        self.assertFalse(r["release_membership_verified"])
        self.assertFalse(r["local_presence_asserted"])
        self.assertFalse(r["spatial_coverage_measured"])
        self.assertIsNone(r["publication_decision"])

    def test_literal_parser_preserves_duplicate_slugs_and_never_imports_api(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "api.py"
            path.write_text(
                'raise RuntimeError("must not execute")\n'
                '_ARTICLE_ENTITY_CONTEXTS = {"x": (), "x": ()}\n',
                encoding="utf-8",
            )
            self.assertEqual(read_context_rows(path), [("x", ()), ("x", ())])

    def test_current_catalog_inventory_reconciles(self):
        r = report()
        self.assertEqual(r["catalog_articles"],
                         sum(x["articles"] for x in r["collections"].values()))
        self.assertEqual(r["catalog_articles"],
                         r["catalog_articles_with_context"] +
                         r["catalog_articles_without_registered_context"])
        self.assertEqual(r["associations"], sum(r["association_kinds"].values()))
        self.assertEqual(r["associations"], sum(r["catalog_section_comparisons"].values()))
        self.assertEqual(r["catalog_articles_with_context"],
                         sum(r["anchor_origins_of_context_articles"].values()))
        self.assertFalse(r["source_validity_verified"])
        self.assertFalse(r["semantic_identity_verified"])
