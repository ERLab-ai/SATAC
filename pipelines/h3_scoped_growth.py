"""Saudi-centered discovery policy, independent of publication authority.

Reviewed topic seeds are not a geographic mask or an automatic evidence verifier.
Historical discoveries are retained for audit, not automatically scheduled/staged.
"""
import argparse
import json
import re
from pathlib import Path
from urllib.parse import urlsplit

from pipelines.article_catalog import ROOT
from pipelines.h3_growth import build, task, digest

DISCOVERY = Path(__file__).resolve().parents[1] / "data/discovery"
POLICY = DISCOVERY / "satac-scope-seeds.v1.json"
RELATIONS = {"TERRITORIAL", "RELIGIOUS", "COMMERCIAL", "HUMAN",
             "INTELLECTUAL", "CULTURAL", "DIPLOMATIC", "ECONOMIC"}
DIRECTIONS = {"inbound", "outbound", "bidirectional"}
SCOPES = ("domestic", "regional", "global")
REVIEW_STATES = {"needs_topic_link", "out_of_current_scope"}


def read(path):
    return json.loads(Path(path).read_bytes())


def historical_run_ids():
    return {read(DISCOVERY / "h3-bukhara.v1.json")["run_id"],
            read(DISCOVERY / "h3-san-francisco-coasts.v1.json")["run_id"],
            *[r["run_id"] for r in read(DISCOVERY / "h3-regional-wasit-hatra.v1.json")["runs"]],
            *[r["run_id"] for r in read(DISCOVERY / "h3-batch-kut-sediment.v1.json")["runs"]]}


def validate_path(seed, roots):
    path = seed.get("path")
    if not isinstance(path, list) or not path:
        raise ValueError("external topic requires a reviewed relationship path")
    origin = path[0]["from"]
    if origin not in roots:
        raise ValueError("path must originate in the internal reference scope")
    seen = {origin}
    previous = origin
    for edge in path:
        evidence = edge["evidence"]
        url = urlsplit(evidence["url"])
        if (edge["from"] != previous or edge["to"] in seen or not edge["to"].strip()
            or edge["type"] not in RELATIONS or edge["direction"] not in DIRECTIONS
            or edge["topic_id"] != seed["id"] or edge["definition_id"] != seed["definition_id"]
            or not edge["time"].strip() or not edge["topic"].strip()
            or url.scheme != "https" or not url.hostname or not evidence["locator"].strip()):
            raise ValueError("invalid or topic-incompatible relationship edge")
        previous = edge["to"]
        seen.add(previous)
    if previous != seed["target_key"]:
        raise ValueError("path does not reach the reviewed target")


def validate(policy, index):
    if not re.fullmatch(r"satac-discovery-scope-v[1-9][0-9]*",policy["version"]):
        raise ValueError("unsupported scope policy")
    roots = set(policy["internal_path_roots"])
    if roots != {"makkah", "saudi_arabia"}:
        raise ValueError("unknown internal path roots")
    definitions = {d["id"]: d for d in index["registry"]["definitions"]}
    seen = set()
    for group in ("domestic", "external"):
        for seed in policy[group]:
            if (seed["id"] in seen or not seed["id"].strip() or seed["scope"] not in SCOPES
                or (seed["scope"] == "domestic") != (group == "domestic")
                or not seed["topic_basis"].strip() or not seed["query"].strip()
                or not seed["place_terms"] or any(not t.strip() for t in seed["place_terms"])
                or seed["definition_id"] not in definitions
                or seed["anchor_article_id"] not in index["rows"]
                or index["rows"][seed["anchor_article_id"]]["anchor"] is None):
                raise ValueError("invalid scope seed")
            if group == "external":
                validate_path(seed, roots)
            elif "path" in seed:
                raise ValueError("domestic seed does not require external path")
            seen.add(seed["id"])
    reviews = policy["historical_runs"]
    ids = [r["run_id"] for r in reviews]
    if len(ids) != len(set(ids)) or set(ids) != historical_run_ids():
        raise ValueError("historical scope review must cover each recorded run once")
    if any(r["disposition"] not in REVIEW_STATES or not r["reason"].strip() for r in reviews):
        raise ValueError("invalid historical scope disposition")
    return definitions


