import copy
import json
import tempfile
import unittest
from pathlib import Path

from pipelines.h3_scoped_growth import POLICY, authorize as scope_authorize, report as scope_report, historical_run_ids


def report(**kwargs):
    return scope_report(**{"policy_path": POLICY, **kwargs})


def authorize(candidate):
    return scope_authorize(candidate, policy_path=POLICY)


class ScopedGrowthTests(unittest.TestCase):
    def test_reviewed_scope_registry_domestic_first_and_bounded(self):
        r=report()
        self.assertEqual(len(r["selected"]),6)
        self.assertEqual([p["scope"] for p in r["selected"]],["domestic"]*5+["regional"])
        self.assertEqual(len(r["budget_deferred"]),1)
        self.assertEqual(r["budget_deferred"][0]["scope"],"global")
        self.assertEqual(r["selected"][:2],report(limit=2)["selected"])
        self.assertEqual(r["local_tasks_completed"],0)
        self.assertEqual(r["canonical_writes"],0)
        self.assertEqual(r["new_searches_executed"],0)
        self.assertIsNone(r["publication_decision"])
        for p in r["selected"]:
            self.assertFalse(p["executed"])
            self.assertFalse(p["local_presence_asserted"])
            self.assertFalse(p["temporal_extent_asserted"])
            self.assertEqual(p["plan"]["coverage"]["status"],"not_explored")

    def test_exact_topic_authorization_no_geographic_inheritance(self):
        r=report(limit=24)
        p=next(p for p in r["selected"] if p["seed_id"]=="san-francisco-diplomacy")
        self.assertEqual(authorize(p),p["scope_authorization_id"])
        self.assertEqual(p["path"][0]["type"],"DIPLOMATIC")
        for key,value in (("query","San Francisco Bay sediment transport"),("topic_basis","unrelated coastal research")):
            changed=copy.deepcopy(p)
            changed[key]=value
            with self.assertRaises(ValueError):
                authorize(changed)
        changed=copy.deepcopy(p)
        changed["plan"]["definition_id"]="coasts"
        with self.assertRaises(ValueError):
            authorize(changed)

    def test_reject_invalid_external_chain(self):
        original=json.loads(POLICY.read_bytes())
        for case in ("missing","wrong_root","wrong_topic","wrong_definition","missing_time"):
            d=copy.deepcopy(original)
            p=d["external"][0]
            if case=="missing":
                p["path"]=[]
            elif case=="wrong_root":
                p["path"][0]["from"]="unrelated"
            elif case=="wrong_topic":
                p["path"][0]["topic_id"]="different"
            elif case=="wrong_definition":
                p["path"][0]["definition_id"]="coasts"
            else:
                p["path"][0]["time"]=""
            with tempfile.TemporaryDirectory() as tmp:
                path=Path(tmp)/"policy.json"
                path.write_text(json.dumps(d),encoding="utf-8")
                with self.assertRaises(ValueError):
                    report(policy_path=path)

    def test_preserve_all_historical_runs_without_dispatch(self):
        r=report(limit=24)
        old=r["historical_review"]
        self.assertEqual({p["run_id"] for p in old},historical_run_ids())
        self.assertEqual(len(old),6)
        self.assertEqual(sum(p["disposition"]=="out_of_current_scope" for p in old),2)
        self.assertEqual(sum(p["disposition"]=="needs_topic_link" for p in old),4)
        self.assertEqual(r["historical_candidates_auto_staged"],0)
        self.assertTrue(all(p["seed_id"] not in {x["run_id"] for x in old} for p in r["selected"]))

    def test_resolution_and_limit_guards(self):
        for n in (0,25,True):
            with self.assertRaises(ValueError):
                report(limit=n)
        for n in (-1,16,True):
            with self.assertRaises(ValueError):
                report(resolution=n)
        r=report(resolution=15,limit=1)
        self.assertEqual(r["selected"][0]["plan"]["resolution"],15)
        self.assertEqual(r["selected"][0]["scope"],"domestic")
