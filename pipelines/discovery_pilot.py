"""Replay the recorded discovery pilot, compare sources, and search the sparse index.

The external searches were performed interactively; this module makes no network
requests and never promotes candidates to canonical claims or public releases.
"""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
from urllib.parse import urlsplit, unquote
from pipelines.article_catalog import ROOT, iter_catalog
from pipelines.spatial_knowledge_index import build_index, query_plan, cell_view

MANIFEST = Path(__file__).resolve().parents[1] / "data/discovery/pilot.v1.json"


def source_key(url):
    """Conservative URL identity. Ignore fragments; retain query parameters."""
    u = urlsplit(url)
    if u.scheme not in ("http", "https") or not u.hostname:
        raise ValueError("invalid source URL")
    path = unquote(u.path).rstrip("/")
    if u.hostname.lower() in ("doi.org", "dx.doi.org"):
        return "doi:" + path.lstrip("/").lower()
    if u.hostname.lower() == "journals.plos.org" and u.query.startswith("id=10.") and "&" not in u.query:
        return "doi:" + unquote(u.query[3:]).lower()
    return u.hostname.lower() + path + ("?" + u.query if u.query else "")


def fingerprint(run):
    scope = {k: run[k] for k in ("grid_version", "registry_version", "cell_id",
             "definition_id", "definition_version", "spatial_scope", "temporal_scope",
             "scale", "query", "source_scope", "language", "place_terms")}
    return hashlib.sha256(json.dumps(scope, sort_keys=True, ensure_ascii=False,
                                   separators=(",", ":")).encode()).hexdigest()


def replay(root=ROOT, path=MANIFEST):
    index = build_index(root)
    manifest = json.loads(Path(path).read_bytes())
    cells = {c["cell_id"]: c for c in index["grid"]["cell_inventory"]}
    articles = {a["article_id"]: a for a in index["articles"]}
    defs = {d["id"]: d for d in index["registry"]["definitions"]}
    by_source = defaultdict(set)
    for name, d, rows in iter_catalog(root):
        for a in rows:
            for k in a["sources"]:
                by_source[source_key(d["sources"][k][1])].add(a["id"])
    seen_runs, seen_inputs, seen_sources = set(), set(), set()
    results = []
    for run in manifest["runs"]:
        if run["run_id"] in seen_runs:
            raise ValueError("duplicate run identity")
        seen_runs.add(run["run_id"])
        anchor = articles[run["anchor_article_id"]]
        if run["cell_id"] not in anchor["candidate_cell_ids"]:
            raise ValueError("unsubstantiated anchor-to-cell selection")
        cell = cells[run["cell_id"]]
        d = defs[run["definition_id"]]
        if (run["grid_version"] != cell["grid_version"] or
            run["registry_version"] != index["registry"]["version"] or
            run["definition_version"] != d["version"] or
            run["spatial_scope"] != "regional" or
            run["horizontal_definition_id"] not in defs or
            not run["query"].strip() or not run["executed_date"] or
            run["outcome"] != "source_candidates" or not run["sources"]):
            raise ValueError("invalid recorded search scope")
        fp = fingerprint(run)
        if fp in seen_inputs:
            raise ValueError("duplicate research scope")
        seen_inputs.add(fp)
        plan = query_plan(index["registry"], cell, d["id"], run["spatial_scope"],
                          run["temporal_scope"], run["place_terms"])
        candidates = []
        for s in run["sources"]:
            if (s["access"] not in {"publisher_abstract", "repository_abstract",
                                    "readable_section", "search_snippet_only"}
                or not all(s[k].strip() for k in ("title", "locator", "summary", "limit"))
                or s["proposed_role"] != "regional_context"
                or s["disposition"] != "candidate_only"
                or s["novelty"] != "not_assessed"):
                raise ValueError("invalid candidate disposition")
            key = source_key(s["url"])
            if (run["run_id"], key) in seen_sources:
                raise ValueError("duplicate source in same run")
            seen_sources.add((run["run_id"], key))
            matched = sorted(by_source[key])
            candidates.append({**s, "matched_article_ids": matched,
                "source_identity_status": "matched_catalog_url" if matched else "url_not_matched",
                "knowledge_novelty": "not_assessed",
                "local_presence_asserted": False, "published": False})
        results.append({**run, "input_fingerprint": fp, "plan": plan,
                        "candidates": candidates, "candidate_coverage": "not_assessed"})
    # Actual local search, not an external search or a claim of absent phenomena.
    low = next(c for c in cells.values() if c["neighbor_ids"]
               and c["cell_id"] not in index["article_ids_by_cell"]
               and not c["inherited_province_ids"] and c["source_watercourse_km"] == 0)
    local = cell_view(index, low["cell_id"])
    hits = len(local["reference_articles"])
    local_result = {"cell_id": low["cell_id"], "center": low["center"],
        "query": "reference_articles by exact cell_id", "source_scope": "500-article candidate index",
        "definition_scope": "all mapped article categories", "temporal_scope": "all thematic eras",
        "result_count": hits, "outcome": "no_reference_anchor_match" if hits == 0 else "matches",
        "coverage_status": "not_explored", "note": "Index lookup only; not a search of the external world."}
    all_candidates = [s for r in results for s in r["candidates"]]
    return {"manifest_version": manifest["version"], "baseline": manifest["baseline"],
        "external_searches_recorded": len(results), "external_searches_executed_by_replay": 0,
        "unique_input_fingerprints": len(seen_inputs), "source_candidates": len(all_candidates),
        "source_access": dict(Counter(s["access"] for s in all_candidates)),
        "source_identity_status": dict(Counter(s["source_identity_status"] for s in all_candidates)),
        "new_knowledge_confirmed": 0, "direct_local_claims": 0, "published": 0,
        "local_index_searches_executed": 1, "local_index_search": local_result, "runs": results}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output", type=Path)
    args = p.parse_args()
    raw = json.dumps(replay(), ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(raw, encoding="utf-8")
    else:
        print(raw, end="")


if __name__ == "__main__":
    main()