def report(root=ROOT, policy_path=None, limit=6, resolution=4):
    if policy_path is None:
        from pipelines.scope_revisions import active_policy_path
        policy_path = active_policy_path()
    if type(limit) is not int or not 1 <= limit <= 24:
        raise ValueError("limit must be 1..24")
    if type(resolution) is not int or not 0 <= resolution <= 15:
        raise ValueError("resolution must be 0..15")
    index = build(root)
    policy = read(policy_path)
    definitions = validate(policy, index)
    policy_fingerprint = digest(policy)
    plans = []
    seeds = [*policy["domestic"], *policy["external"]]
    for scope in SCOPES:
        for seed in (s for s in seeds if s["scope"] == scope):
            anchor = index["rows"][seed["anchor_article_id"]]
            cell = anchor["direct_level_cells"][resolution]
            definition = definitions[seed["definition_id"]]
            plan = task(index, cell, definition["id"], "regional",
                        definition["temporal_scope"], seed["place_terms"])
            # Scope authorization covers the exact reviewed topic, query and relation path,
            # not every KDB definition or query sharing the same H3 cell.
            record = {"seed_id":seed["id"],"scope":scope,"topic_basis":seed["topic_basis"],
                      "anchor_article_id":seed["anchor_article_id"],"plan":plan,
                      "query":seed["query"],"path":seed.get("path",[]),
                      "scope_policy_fingerprint":policy_fingerprint,
                      "executed":False,"local_presence_asserted":False,
                      "temporal_extent_asserted":False,"publication_decision":None}
            plans.append({**record,"scope_authorization_id":digest(record)})
    return {"version":"satac-scoped-growth-v1","policy_version":policy["version"],"policy_fingerprint":policy_fingerprint,
            "catalog_fingerprint":index["catalog_fingerprint"],
            "registry_fingerprint":index["registry_fingerprint"],"resolution":resolution,
            "priority_policy":"domestic_then_regional_then_global_reviewed_topics",
            "selected":plans[:limit],"budget_deferred":plans[limit:],
            "historical_review":policy["historical_runs"],
            "historical_planner_status":"superseded_for_active_discovery",
            "historical_candidates_auto_staged":0,"new_searches_executed":0,
            "local_tasks_completed":0,"canonical_writes":0,"publication_decision":None,
            "coverage_basis":"reviewed seed anchors only; no verified national mask or completeness estimate"}


def authorize(candidate, root=ROOT, policy_path=None):
    """Exact plan admission against the current trusted, reviewed scope registry.

    This is a research dispatch check, not validation of scientific truth, a
    general staging or publication gate, or a semantic classifier of new topics.
    """
    resolution = candidate["plan"]["resolution"]
    current = report(root, policy_path, limit=24, resolution=resolution)
    eligible = [*current["selected"], *current["budget_deferred"]]
    if candidate not in eligible:
        raise ValueError("research topic or plan not authorized by current reviewed scope")
    return candidate["scope_authorization_id"]


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--limit",type=int,default=6)
    p.add_argument("--resolution",type=int,default=4)
    p.add_argument("--output",type=Path)
    p.add_argument("--historical-v1",action="store_true",help="Show original E8 scope snapshot")
    a=p.parse_args()
    from pipelines.scope_revisions import active_policy_path
    path=POLICY if a.historical_v1 else active_policy_path()
    raw=json.dumps(report(policy_path=path,limit=a.limit,resolution=a.resolution),ensure_ascii=False,indent=2,sort_keys=True)+"\n"
    if a.output:
        a.output.write_text(raw,encoding="utf-8")
    else:
        print(raw,end="")


if __name__ == "__main__":
    main()
