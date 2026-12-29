"""Deterministic tests of the paired benchmark, without network or database."""
import unittest
from unittest.mock import patch

from pipelines.benchmark_d22_paired import paired_case, digest, RELEASE


def context_fixture():
    case={"case":"fixture/editorial_context","phase":"editorial_context",
          "path":"/api/v1/claims/fixture","params":{"release":RELEASE},
          "source":"source-version","article":"fixture"}
    body={"release_id":RELEASE,"claim":{"version_id":"source-version"},
          "article_contexts_role":"editorial_context_only",
          "article_contexts":[{"article_id":"fixture","name_version_id":"source-version"}]}
    return case,body


class PairedD22Tests(unittest.TestCase):
    def test_alternation_warmup_and_paired_statistics(self):
        case,body=context_fixture()
        calls=[]
        def read(client,path,params):
            self.assertEqual(path,case["path"])
            self.assertEqual(params,case["params"])
            calls.append(client)
            # Warmups deliberately much slower; exclude them from statistics.
            elapsed=1000 if len(calls)<=4 else (20 if client=="before" else 10)
            return body,elapsed,100
        with patch("pipelines.benchmark_d22_paired.read",side_effect=read):
            r=paired_case({"before":"before","after":"after"},case,4,2)
        self.assertEqual(calls,["before","after","after","before"]*3)
        self.assertEqual(r["orders"],[("before","after"),("after","before")]*2)
        self.assertEqual(r["samples_ms"],{"before":[20]*4,"after":[10]*4})
        self.assertEqual(r["medians_ms"],{"before":20,"after":10})
        self.assertEqual(r["median_paired_delta_ms"],-10)
        self.assertEqual(r["median_paired_reduction_pct"],50)
        self.assertEqual(r["response_sha256"],digest(body))
        self.assertTrue(r["identical_public_json"])

    def test_reject_payload_drift_even_during_warmup(self):
        case,body=context_fixture()
        with patch("pipelines.benchmark_d22_paired.read",side_effect=[
            (body,20,100),({**body,"unexpected":True},10,101)]):
            with self.assertRaisesRegex(AssertionError,"response drift"):
                paired_case({"before":"before","after":"after"},case,2,2)

    def test_reject_invalid_scope_and_unbalanced_counts(self):
        case,body=context_fixture()
        with patch("pipelines.benchmark_d22_paired.read",return_value=({**body,"release_id":"wrong"},20,100)):
            with self.assertRaisesRegex(AssertionError,"incorrect release"):
                paired_case({"before":"before","after":"after"},case,2,0)
        with self.assertRaisesRegex(AssertionError,"even pair"):
            paired_case({},case,3,0)
        with self.assertRaisesRegex(AssertionError,"even warmup"):
            paired_case({},case,2,1)
