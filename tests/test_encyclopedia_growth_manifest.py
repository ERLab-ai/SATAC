import json
from pathlib import Path
import unittest

from pipelines.article_catalog import ROOT
from pipelines.encyclopedia_growth_manifest import MANIFEST_PATH, load_growth_manifest


class EncyclopediaGrowthManifestTests(unittest.TestCase):
    def test_manifest_reconciles_with_disk_batches_and_tiers(self):
        data, batches = load_growth_manifest()
        self.assertEqual(data["format"], "satac-encyclopedia-growth-manifest-v1")
        self.assertEqual(data["baseline_catalog_articles"], 500)
        self.assertEqual(len(batches), 196)

        curated = [(n, c) for n, c, t in batches if t == "curated_thematic"]
        multilane = [(n, c) for n, c, t in batches if t == "multilane_staging"]
        self.assertEqual(len(curated), 12)
        self.assertEqual(sum(c for _, c in curated), 661)
        self.assertEqual(len(multilane), 184)
        self.assertEqual(sum(c for _, c in multilane), 23247)
        self.assertEqual(data["tiers"]["curated_thematic"]["articles"], 661)
        self.assertEqual(data["tiers"]["multilane_staging"]["articles"], 23247)

        for name, expected, _ in batches:
            path = ROOT / name
            self.assertTrue(path.is_file(), f"missing batch file: {name}")
            payload = json.loads(path.read_bytes())
            self.assertEqual(len(payload["articles"]), expected, f"count mismatch in {name}")

    def test_manifest_path_exists_under_migration_samples(self):
        self.assertEqual(Path(MANIFEST_PATH).parent, ROOT)


if __name__ == "__main__":
    unittest.main()
