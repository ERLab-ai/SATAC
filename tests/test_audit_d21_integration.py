import copy
import unittest
from collections import Counter

from pipelines.audit_d21_integration import audit,batches,point_groups,report
from pipelines.audit_editorial_contexts import read_context_rows
from pipelines.al_wajh_sampling_events import report as sampling_report


class D21IntegrationAuditTests(unittest.TestCase):
    def test_recorded_scope_and_exact_associations(self):
        r=report()
        self.assertEqual(r["record_count"],10)
        self.assertEqual(r["distinct_subjects"],10)
        self.assertEqual(r["duplicate_subjects"],[])
        self.assertEqual(r["predicate_counts"],{"NAME":10})
        self.assertEqual(r["kind_counts"],{"Event":4,"Concept":6})
        self.assertEqual(r["exact_registry_matches"],10)
        self.assertEqual(r["records_with_temporal_extent"],4)
        self.assertEqual(r["records_with_geometry"],4)
        self.assertEqual(r["source_age_count"],3)
        self.assertEqual(r["attribution_scope_counts"],{"reported_observation":1,"attributed_interpretation":1,"regional_precedent":1})
        self.assertEqual(r["issues"],[])
        self.assertEqual(r["d19_recorded_matches"],23)
        self.assertEqual(r["d20_recorded_matches"],3)
        self.assertEqual(r["registry_integrity"],{"duplicate_registry_slugs":[],"duplicate_association_rows":0,
                         "entity_kind_conflicts":[],"unknown_article_contexts":[]})
        self.assertTrue(r["earthquake_primary_catalog_shared"])
        self.assertFalse(r["source_validity_verified"])
        self.assertFalse(r["release_membership_verified"])
        self.assertFalse(r["calendar_epoch_verified_for_coral_ages"])
        self.assertFalse(r["formal_conflict_asserted"])
        self.assertIsNone(r["publication_decision"])

    def test_detect_missing_duplicate_and_drifted_envelopes(self):
        recorded=batches()
        registry=Counter((slug,tuple(row)) for slug,rows in read_context_rows() for row in rows)
        r=audit(recorded,Counter())
        self.assertEqual(r["exact_registry_matches"],0)
        self.assertEqual(len(r["issues"]),10)
        duplicate=registry.copy()
        key=next(k for k in duplicate if k[1][0]=="earthquake-usgs-usp00010vz")
        duplicate[key]+=1
        self.assertEqual(audit(recorded,duplicate)["exact_registry_matches"],9)
        changed=copy.deepcopy(recorded)
        changed[0][1]["claims"][0]["geometry"]["uncertainty_m"]=0
        changed[2][1]["claims"][0]["temporal"]={"invented":True}
        issues={x["issue"] for x in audit(changed,registry)["issues"]}
        self.assertIn("event_envelope_or_uncertainty_drift",issues)
        self.assertIn("unexpected_concept_extent_or_kind",issues)

    def test_points_group_without_creating_new_records(self):
        claims=sampling_report()["claims"]
        groups=point_groups(claims)
        self.assertEqual([g["resolution"] for g in groups],[0,5,8,15])
        expected={c["subject"] for c in claims}
        for g in groups:
            self.assertEqual(g["point_count"],3)
            self.assertEqual({s for cell in g["cells"] for s in cell["subjects"]},expected)
        self.assertEqual(groups[0]["distinct_cells"],1)
        self.assertEqual(groups[2]["distinct_cells"],3)
        self.assertEqual(groups[3]["distinct_cells"],3)
        self.assertEqual(point_groups([{"subject":"concept"}],(5,))[0]["point_count"],0)
