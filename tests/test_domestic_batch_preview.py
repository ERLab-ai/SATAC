"""Offline product command tests; no database or publication."""
import contextlib
import io
import json
import unittest
from unittest.mock import patch

from pipelines.stage_h3_domestic_enrichment import batch_candidates, main


class DomesticBatchPreviewTests(unittest.TestCase):
    def test_preview_preserves_all_recorded_candidates(self):
        rows = batch_candidates()
        self.assertEqual(len(rows),39)
        self.assertEqual(len({r["target_article"] for r,_ in rows}),39)
        self.assertTrue(all(r["seed_id"]==m["seed_id"] and
                            r["target_article"]==m["article_id"] for r,m in rows))
        self.assertEqual(sum(r["sections_after"]-r["sections_before"] for r,_ in rows),61)
        self.assertEqual(sum(r["new_source_count"] for r,_ in rows),42)

    def test_cli_preview_has_no_database_requirement(self):
        out=io.StringIO()
        with patch("sys.argv",["stage_h3_domestic_enrichment","--preview-batch"]), contextlib.redirect_stdout(out):
            main()
        report=json.loads(out.getvalue())
        self.assertEqual(report["count"],39)
        self.assertIsNone(report["publication_decision"])
        self.assertEqual(len(report["candidates"]),39)
