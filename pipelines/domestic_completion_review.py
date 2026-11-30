"""Read-only completion review of the frozen E23 research sample.

Inspect literal integration-test inventories without executing or changing that
test. Declared cases are not evidence of test execution or publication readiness.
This module does not authorize, dispatch, stage, publish, or alter scope.
"""
import argparse
import ast
from collections import Counter
import json
from pathlib import Path

from pipelines.article_catalog import ROOT, iter_catalog
from pipelines.domestic_gap_audit import audit, REGION_IDS
from pipelines.h3_domestic_discovery import MANIFESTS, history
from pipelines.h3_growth import digest
from pipelines.scope_revisions import policy_for_blob, git_blob
from pipelines.spatial_knowledge_index import load_registry

BASELINE = "bb57aae61ce8a5ae874509aa2a6c857d7da4cbec"
V3_BLOB = "10be57d593e6011829ee2e0347dc65590346cc39"
SNAPSHOT = MANIFESTS[:13]
INTEGRATION = Path(__file__).resolve().parents[1] / "apps/api/tests/test_foundation_knowledge.py"
PROPOSALS = (
    ("regions","region_jawf","Assess documented modern regional context and explicit editorial relationships; do not infer boundaries."),
    ("technology","jubail_reverse_osmosis","Research documented historical desalination technology and distinguish designs from operation."),
    ("events","saudi_councils","Research the institutional chronology of Saudi consultative and executive bodies."),
    ("exchange","faw_intercultural_landscape","Test evidence for exchange beyond the Peninsula; do not assert a cross-continental route from the anchor."),
)


def _literal_inventory(method, names):
    loops = [node for node in ast.walk(method) if isinstance(node,ast.For)
             and isinstance(node.target,ast.Tuple)
             and all(isinstance(x,ast.Name) for x in node.target.elts)
             and tuple(x.id for x in node.target.elts) == names]
    if len(loops) != 1:
        raise ValueError("integration inventory shape changed; review required")
    try:
        rows = ast.literal_eval(loops[0].iter)
    except (ValueError,TypeError,SyntaxError) as exc:
        raise ValueError("integration inventory is no longer literal; review required") from exc
    if (not isinstance(rows,tuple) or not rows
        or any(not isinstance(r,tuple) or len(r)!=len(names) for r in rows)):
        raise ValueError("invalid literal integration inventory")
    return rows


def integration_inventory(path, recorded):
    tree=ast.parse(Path(path).read_text(encoding="utf-8"))
    classes=[n for n in tree.body if isinstance(n,ast.ClassDef)
             and n.name=="FoundationKnowledgeIntegration"]
    methods=[n for cls in classes for n in cls.body if isinstance(n,ast.FunctionDef)
             and n.name=="test_articles_and_periods"]
    if len(methods)!=1:
        raise ValueError("integration test entry changed; review required")
    staged=_literal_inventory(methods[0],("seed","key"))
    checked=_literal_inventory(methods[0],("key","expected_sections","added_bib"))
    by_seed={r["seed_id"]:r for r in recorded}
    if len(by_seed)!=len(recorded) or len({r["target_article"] for r in recorded})!=len(recorded):
        raise ValueError("ambiguous recorded article inventory")
    by_article={r["target_article"]:r for r in recorded}
    if (len({s for s,k in staged})!=len(staged) or len({k for s,k in staged})!=len(staged)
        or len({k for k,n,b in checked})!=len(checked)):
        raise ValueError("duplicate declared integration case")
    for seed,key in staged:
        if seed not in by_seed or by_seed[seed]["target_article"]!=key:
            raise ValueError("declared integration seed/article mismatch")
    for key,sections,bib in checked:
        row=by_article.get(key)
        if row is None or type(sections) is not int or type(bib) is not int or (
            sections,bib)!=(row["sections_after"],row["new_source_count"]):
            raise ValueError("declared integration expected counts mismatch")
    stage_keys={k for s,k in staged}
    check_keys={k for k,n,b in checked}
    both=stage_keys & check_keys
    return {
        "test_blob":git_blob(path),
        "method":"FoundationKnowledgeIntegration.test_articles_and_periods",
        "analysis":"static literal inventory only; not proof of execution or branch coverage",
        "declared_stage_cases":len(stage_keys),
        "declared_assertion_cases":len(check_keys),
        "declared_both_article_ids":sorted(both),
        "stage_only_article_ids":sorted(stage_keys-check_keys),
        "assertion_only_article_ids":sorted(check_keys-stage_keys),
        "missing_both_case_records":[{"seed_id":r["seed_id"],"article_id":r["target_article"]}
            for r in recorded if r["target_article"] not in both],
        "declared_both_count":len(both),
        "missing_both_count":len(recorded)-len(both),
        "test_executed_by_review":False,
        "production_readiness":"not_established",
    }


