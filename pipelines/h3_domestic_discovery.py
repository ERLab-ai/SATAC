"""Replay recorded domestic research and derive the next scoped batch.

No network calls, publication, automatic novelty verdict or local coverage promotion.
"""
import argparse
import json
from pathlib import Path

from pipelines.article_catalog import ROOT, iter_catalog
from pipelines.discovery_pilot import source_key
from pipelines.h3_growth import digest
from pipelines.h3_growth_cycle import normalized
from pipelines.h3_scoped_growth import report as scope_report, authorize
from pipelines.scope_revisions import git_blob, active_policy_path, policy_for_blob
from pipelines.spatial_knowledge_index import review_state

MANIFEST = Path(__file__).resolve().parents[1] / "data/discovery/h3-domestic-rabigh-tayma.v1.json"


MANIFESTS = (MANIFEST, MANIFEST.with_name("h3-domestic-ahsa-jeddah-rabadhah.v1.json"),
             MANIFEST.with_name("h3-domestic-lunayyir-tuwaiq-farasan.v1.json"),
             MANIFEST.with_name("h3-domestic-saffaqah-dadan-najran.v1.json"),
             MANIFEST.with_name("h3-domestic-raydah-saq-mahd.v1.json"),
             MANIFEST.with_name("h3-domestic-duma-salwa-rail.v1.json"),
             MANIFEST.with_name("h3-domestic-arar-rijal-kharj-thaj.v1.json"),
             MANIFEST.with_name("h3-domestic-juniper-shamal-shield.v1.json"),
             MANIFEST.with_name("h3-domestic-wajid-habawnah-jazan.v1.json"),
             MANIFEST.with_name("h3-domestic-qassim-falah-manuscripts.v1.json"),
             MANIFEST.with_name("h3-domestic-wolf-falconry-sadu.v1.json"),
             MANIFEST.with_name("h3-domestic-baljurashi-census-hejaz.v1.json"),
             MANIFEST.with_name("h3-domestic-coffee-terraces-wajh.v1.json"),
             MANIFEST.with_name("h3-domestic-asha-abraha-jazm.v1.json"),
             MANIFEST.with_name("h3-domestic-dadan-palm.v1.json"))


EXTERNAL_MANIFEST = MANIFEST.with_name("h3-external-kufa-san-francisco.v1.json")


def source_identities(source):
    identities = {source_key(source["url"])}
    doi = source.get("doi")
    if doi is not None:
        if not isinstance(doi,str) or not doi.startswith("10.") or "/" not in doi:
            raise ValueError("invalid DOI")
        identities.add(source_key("https://doi.org/" + doi))
    return identities


