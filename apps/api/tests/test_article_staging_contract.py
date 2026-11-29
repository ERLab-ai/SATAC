"""Exercise all article staging entry points with a recording connection."""
import importlib
import json
import unittest
from contextlib import nullcontext
from types import SimpleNamespace
from pipelines import article_catalog as catalog
from pipelines.import_genesis_places import uid

class RecordingConnection:
    def __init__(self):
        self.source_hashes = {}
        self.versions = {}
        self.evidence = {}
    def transaction(self):
        return nullcontext()
    def execute(self, sql, params=()):
        if sql.startswith("SELECT pg_advisory_xact_lock"):
            return None
        if sql.startswith("INSERT INTO knowledge.source_version"):
            self.source_hashes.setdefault(params[0], params[2])
        elif sql.startswith("SELECT content_sha256"):
            return SimpleNamespace(fetchone=lambda: (self.source_hashes[params[0]],))
        elif sql.startswith("INSERT INTO knowledge.entity") or sql.startswith("INSERT INTO knowledge.claim VALUES"):
            pass
        elif sql.startswith("INSERT INTO knowledge.claim_version"):
            self.versions.setdefault(params[0], tuple(params[1:4]))
        elif sql.startswith("SELECT claim_id,subject_id,object_text"):
            return SimpleNamespace(fetchone=lambda: self.versions[params[0]])
        elif sql.startswith("INSERT INTO knowledge.evidence"):
            self.evidence.setdefault(params[0], tuple(params[1:]))
        else:
            raise AssertionError("unexpected SQL: " + sql)
        return None

class ArticleStagingContractTest(unittest.TestCase):
    def test_every_collection_stages_idempotently(self):
        conn = RecordingConnection()
        seen = set()
        for filename, expected in catalog.COLLECTIONS:
            slug = filename.removesuffix(".v1.json")
            with self.subTest(collection=slug):
                module = importlib.import_module("pipelines.import_" + slug)
                first = module.stage(conn)
                second = module.stage(conn)
                self.assertEqual(first, second)
                self.assertEqual(len(first), expected)
                self.assertEqual(len(set(first)), expected)
                self.assertFalse(set(first) & seen)
                seen.update(first)
                data = module.load()
                originals = {r["article"]["id"]: r["article"] for r in data["articles"]}
                for vid in first:
                    cid, eid, serialized = conn.versions[vid]
                    payload = json.loads(serialized)
                    key = payload["id"]
                    self.assertEqual(cid, uid("article-claim:" + key))
                    self.assertEqual(eid, uid("article-work:" + key))
                    self.assertEqual({k:payload[k] for k in originals[key]}, originals[key])
                    self.assertEqual(payload["bibliography"], [
                        {"id":s,"title":data["sources"][s][0],"url":data["sources"][s][1]}
                        for s in originals[key]["sources"]])
                    namespace = "bronze-iron-age-v2" if key == "umm_an_nar_culture" and slug == "bronze_iron_age" else slug.replace("_","-") + "-v1"
                    self.assertEqual(vid, uid(namespace + ":" + key))
        self.assertEqual(len(seen), 400)
        self.assertEqual(len(conn.versions), 400)
        self.assertEqual(len(conn.evidence), 400)
        self.assertEqual(len(conn.source_hashes), 400)
