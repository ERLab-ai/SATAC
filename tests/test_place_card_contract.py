import json
from pathlib import Path
import unittest
from pipelines.article_catalog import iter_catalog
from pipelines.discovery_pilot import MANIFEST, source_key
from pipelines.spatial_knowledge_index import load_registry

ROOT = Path(__file__).resolve().parents[1]

class PlaceCardContracts(unittest.TestCase):
    def test_public_projection_matches_registry(self):
        reg=load_registry()
        text=(ROOT/"apps/web/src/placeDefinitions.ts").read_text(encoding="utf-8")
        projection=json.loads(text.split(" = ",1)[1].rstrip().removesuffix(";"))
        self.assertEqual(projection, {"version":reg["version"],
            "domains":[{"id":d["id"],"label":d["labels"]["ar"],"lens":d["lens"]}
                       for d in reg["definitions"] if not d["parents"]],
            "category_roots":reg["category_roots"]})

    def test_review_references_and_no_promotion(self):
        report=json.loads((ROOT/"data/discovery/pilot-comparison.v1.json").read_bytes())
        runs={x["run_id"]:x for x in json.loads(MANIFEST.read_bytes())["runs"]}
        articles={a["id"]:(a,d["sources"]) for _,d,rows in iter_catalog() for a in rows}
        self.assertEqual(set(runs),{x["run_id"] for x in report["entries"]})
        self.assertEqual(len(report["entries"]),6)
        for entry in report["entries"]:
            run=runs[entry["run_id"]]
            self.assertEqual(entry["url"],run["sources"][0]["url"])
            self.assertEqual(entry["cell_id"],run["cell_id"])
            self.assertEqual(entry["publication_status"],"candidate_only")
            self.assertEqual(entry["catalog_novelty"],"not_confirmed")
            self.assertEqual(entry["spatial_role"],"regional_context")
            self.assertTrue(set(entry["comparison_articles"])<=articles.keys())
            if entry["decision"]=="duplicate_reference_existing_topic":
                self.assertIsNone(entry["draft"])
                self.assertTrue(any(source_key(sources[k][1])==source_key(entry["url"])
                    for ident in entry["comparison_articles"]
                    for a,sources in [articles[ident]] for k in a["sources"]))
        self.assertEqual(report["corrections"][0]["previous"],runs["pilot-20261129-02"]["sources"][0]["publication_year"])
        self.assertEqual(report["corrections"][0]["value"],"2023")
