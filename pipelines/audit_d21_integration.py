"""D21-z: offline structural and spatial diagnostics, not scientific validation.

Rebuild the recorded D21 claims and exact editorial associations. H3 grouping
uses only their explicit points; reported ages and interpretations stay outside
the calendar and spatial indices. Live release and UI tests are separate.
"""
import json
from collections import Counter, defaultdict

from pipelines.audit_d20_integration import audit_claims, report as d20_report
from pipelines.audit_editorial_contexts import read_context_rows, report as editorial_report
from pipelines.h3_foundation import load_spec, point_cell
from pipelines.literary_epigraphic_entities import evidence_locator
from pipelines.red_sea_earthquake_1979 import report as earthquake_report
from pipelines.umluj_earthquake_witness import report as earlier_earthquake_report
from pipelines.al_wajh_sampling_events import report as sampling_report
from pipelines.coral_age_witnesses import report as coral_report, age_envelope
from pipelines.sheybarah_witnesses import report as sheybarah_report


def batches():
    return [("D21-a",earthquake_report()),("D21-c",sampling_report()),
            ("D21-d",coral_report()),("D21-e",sheybarah_report())]


def point_groups(claims, resolutions=(0,5,8,15)):
    """Group only recorded location Points by actual H3 cell, never article anchors."""
    groups=[]
    for resolution in resolutions:
        cells=defaultdict(list)
        for c in claims:
            g=c.get("geometry")
            if not g or g.get("role")!="location" or g.get("type")!="Point":
                continue
            cells[point_cell(g["coordinates"],resolution)].append(c["subject"])
        groups.append({"resolution":resolution,"cells":[
            {"cell_id":cell,"subjects":sorted(subjects)} for cell,subjects in sorted(cells.items())],
            "point_count":sum(map(len,cells.values())),"distinct_cells":len(cells)})
    return groups


def audit(batches,registry):
    rows=audit_claims(batches,registry)
    claims=[c for _,batch in batches for c in batch["claims"]]
    by_subject=Counter(c["subject"] for c in claims)
    issues=[]
    for row,c in zip(rows,claims,strict=True):
        subject=c["subject"]
        if row["predicate"]!="NAME" or row["exact_registry_match_count"]!=1:
            issues.append({"subject":subject,"issue":"nonexact_name_association"})
        if not row["scientific_note_present"] or not evidence_locator(c):
            issues.append({"subject":subject,"issue":"missing_evidence_context"})
        temporal,geometry=row["temporal"],row["geometry"]
        if row["kind"]=="Event":
            if (not temporal or not geometry or geometry.get("type")!="Point"
                    or geometry.get("role")!="location" or geometry.get("uncertainty_m","missing") is not None
                    or not row["separate_context_source"]):
                issues.append({"subject":subject,"issue":"event_envelope_or_uncertainty_drift"})
            elif not (temporal["start_kind"]==temporal["end_kind"]=="bounded"
                    and temporal["start_low"]==temporal["start_high"]==temporal["end_low"]==temporal["end_high"]
                    and temporal.get("original_text")):
                issues.append({"subject":subject,"issue":"event_year_bucket_drift"})
        elif row["kind"]!="Concept" or temporal is not None or geometry is not None:
            issues.append({"subject":subject,"issue":"unexpected_concept_extent_or_kind"})
        if "age_ka" in c:
            row["source_age"]=c["age_ka"]
            row["arithmetic_envelope_ka"]=age_envelope(c["age_ka"])
        if "scope" in c:
            row["attribution_scope"]=c["scope"]
        row["locator"]=evidence_locator(c)
        row["source_status"]=c["source"].get("status")
    return {"records":rows,"record_count":len(rows),
            "distinct_subjects":len(by_subject),"duplicate_subjects":sorted(k for k,n in by_subject.items() if n>1),
            "predicate_counts":dict(Counter(r["predicate"] for r in rows)),
            "kind_counts":dict(Counter(r["kind"] for r in rows)),
            "exact_registry_matches":sum(r["exact_registry_match_count"]==1 for r in rows),
            "records_with_temporal_extent":sum(r["temporal"] is not None for r in rows),
            "records_with_geometry":sum(r["geometry"] is not None for r in rows),
            "source_age_count":sum("source_age" in r for r in rows),
            "attribution_scope_counts":dict(Counter(r["attribution_scope"] for r in rows if "attribution_scope" in r)),
            "primary_source_url_counts":dict(Counter(r["source_url"] for r in rows)),
            "issues":issues}


def report():
    load_spec()
    recorded=batches()
    registry=Counter((slug,tuple(row)) for slug,rows in read_context_rows() for row in rows)
    result=audit(recorded,registry)
    prior=d20_report()
    inventory=editorial_report()
    samples=recorded[1][1]["claims"]
    quakes=earlier_earthquake_report()["claims"]+recorded[0][1]["claims"]
    return {**result,"scope":"D21 recorded structural audit; not source review, release verification or coverage",
            "sampling_point_groups":point_groups(samples),"earthquake_point_groups":point_groups(quakes),
            "earthquake_primary_catalog_shared":all(c["source"]["url"].startswith(
                "https://earthquake.usgs.gov/earthquakes/eventpage/") for c in quakes),
            "d19_recorded_matches":prior["d19_recorded_matches"],"d20_recorded_matches":prior["exact_registry_matches"],
            "catalog_articles":inventory["catalog_articles"],
            "catalog_articles_with_context":inventory["catalog_articles_with_context"],
            "catalog_articles_without_registered_context":inventory["catalog_articles_without_registered_context"],
            "registered_associations":inventory["associations"],
            "registry_integrity":{k:inventory[k] for k in (
                "duplicate_registry_slugs","duplicate_association_rows","entity_kind_conflicts","unknown_article_contexts")},
            "catalog_section_comparisons":inventory["catalog_section_comparisons"],
            "collections_without_registered_context":inventory["collections_without_registered_context"],
            "source_validity_verified":False,"release_membership_verified":False,
            "semantic_identity_verified":False,"calendar_epoch_verified_for_coral_ages":False,
            "formal_conflict_asserted":False,"spatial_coverage_measured":False,"reader_value_measured":False,
            "publication_decision":None}


if __name__=="__main__":
    print(json.dumps(report(),ensure_ascii=False,indent=2,sort_keys=True))
