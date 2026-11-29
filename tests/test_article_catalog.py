"""Regression: linear prefix loading, immutable archive, fresh values."""
import unittest
from pathlib import Path
from unittest.mock import patch
from pipelines import article_catalog as catalog

class ArticleCatalogTest(unittest.TestCase):
    def test_full_inventory_and_single_read_per_file(self):
        reads = []
        original = Path.read_bytes
        def counted(path):
            reads.append(path.name)
            return original(path)
        with patch.object(Path, "read_bytes", counted):
            rows = list(catalog.iter_catalog())
        self.assertEqual(sum(len(articles) for _, _, articles in rows), 400)
        self.assertEqual(reads, [catalog.LEGACY_NAME] + [n for n, _ in catalog.COLLECTIONS])
        self.assertEqual(len(set(reads)), 21)

    def test_prefix_and_fresh_mutable_result(self):
        path = catalog.ROOT / catalog.COLLECTIONS[1][0]
        rows = list(catalog.iter_catalog(through=path.name))
        self.assertEqual(len(rows), 3)
        self.assertEqual(len(rows[-1][2]), 12)
        first = catalog.load_registered(path)
        first["articles"].clear()
        self.assertEqual(len(catalog.load_registered(path)["articles"]), 12)

    def test_unknown_collection_rejected(self):
        with self.assertRaisesRegex(ValueError, "unregistered"):
            catalog.load_registered(catalog.ROOT / "unknown.json")

    def test_prior_collision_and_broken_reference_rejected(self):
        original = catalog._read
        name = catalog.COLLECTIONS[0][0]
        def invalid(path):
            d = original(path)
            if path.name == name:
                d["articles"][0]["article"]["related"].append("missing-regression-id")
            return d
        with patch.object(catalog, "_read", invalid):
            with self.assertRaisesRegex(ValueError, "broken article links"):
                catalog.load_registered(catalog.ROOT / name)
        def duplicate(path):
            d = original(path)
            if path.name == name:
                d["articles"][0]["article"]["id"] = catalog.read_legacy()["articles"][0]["id"]
            return d
        with patch.object(catalog, "_read", duplicate):
            with self.assertRaisesRegex(ValueError, "invalid expansion inventory"):
                catalog.load_registered(catalog.ROOT / name)

    def test_shared_stage_helper_defined(self):
        import ast
        path = catalog.ROOT.parents[1] / "pipelines/import_natural_history.py"
        tree = ast.parse(path.read_text(encoding="utf-8"))
        names = {node.name for node in tree.body if isinstance(node, ast.FunctionDef)}
        self.assertTrue({"load", "load_collection", "stage_collection", "stage"} <= names)
