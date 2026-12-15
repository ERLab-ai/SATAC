"""Scope revision regression tests; synthetic larger-policy fixture never enters data."""
import copy
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from pipelines.scope_revisions import CATALOG, revisions, active_policy_path, policy_for_blob, git_blob
from pipelines.h3_scoped_growth import POLICY, report, authorize
from pipelines.h3_domestic_discovery import MANIFESTS, replay, history, next_cycle


class ScopeRevisionTests(unittest.TestCase):
    def test_registered_additive_revision_preserves_history(self):
        records=revisions()
        self.assertEqual(list(records),["satac-discovery-scope-v1","satac-discovery-scope-v2","satac-discovery-scope-v3","satac-discovery-scope-v4","satac-discovery-scope-v5","satac-discovery-scope-v6"])
        old,new,v3,v4,v5,active=records.values()
        self.assertEqual(policy_for_blob(old["git_blob"]),POLICY)
        self.assertEqual(active_policy_path(),active["path"])
        self.assertEqual(active["policy"]["domestic"][:21],new["policy"]["domestic"])
        self.assertEqual(len(v3["policy"]["domestic"]),39)
        self.assertEqual(active["policy"]["domestic"][:39],v3["policy"]["domestic"])
        self.assertEqual(len(v4["policy"]["domestic"]),42)
        self.assertEqual(active["policy"]["domestic"][:42],v4["policy"]["domestic"])
        self.assertEqual(len(v5["policy"]["domestic"]),43)
        self.assertEqual(v5["policy"]["domestic"][-1]["id"],"dadan-palm-archaeobotany")
        self.assertEqual(active["policy"]["domestic"][:43],v5["policy"]["domestic"])
        self.assertEqual(len(active["policy"]["domestic"]),44)
        self.assertEqual(active["policy"]["domestic"][-1]["id"],"saudi-freshwater-fish-distribution")
        self.assertEqual(active["policy"]["external"],new["policy"]["external"])
        self.assertEqual(new["policy"]["domestic"][:5],old["policy"]["domestic"])
        self.assertEqual(len(new["policy"]["domestic"]),21)
        self.assertEqual(new["policy"]["external"],old["policy"]["external"])
        self.assertEqual(replay()["results"],replay(policy_path=POLICY)["results"])
        self.assertEqual(history(paths=MANIFESTS[:2])["policy_blobs"],[old["git_blob"]])
        with self.assertRaises(ValueError):
            replay(policy_path=new["path"])
        with self.assertRaises(ValueError):
            policy_for_blob("0"*40)

    def test_active_authorization_does_not_accept_obsolete_scope(self):
        current=report(limit=24)
        old=report(policy_path=POLICY,limit=24)
        self.assertEqual(current["policy_version"],"satac-discovery-scope-v6")
        self.assertEqual(len(current["selected"]),24)
        self.assertEqual(len(current["budget_deferred"]),22)
        self.assertEqual(authorize(current["selected"][5]),current["selected"][5]["scope_authorization_id"])
        with self.assertRaises(ValueError):
            authorize(old["selected"][0])
        self.assertEqual(authorize(old["selected"][0],policy_path=POLICY),old["selected"][0]["scope_authorization_id"])

    def test_reject_tamper_and_rehashed_historical_rewrite(self):
        c=json.loads(CATALOG.read_bytes())
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            for row in c["revisions"]:
                (root/row["file"]).write_bytes((CATALOG.parent/row["file"]).read_bytes())
            cat=root/CATALOG.name
            cat.write_text(json.dumps(c),encoding="utf-8")
            self.assertEqual(len(revisions(cat)),6)
            last=c["revisions"][-1]
            p=root/last["file"]
            data=json.loads(p.read_bytes())
            data["domestic"][0]["query"]="unrelated changed query"
            p.write_text(json.dumps(data),encoding="utf-8")
            with self.assertRaises(ValueError):
                revisions(cat)
            last["git_blob"]=git_blob(p)
            cat.write_text(json.dumps(c),encoding="utf-8")
            with self.assertRaises(ValueError):
                revisions(cat)

    def test_dispatch_budget_never_discards_later_topics(self):
        # Synthetic additional plans exercise the >24 boundary; not research data.
        data=json.loads(active_policy_path().read_bytes())
        for i in range(7):
            s=copy.deepcopy(data["domestic"][-1])
            s.update(id="fixture-budget-"+str(i),query="synthetic fixture "+str(i))
            data["domestic"].append(s)
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/"synthetic-policy.json"
            p.write_text(json.dumps(data),encoding="utf-8")
            with patch("pipelines.h3_domestic_discovery.active_policy_path",return_value=p):
                r=next_cycle(limit=6)
            self.assertEqual(len(r["selected"]),6)
            self.assertEqual(len(r["budget_deferred"]),2)
            self.assertEqual(len(r["recorded_topic_queries"]),45)
            self.assertEqual([p["seed_id"] for p in (r["selected"]+r["budget_deferred"])],
                             ["saudi-freshwater-fish-distribution"]+["fixture-budget-"+str(i) for i in range(7)])

    def test_mixed_registered_revisions_replay(self):
        # Temporary test-only copy: simulates a later batch under the new scope;
        # does not rewrite the recorded E10 batch or assert a new execution.
        data=json.loads(MANIFESTS[1].read_bytes())
        data["policy_blob"]=git_blob(active_policy_path())
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/"synthetic-later-batch.json"
            p.write_text(json.dumps(data),encoding="utf-8")
            r=history(paths=(MANIFESTS[0],p))
        self.assertEqual(r["recorded_runs"],5)
        self.assertEqual(len(r["policy_blobs"]),2)
        self.assertEqual(r["results"][:2],replay()["results"])
        self.assertEqual([x["target_article"] for x in r["results"]],
                         [x["target_article"] for x in history(paths=MANIFESTS[:2])["results"]])
