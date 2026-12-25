"""Review two transcribed census observations against recorded research provenance.

This is not an eligible transformation_candidate: the existing article Work is
not the population being measured, and no canonical numeric state claim exists
in this dossier. No database, network, release mutation, or research dispatch.
"""
import argparse
import json
from pathlib import Path

from pipelines.scope_revisions import git_blob, policy_for_blob
from pipelines.article_catalog import ROOT as ARTICLES

DISCOVERY = ARTICLES.parent / "discovery"
DOSSIER = DISCOVERY / "transformation-census-1974-1992.v1.json"
POLICY = "10be57d593e6011829ee2e0347dc65590346cc39"
MANIFEST = "h3-domestic-baljurashi-census-hejaz.v1.json"
MANIFEST_BLOB = "fdacc391620167379ef80e9f96187ae92d2c2c81"
COLLECTION = "foundation_knowledge.v1.json"
COLLECTION_BLOB = "47585ed331182a4368818eacc96c673ac4adaea8"
SEED = "census-population"
ARTICLE = "saudi_census_1974"
RUN = "h3-20261130-census-population-01"


def review(dossier=None):
    d = json.loads(DOSSIER.read_bytes()) if dossier is None else dossier
    expected_origin = {"seed_id":SEED,"definition_id":"population","article_id":ARTICLE,
                       "policy_blob":POLICY,"research_manifest":MANIFEST,"research_blob":MANIFEST_BLOB,
                       "run_id":RUN,"collection":COLLECTION,"collection_blob":COLLECTION_BLOB}
    if (d.get("version")!="satac-transformation-observation-dossier-v1"
        or d.get("case_id")!="census-1974-1992" or d.get("origin")!=expected_origin
        or d.get("metric")!="reported_population_count" or d.get("unit")!="persons"
        or d.get("spatial_scope")!="national_census_reporting_scope_only"
        or d.get("status")!="internal_observation_review_candidate"
        or "canonical_claim_versions" not in d or d["canonical_claim_versions"] is not None
        or "publication_decision" not in d or d["publication_decision"] is not None):
        raise ValueError("dossier scope or status differs")
    if git_blob(DISCOVERY/MANIFEST)!=MANIFEST_BLOB or git_blob(ARTICLES/COLLECTION)!=COLLECTION_BLOB:
        raise ValueError("recorded research basis differs")
    policy = json.loads(policy_for_blob(POLICY).read_bytes())
    seed = next(s for s in policy["domestic"] if s["id"]==SEED)
    manifest = json.loads((DISCOVERY/MANIFEST).read_bytes())
    run = next(r for r in manifest["runs"] if r["run_id"]==RUN)
    if (manifest["policy_blob"]!=POLICY or run["seed_id"]!=SEED or run["article_id"]!=ARTICLE
        or run["definition_id"]!=seed["definition_id"]):
        raise ValueError("research origin mismatch")
    if (seed["scope"]!="domestic" or seed["anchor_article_id"]!=ARTICLE
        or seed["definition_id"]!="population" or run["definition_id"]!="population"
        or run["query"]!=seed["query"] or run["collection"]!=COLLECTION
        or run["collection_blob"]!=COLLECTION_BLOB
        or run["local_presence_asserted"] is not False or run["temporal_extent_asserted"] is not False):
        raise ValueError("scope record mismatch")
    article = next(row["article"] for row in json.loads((ARTICLES/COLLECTION).read_bytes())["articles"]
                   if row["article"]["id"]==ARTICLE)
    if len(article["sections"])!=run["expected_before"]["sections"] or article["sources"]!=run["expected_before"]["sources"]:
        raise ValueError("article baseline mismatch")
    source=d["source"]
    if (source["recorded_source_id"]!="glmm" or source["url"]!=run["sources"]["glmm"]["url"]
        or source["access"]!="table_and_technical_note_read"
        or source["basis"]!="secondary_table_attributed_to_national_censuses"
        or source["original_census_volumes_read"] is not False
        or not isinstance(source["locator"],str) or not source["locator"].strip()
        or d["source_recheck"]!={"ilo":"not_accessible_on_recheck","historical_access_limits_preserved":True}):
        raise ValueError("source basis mismatch")
    rows=d["observations"]
    if not isinstance(rows,list) or len(rows)!=2 or [r.get("year") for r in rows]!=["1974","1992"]:
        raise ValueError("expected two recorded census years")
    for r in rows:
        if (set(r)!={"year","saudi","non_saudi","total"}
            or any(type(r[k]) is not int or r[k]<0 for k in ("saudi","non_saudi","total"))
            or r["saudi"]+r["non_saudi"]!=r["total"]):
            raise ValueError("inconsistent census arithmetic")
    # Freeze these transcriptions rather than allowing invented numbers that sum.
    if [(r["saudi"],r["non_saudi"],r["total"]) for r in rows]!=[
        (6218361,791105,7009466),(12310053,4638335,16948388)]:
        raise ValueError("transcribed table values differ; explicit new source review required")
    if not isinstance(d["limitations"],list) or len(d["limitations"])<5 or any(
        not isinstance(v,str) or not v.strip() for v in d["limitations"]):
        raise ValueError("missing review limitations")
    diff={k:rows[1][k]-rows[0][k] for k in ("saudi","non_saudi","total")}
    return {"version":"satac-census-transformation-review-v1","case_id":d["case_id"],
            "origin":expected_origin,"article_title":article["title"],"observations":rows,
            "difference_persons":diff,"difference_semantics":"arithmetic_between_reported_census_totals_only",
            "source":source,"limitations":d["limitations"],
            "historical_access_limits":run["access_limits"],
            "state_claim_binding":"unavailable_in_dossier","transformation_candidate_created":False,
            "model_gap":"numeric_state_observation_for_same_entity_not_represented_by_existing_article",
            "local_presence_asserted":False,"temporal_extent_asserted":False,
            "historical_change_asserted":False,"causality_asserted":False,
            "new_research_dispatches":0,"canonical_writes":0,"publication_decision":None,
            "public_dispatch_allowed":False}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output",type=Path)
    args=parser.parse_args()
    raw=json.dumps(review(),ensure_ascii=False,indent=2,sort_keys=True)+"\n"
    if args.output:
        args.output.write_text(raw,encoding="utf-8")
    else:
        print(raw,end="")


if __name__=="__main__":
    main()