def replay(root=ROOT, path=MANIFEST, policy_path=None, *, expected_scope="domestic"):
    if expected_scope not in ("domestic", "external"):
        raise ValueError("invalid requested scope")
    m = json.loads(Path(path).read_bytes())
    registered = policy_for_blob(m['policy_blob'])
    policy_path = registered if policy_path is None else Path(policy_path)
    if git_blob(policy_path) != git_blob(registered):
        raise ValueError('explicit policy differs from registered research snapshot')
    if (m["version"] != "satac-"+expected_scope+"-discovery-v1" or m["scope"] != expected_scope
        or m["resolution"] != 4 or not m["runs"] or not m["batch_id"].strip()
        or not m["date"].strip() or git_blob(policy_path) != m["policy_blob"]):
        raise ValueError("invalid or changed reviewed batch basis")
    scope = scope_report(root=root, policy_path=policy_path, limit=24, resolution=4)
    seeds = {p["seed_id"]: p for p in [*scope["selected"], *scope["budget_deferred"]]}
    articles, by_url = {}, {}
    for collection, d, rows in iter_catalog(root):
        for a in rows:
            articles[a["id"]] = (collection, a, d["sources"])
            for k in a["sources"]:
                by_url.setdefault(source_key(d["sources"][k][1]), set()).add(a["id"])
    results, seen_runs, seen_seeds, queries = [], set(), set(), set()
    for run in m["runs"]:
        seed = seeds[run["seed_id"]]
        if (seed["scope"] not in (("domestic",) if expected_scope=="domestic" else ("regional","global")) or seed["anchor_article_id"] != run["article_id"]
            or seed["plan"]["definition_id"] != run["definition_id"]
            or seed["query"] != run["query"] or run["run_id"] in seen_runs
            or run["seed_id"] in seen_seeds or run["coverage"] != "partial"
            or run["local_presence_asserted"] is not False
            or run["temporal_extent_asserted"] is not False
            or run["publication_decision"] is not None or not run["scope_note"].strip()
            or not run["sources"] or not run["sections"]):
            raise ValueError("research does not match reviewed requested scope")
        authorization_id = authorize(seed, root=root, policy_path=policy_path)
        seen_runs.add(run["run_id"])
        seen_seeds.add(run["seed_id"])
        q = [normalized(s) for s in [run["query"], *run["additional_queries"]]]
        if not all(q) or len(set(q)) != len(q) or queries.intersection(q):
            raise ValueError("duplicate or empty recorded query")
        queries.update(q)
        collection, article, bib = articles[run["article_id"]]
        if (collection != run["collection"]
            or git_blob(Path(root)/collection) != run["collection_blob"]
            or len(article["sections"]) != run["expected_before"]["sections"]
            or article["sources"] != run["expected_before"]["sources"]):
            raise ValueError("original article collection changed; reconcile patch")
        bibliography = {k:bib[k] for k in article["sources"]}
        source_ids = list(article["sources"])
        mappings, source_matches, source_keys = {}, {}, set()
        for name, s in run["sources"].items():
            if (not name.strip() or not all(s[k].strip() for k in ("title","locator","published"))
                or s["access"] not in {"readable_abstract","readable_publisher_sections","readable_institutional_report","readable_news_report"}):
                raise ValueError("missing source metadata")
            identities = source_identities(s)
            if identities & source_keys:
                raise ValueError("duplicate recorded source identity")
            source_keys.update(identities)
            source_matches[name] = sorted({a for identity in identities for a in by_url.get(identity,set())})
            existing = [k for k,v in bibliography.items() if source_key(v[1]) in identities]
            if len(existing)>1:
                raise ValueError("ambiguous existing bibliography identity")
            if existing:
                mappings[name] = existing[0]
            else:
                new = "h3_" + run["article_id"] + "_" + name
                if new in bibliography:
                    raise ValueError("bibliography key collision")
                bibliography[new] = [s["title"],s["url"]]
                source_ids.append(new)
                mappings[name] = new
        sections = list(article["sections"])
        titles = {s["title"] for s in sections}
        used = set()
        for s in run["sections"]:
            if (not s["title"].strip() or s["title"] in titles or not s["text"].strip()
                or not s["source_ids"] or not set(s["source_ids"]) <= mappings.keys()):
                raise ValueError("invalid editorial section")
            titles.add(s["title"])
            used.update(s["source_ids"])
            sections.append({"title":s["title"],"text":s["text"]})
        if used != mappings.keys():
            raise ValueError("unused recorded source")
        preview = {**article,"sections":sections,"sources":source_ids}
        results.append({"run_id":run["run_id"],"seed_id":run["seed_id"],
            "target_article":article["id"],"scope_authorization_id":authorization_id,
            "recorded_queries":[run["query"],*run["additional_queries"]],
            "regional_coverage":review_state("partial",search_ref=run["run_id"]),
            "local_coverage":seed["plan"]["coverage"],"scope_note":run["scope_note"],
            "source_url_or_doi_matches":source_matches,"source_bibliography_keys":mappings,
            "article_preview":preview,"bibliography_preview":bibliography,
            "sections_before":len(article["sections"]),"sections_after":len(sections),
            "new_source_count":len(source_ids)-len(article["sources"]),
            "semantic_novelty":"not_assessed","publication_decision":None,
            "candidate_fingerprint":digest({"run":run,"scope_authorization_id":authorization_id})})
    return {"batch_id":m["batch_id"],"date":m["date"],
        "scope_policy_fingerprint":scope["policy_fingerprint"],"policy_blob":m["policy_blob"],
        "catalog_fingerprint":scope["catalog_fingerprint"],
        "registry_fingerprint":scope["registry_fingerprint"],
        "results":results,"recorded_runs":len(results),"distinct_query_texts":len(queries),
        "catalog_articles_compared":len(articles),"local_tasks_completed":0,
        "canonical_writes":0,"publication_decision":None}


