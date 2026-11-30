"""Catalog-gap audit and reproducible candidate ordering; never a coverage review.

The E17 snapshot uses the first seven recorded domestic batches and scope v2.
Editorial links are navigation associations, not spatial assignments. Domain
memberships are category-derived; child-definition counts come from exact runs.
"""
import argparse
from collections import Counter
import copy
import json
from pathlib import Path

from pipelines.article_catalog import ROOT, iter_catalog
from pipelines.h3_growth import ancestors, digest
from pipelines.h3_growth_cycle import normalized
from pipelines.h3_domestic_discovery import MANIFESTS, history
from pipelines.scope_revisions import policy_for_blob, git_blob
from pipelines.spatial_knowledge_index import load_registry

POOL = Path(__file__).resolve().parents[1] / "data/discovery/h3-gap-candidates.v1.json"
BASE_POLICY_BLOB = "5b28dedaa8d6636fb75fe839556f92bb599e3a00"
BASE_MANIFESTS = MANIFESTS[:7]
REGION_IDS = (
    "region_riyadh", "region_makkah", "region_madinah", "region_qassim",
    "region_eastern", "region_aseer", "region_tabuk", "region_hail",
    "region_northern_borders", "region_jazan", "region_najran",
    "region_baha", "region_jawf",
)


def audit(root=ROOT, pool_path=POOL):
    pool = json.loads(Path(pool_path).read_bytes())
    if (pool["version"] != "satac-gap-candidate-pool-v1"
        or pool["policy_blob"] != BASE_POLICY_BLOB or not pool["candidates"]
        or not pool["basis"].strip()):
        raise ValueError("invalid E17 candidate basis")
    policy_path = policy_for_blob(BASE_POLICY_BLOB)
    old = json.loads(policy_path.read_bytes())
    recorded = history(root=root, paths=BASE_MANIFESTS)
    registry = load_registry()
    definitions = {d["id"]:d for d in registry["definitions"]}
    rows = {a["id"]:a for _,_,articles in iter_catalog(root) for a in articles}
    seeds = {s["id"]:s for s in old["domestic"]}
    runs = {r["seed_id"]:r for r in recorded["results"]}
    if (set(seeds) != set(runs)
        or any(runs[k]["target_article"] != s["anchor_article_id"] for k,s in seeds.items())
        or digest(registry) != recorded["registry_fingerprint"]):
        raise ValueError("E17 audit requires complete v2 domestic query sample")
    domain_counts = Counter(d for a in rows.values()
                            for d in registry["category_roots"][a["category"]])
    era_counts = Counter(e for a in rows.values() for e in a["eras"])
    executed = Counter(seeds[k]["definition_id"] for k in runs)
    seed_anchors = {s["anchor_article_id"] for s in seeds.values()}
    region_members = {}
    for ident in REGION_IDS:
        region = rows[ident]
        if region["category"] != "المناطق الإدارية":
            raise ValueError("region entry must be an administrative-region article")
        region_members[ident] = {a["id"] for a in rows.values()
            if a["id"] == ident or ident in a["related"] or a["id"] in region["related"]}
    linked = set().union(*region_members.values())
    region_report = [{
        "region_article_id":ident, "title":rows[ident]["title"],
        "editorial_association_count":len(region_members[ident]),
        "associated_article_ids":sorted(region_members[ident]),
        "recorded_seed_anchor_ids":sorted(region_members[ident] & seed_anchors),
    } for ident in REGION_IDS]

    old_ids = {s["id"] for s in [*old["domestic"],*old["external"]]}
    queries = {normalized(s["query"]) for s in [*old["domestic"],*old["external"]]}
    queries.update(normalized(q) for r in runs.values() for q in r["recorded_queries"])
    seen_defs, seen_anchors = set(), set(seed_anchors)
    ranked = []
    for seed in pool["candidates"]:
        ident, anchor, definition = seed["id"], seed["anchor_article_id"], seed["definition_id"]
        query = normalized(seed["query"])
        if (seed["scope"] != "domestic" or "path" in seed
            or not ident.strip() or ident in old_ids or not query or query in queries
            or anchor not in rows or rows[anchor].get("location") is None or anchor in seen_anchors
            or definition not in definitions or executed[definition] or definition in seen_defs
            or not seed["topic_basis"].strip() or not seed["place_terms"]
            or any(not t.strip() for t in seed["place_terms"])):
            raise ValueError("candidate is not a distinct unsearched-definition plan")
        old_ids.add(ident)
        queries.add(query)
        seen_defs.add(definition)
        seen_anchors.add(anchor)
        roots = ancestors(definitions,definition)
        score = min(domain_counts[d] for d in roots)
        ranked.append({
            "seed":seed, "target_definition_root_ids":sorted(roots),
            "priority_root_article_memberships":score,
            "anchor_category_root_ids":sorted(registry["category_roots"][rows[anchor]["category"]]),
            "anchor_thematic_eras":sorted(rows[anchor]["eras"]),
            "editorial_region_links":[r for r in REGION_IDS if anchor in region_members[r]],
            "executed":False, "publication_decision":None,
            "local_presence_asserted":False, "temporal_extent_asserted":False,
        })
    ranked.sort(key=lambda r:(r["priority_root_article_memberships"],r["seed"]["id"]))
    report = {
        "version":"satac-domestic-gap-audit-v1",
        "baseline_commit":pool["baseline_commit"],
        "policy_blob":git_blob(policy_path), "candidate_pool_blob":git_blob(pool_path),
        "catalog_fingerprint":recorded["catalog_fingerprint"],
        "registry_fingerprint":recorded["registry_fingerprint"],
        "research_history_fingerprint":digest(recorded),
        "catalog_articles":len(rows), "recorded_domestic_runs":len(runs),
        "domain_article_memberships":{d:domain_counts[d] for d in sorted(definitions) if not definitions[d]["parents"]},
        "thematic_era_article_memberships":dict(sorted(era_counts.items())),
        "direct_recorded_definition_counts":{d:executed[d] for d in sorted(definitions)},
        "unsearched_direct_definition_ids":sorted(d for d in definitions if not executed[d]),
        "regions":region_report,
        "catalog_articles_with_region_editorial_links":len(linked),
        "catalog_articles_without_region_editorial_links":len(rows)-len(linked),
        "rank_rule":"ascending minimum root membership, then seed id; only manually grounded candidates",
        "ranked_candidates":ranked,
        "coverage_note":"counts are catalog and query indicators, not national geography, semantic coverage or scientific completeness",
        "new_searches_executed":0, "local_tasks_completed":0, "canonical_writes":0,
        "publication_decision":None,
    }
    return report


def successor(root=ROOT, pool_path=POOL):
    report = audit(root,pool_path)
    old = json.loads(policy_for_blob(BASE_POLICY_BLOB).read_bytes())
    new = copy.deepcopy(old)
    new["version"] = "satac-discovery-scope-v3"
    new["domestic"].extend(r["seed"] for r in report["ranked_candidates"])
    return new


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output",type=Path)
    p.add_argument("--successor",action="store_true",help="Preview derived scope v3, without registering it")
    a=p.parse_args()
    data=successor() if a.successor else audit()
    raw=json.dumps(data,ensure_ascii=False,indent=2,sort_keys=True)+"\n"
    if a.output:
        a.output.write_text(raw,encoding="utf-8")
    else:
        print(raw,end="")


if __name__=="__main__":
    main()
