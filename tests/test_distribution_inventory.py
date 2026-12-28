import json
import tempfile
import unittest
from pathlib import Path
from pipelines.verify_distribution import ART, MAPS, inventory

class DistributionInventoryTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name)/"dist"
        self.public=Path(self.tmp.name)/"public"
        def put(root,name,content):
            p=root/name
            p.parent.mkdir(parents=True,exist_ok=True)
            p.write_text(content,encoding="utf-8")
        self.put=put
        for name in {"land.geojson"}|{f"legacy-art/{n}" for n in ART}|{f"maps/{n}" for n in MAPS}:
            put(self.root,name,"test:"+name)
            put(self.public,name,"test:"+name)
        put(self.root,"physical/labels.json","fixture")
        put(self.root,"physical/manifest.json",json.dumps({"files":{"labels.json":"fixture"}}))
        for name in ("index.html","assets/index-test.js","assets/index-test.css","assets/maplibre-gl-worker.mjs"):
            put(self.root,name,"fixture")

    def test_inventory_classifies_and_rejects_unclassified_files(self):
        result=inventory(self.root,self.public)
        self.assertEqual(len(result["application"]),4)
        self.assertIn("land.geojson",result["protected_static"])
        self.assertIn("maps/world-relief.webp",result["protected_static"])
        self.assertIn("maps/arabia-detail.webp",result["protected_static"])
        self.put(self.root,"extra.json","unexpected")
        with self.assertRaises(ValueError):
            inventory(self.root,self.public)

    def test_inventory_allows_configured_split_chunks_and_rejects_unknown_chunks(self):
        for name in (
            "assets/maplibre-abc123.js",
            "assets/react-vendor-def456.js",
            "assets/atlas-data-ghi789.js",
            "assets/maplibre-xyz999.css",
        ):
            self.put(self.root,name,"chunk")
        result=inventory(self.root,self.public)
        self.assertEqual(len(result["application"]),8)
        self.put(self.root,"assets/unclassified-123.js","unexpected")
        with self.assertRaises(ValueError):
            inventory(self.root,self.public)

    def test_tracked_bytes_must_match(self):
        self.put(self.root,"land.geojson","changed")
        with self.assertRaises(ValueError):
            inventory(self.root,self.public)

    def test_tracked_map_bytes_must_match(self):
        self.put(self.root,"maps/world-relief.webp","changed")
        with self.assertRaises(ValueError):
            inventory(self.root,self.public)

    def test_identical_static_paths_are_reported(self):
        for root in (self.root,self.public):
            self.put(root,"legacy-art/rock.svg","test:land.geojson")
        self.assertIn(["land.geojson","legacy-art/rock.svg"],inventory(self.root,self.public)["identical_static_paths"])
