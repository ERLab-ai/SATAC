"""Pure review contract tests; all records invented for tests only."""
import copy
import unittest
from uuid import UUID
from pipelines.transformation_candidate import review, FORMAT

def uid(n):
    return str(UUID(int=n))

class TransformationCandidateTests(unittest.TestCase):
    def setUp(self):
        self.release,self.entity,self.other=uid(1),uid(2),uid(3)
        self.a,self.b,self.factor,self.source=map(uid,(4,5,6,7))
        self.rows={
            self.a:{"version_id":self.a,"claim_id":uid(8),"subject_id":self.entity,"predicate":"NAME","temporal_match":"certain"},
            self.b:{"version_id":self.b,"claim_id":uid(9),"subject_id":self.entity,"predicate":"NAME","temporal_match":"possible"},
            self.factor:{"version_id":self.factor,"claim_id":uid(10),"subject_id":self.other,"object_id":self.entity,
                         "predicate":"INFLUENCED","temporal_match":"certain","references":[{"source_version_id":self.source,"locator":"p. 1","stance":"context"}]},
        }
        self.candidate={"version":FORMAT,"release_id":self.release,"entity_id":self.entity,
            "before":{"window":{"from":"-1","to":"0"},"version_ids":[self.a]},
            "after":{"window":{"from":"1","to":"2"},"version_ids":[self.b]},
            "factors":[{"version_id":self.factor,"role":"attributed_influence","window":{"from":"0","to":"1"}}],
            "statements":[{"kind":"change_description","text":"fixture change proposal","attribution":"fixture author",
                           "basis_version_ids":[self.a,self.b],"citations":[]},
                          {"kind":"attributed_interpretation","text":"fixture interpretation proposal","attribution":"fixture source",
                           "basis_version_ids":[self.factor],"citations":[{"version_id":self.factor,"source_version_id":self.source,"locator":"p. 1","stance":"context"}]},
                          {"kind":"hypothesis","text":"fixture hypothesis","attribution":"fixture author","basis_version_ids":[self.b],"citations":[]}]}
    def lookup(self,release,ids,lo,hi):
        self.assertEqual(release,self.release)
        self.assertLessEqual(lo,hi)
        return {v:self.rows[v] for v in ids if v in self.rows}
    def test_review_preserves_uncertainty_and_never_authorizes(self):
        r=review(self.candidate,self.lookup)
        self.assertEqual(r["after"][0]["temporal_match"],"possible")
        self.assertEqual(r["factors"][0]["direction"],"in")
        self.assertEqual(r["statements"][1]["citations"][0]["stance"],"context")
        self.assertTrue(all(not s["semantic_support_assessed"] for s in r["statements"]))
        for key in ("historical_change_asserted","continuity_asserted","causality_asserted","public_dispatch_allowed"):
            self.assertFalse(r[key])
        self.assertIsNone(r["publication_decision"])
    def test_invalid_factor_role_and_unrelated_witness(self):
        c=copy.deepcopy(self.candidate);c["factors"][0]["role"]="context_relation"
        with self.assertRaises(ValueError):review(c,self.lookup)
        self.rows[self.factor]["object_id"]=uid(99)
        with self.assertRaises(ValueError):review(self.candidate,self.lookup)
    def test_withdrawn_witness_and_revoked_citation(self):
        del self.rows[self.b]
        with self.assertRaises(ValueError):review(self.candidate,self.lookup)
        self.rows[self.b]={"version_id":self.b,"claim_id":uid(9),"subject_id":self.entity,"predicate":"NAME","temporal_match":"certain"}
        self.rows[self.factor]["references"]=[]
        with self.assertRaises(ValueError):review(self.candidate,self.lookup)
    def test_reject_overlap_unknown_time_and_unbound_description(self):
        c=copy.deepcopy(self.candidate);c["after"]["window"]["from"]="0"
        with self.assertRaises(ValueError):review(c,self.lookup)
        c=copy.deepcopy(self.candidate);c["statements"][0]["basis_version_ids"]=[self.a]
        with self.assertRaises(ValueError):review(c,self.lookup)
        self.rows[self.a]["temporal_match"]="undated"
        with self.assertRaises(ValueError):review(self.candidate,self.lookup)
    def test_neither_missing_sources_nor_same_witness_imply_change(self):
        c=copy.deepcopy(self.candidate);c["after"]["version_ids"]=[self.a]
        c["statements"][0]["basis_version_ids"]=[self.a]
        c["statements"].pop()
        r=review(c,self.lookup)
        self.assertFalse(r["historical_change_asserted"])
        self.assertFalse(r["continuity_asserted"])