def history(root=ROOT, paths=MANIFESTS):
    """Append-only batch replay with cross-batch scope and query identity guards."""
    batches = [replay(root=root,path=p) for p in paths]
    if not batches:
        raise ValueError("no research batches")
    basis = ("catalog_fingerprint","registry_fingerprint")
    if any(any(b[k] != batches[0][k] for k in basis) for b in batches):
        raise ValueError("research batch basis mismatch")
    results, runs, seeds, queries, batch_ids = [], set(), set(), set(), set()
    for b in batches:
        if b["batch_id"] in batch_ids:
            raise ValueError("duplicate batch")
        batch_ids.add(b["batch_id"])
        for r in b["results"]:
            q = {normalized(s) for s in r["recorded_queries"]}
            if r["run_id"] in runs or r["seed_id"] in seeds or q & queries:
                raise ValueError("duplicate recorded research across batches")
            runs.add(r["run_id"])
            seeds.add(r["seed_id"])
            queries.update(q)
            results.append(r)
    return {**{k:batches[0][k] for k in basis},
            "scope_policy_fingerprints":sorted({b["scope_policy_fingerprint"] for b in batches}),
            "policy_blobs":sorted({b["policy_blob"] for b in batches}),
            "batches":[b["batch_id"] for b in batches],"results":results,
            "recorded_runs":len(results),"distinct_query_texts":len(queries),
            "catalog_articles_compared":batches[0]["catalog_articles_compared"],
            "local_tasks_completed":0,"canonical_writes":0,"publication_decision":None}


def next_cycle(root=ROOT, limit=6, resolution=4):
    # Plan capacity and authorization are separate from research history.
    if type(limit) is not int or not 1 <= limit <= 24:
        raise ValueError("limit must be 1..24")
    raw = scope_report(root=root, policy_path=active_policy_path(), limit=24, resolution=resolution)
    recorded_history = history(root=root)
    external_history = replay(root=root,path=EXTERNAL_MANIFEST,expected_scope="external")
    if any(raw[k] != h[k] for h in (recorded_history,external_history)
           for k in ("catalog_fingerprint","registry_fingerprint")):
        raise ValueError("research basis changed; reconcile history")
    results = recorded_history["results"] + external_history["results"]
    used = {(r["seed_id"], normalized(r["recorded_queries"][0])):r for r in results}
    if len(used) != len(results) or len({r["seed_id"] for r in results}) != len(results) or len({r["run_id"] for r in results}) != len(results):
        raise ValueError("duplicate recorded domestic/external research")
    queries = [normalized(q) for r in results for q in r["recorded_queries"]]
    if len(set(queries)) != len(queries):
        raise ValueError("duplicate recorded domestic/external query")
    available, recorded = [], []
    for candidate in [*raw["selected"], *raw["budget_deferred"]]:
        key = (candidate["seed_id"],normalized(candidate["query"]))
        if key in used:
            recorded.append({"seed_id":key[0],"run_id":used[key]["run_id"],
                "status":"recorded_partial_regional_search",
                "local_coverage":candidate["plan"]["coverage"],
                "reason":"exact reviewed query already recorded; deliberate followup requires new plan"})
        else:
            available.append(candidate)
    return {**raw,"version":"satac-scoped-growth-v3",
            "selected":available[:limit],"budget_deferred":available[limit:],
            "recorded_topic_queries":recorded,"recorded_domestic_runs":recorded_history["recorded_runs"],
            "recorded_domestic_query_texts":recorded_history["distinct_query_texts"],
            "recorded_external_runs":external_history["recorded_runs"],
            "recorded_external_query_texts":external_history["distinct_query_texts"],
            "external_history_fingerprint":digest(external_history),
            "historical_policy_blobs":recorded_history["policy_blobs"],
            "active_policy_blob":git_blob(active_policy_path()),
            "domestic_history_fingerprint":digest(recorded_history),
            "local_tasks_completed":0,"new_searches_executed":0}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output",type=Path)
    p.add_argument("--history",action="store_true",help="Replay all recorded domestic batches")
    a=p.parse_args()
    raw=json.dumps(history() if a.history else replay(),ensure_ascii=False,indent=2,sort_keys=True)+"\n"
    if a.output:
        a.output.write_text(raw,encoding="utf-8")
    else:
        print(raw,end="")


if __name__ == "__main__":
    main()