def review(root=ROOT,integration_path=INTEGRATION):
    prior=audit(root=root)
    h=history(root=root,paths=SNAPSHOT)
    policy=json.loads(policy_for_blob(V3_BLOB).read_bytes())
    seeds={s["id"]:s for s in policy["domestic"]}
    rows={r["id"]:r for _,_,articles in iter_catalog(root) for r in articles}
    registry=load_registry()
    defs={d["id"]:d for d in registry["definitions"]}
    recorded=h["results"]
    if (len(SNAPSHOT)!=13 or policy["version"]!="satac-discovery-scope-v3"
        or len(seeds)!=39 or len(recorded)!=39
        or [r["seed_id"] for r in recorded]!=list(seeds)
        or any(seeds[r["seed_id"]]["anchor_article_id"]!=r["target_article"] for r in recorded)
        or any(h[k]!=prior[k] for k in ("catalog_fingerprint","registry_fingerprint"))
        or digest(registry)!=h["registry_fingerprint"]):
        raise ValueError("E24 review requires frozen E23 and matching E17 basis")
    old=recorded[:prior["recorded_domestic_runs"]]
    def counts(results):
        return Counter(seeds[r["seed_id"]]["definition_id"] for r in results)
    before,after=counts(old),counts(recorded)
    if {d:before[d] for d in defs}!=prior["direct_recorded_definition_counts"]:
        raise ValueError("E17 direct counts differ from recorded prefix")
    if any(d not in defs for d in after):
        raise ValueError("unknown definition")
    root_ids=sorted(d for d in defs if not defs[d]["parents"])
    children=sorted(set(defs)-set(root_ids))
    missing_roots=[d for d in root_ids if not after[d]]
    missing_children=[d for d in children if not after[d]]
    root_progress=[]
    for ident in root_ids:
        child_ids=sorted(d for d in children if ident in defs[d]["parents"])
        root_progress.append({"definition_id":ident,"label_ar":defs[ident]["labels"]["ar"],
            "child_count":len(child_ids),
            "before_direct_child_ids":[d for d in child_ids if before[d]],
            "after_direct_child_ids":[d for d in child_ids if after[d]],
            "direct_root_queries_before":before[ident],"direct_root_queries_after":after[ident]})
    old_anchors={r["target_article"] for r in old}
    anchors={r["target_article"] for r in recorded}
    if len(anchors)!=len(recorded):
        raise ValueError("multiple recorded runs per anchor require separate review semantics")
    region_progress=[]
    union=set()
    for r in prior["regions"]:
        members=set(r["associated_article_ids"])
        union.update(members)
        if set(r["recorded_seed_anchor_ids"])!=members & old_anchors:
            raise ValueError("E17 region links differ from recorded prefix")
        region_progress.append({"region_article_id":r["region_article_id"],"title":r["title"],
            "catalog_editorial_association_count":len(members),
            "before_article_ids":sorted(members & old_anchors),
            "after_article_ids":sorted(members & anchors)})
    def era_counts(ids):
        return dict(sorted(Counter(e for ident in ids for e in rows[ident]["eras"]).items()))
    external=[{"seed_id":s["id"],"scope":s["scope"],"definition_id":s["definition_id"],
               "state":"queued_not_recorded_in_domestic_sample"} for s in policy["external"]]
    proposals=[]
    for definition,anchor,note in PROPOSALS:
        if definition not in missing_children or anchor not in rows or anchor in anchors:
            raise ValueError("review proposal no longer matches snapshot")
        proposals.append({"definition_id":definition,"anchor_article_id":anchor,
            "anchor_title":rows[anchor]["title"],"basis":note,
            "state":"proposal_only_not_authorized","executed":False})
    return {"version":"satac-domestic-completion-review-v1","baseline_commit":BASELINE,
        "policy_blob":V3_BLOB,"catalog_fingerprint":h["catalog_fingerprint"],
        "registry_fingerprint":h["registry_fingerprint"],
        "e17_history_fingerprint":prior["research_history_fingerprint"],
        "e23_history_fingerprint":digest(h),
        "catalog_articles":len(rows),"batches":len(h["batches"]),
        "recorded_query_texts":h["distinct_query_texts"],
        "recorded_runs_before":len(old),"recorded_runs_after":len(recorded),
        "added_sections_before":sum(r["sections_after"]-r["sections_before"] for r in old),
        "added_sections_after":sum(r["sections_after"]-r["sections_before"] for r in recorded),
        "bibliography_additions_before":sum(r["new_source_count"] for r in old),
        "bibliography_additions_after":sum(r["new_source_count"] for r in recorded),
        "direct_definition_counts_before":{d:before[d] for d in sorted(defs)},
        "direct_definition_counts_after":{d:after[d] for d in sorted(defs)},
        "unsearched_root_ids":missing_roots,"unsearched_child_ids":missing_children,
        "root_progress":root_progress,
        "catalog_domain_memberships":prior["domain_article_memberships"],
        "catalog_era_memberships":prior["thematic_era_article_memberships"],
        "recorded_anchor_era_memberships_before":era_counts(old_anchors),
        "recorded_anchor_era_memberships_after":era_counts(anchors),
        "region_editorial_progress":region_progress,
        "linked_recorded_anchors_before":len(old_anchors & union),
        "linked_recorded_anchors_after":len(anchors & union),
        "unlinked_recorded_anchors_before":len(old_anchors-union),
        "unlinked_recorded_anchors_after":len(anchors-union),
        "integration_inventory":integration_inventory(integration_path,recorded),
        "pending_external":external,"proposals":proposals,
        "decision":"retain_v3; resolve integration gap and complete verification before considering new scope",
        "coverage_note":"editorial associations and exact recorded queries only; no geography, scientific completeness, or coverage inference",
        "new_searches_executed":0,"local_tasks_completed":0,"canonical_writes":0,
        "publication_decision":None,"scope_revision_created":False}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output",type=Path)
    a=p.parse_args()
    raw=json.dumps(review(),ensure_ascii=False,indent=2,sort_keys=True)+"\n"
    if a.output:
        a.output.write_text(raw,encoding="utf-8")
    else:
        print(raw,end="")


if __name__=="__main__":
    main()
