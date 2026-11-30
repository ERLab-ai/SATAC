"""Stage a validated domestic editorial successor; no publication or activation."""
import argparse
import json
import os
from uuid import UUID

from pipelines.h3_domestic_discovery import MANIFESTS, history, replay

EXTERNAL_MANIFEST = MANIFESTS[0].with_name('h3-external-kufa-san-francisco.v1.json')
from pipelines.stage_h3_bukhara_enrichment import _stage_preview, payload
from pipelines.article_catalog import iter_catalog


def stage(conn, seed_id, expected_version):
    result = history()
    matches = [r for r in result["results"] if r["seed_id"] == seed_id]
    if len(matches) != 1:
        raise ValueError("unknown domestic research candidate")
    run = next(r for path in MANIFESTS for r in json.loads(path.read_bytes())["runs"] if r["seed_id"] == seed_id)
    return _stage_preview(conn, expected_version, matches[0], run)


def batch_candidates(external=False):
    """Replay once; preserve the recorded seed order and exact manifest identity."""
    paths = (EXTERNAL_MANIFEST,) if external else MANIFESTS
    runs = {r["seed_id"]: r for path in paths
            for r in json.loads(path.read_bytes())["runs"]}
    results = (replay(path=EXTERNAL_MANIFEST,expected_scope="external") if external else history())["results"]
    if len(runs) != len(results) or len({r["target_article"] for r in results}) != len(results):
        raise ValueError("batch requires one recorded successor per article")
    return [(row, runs[row["seed_id"]]) for row in results]


def stage_batch(conn, expected_release, external=False):
    """Stage all recorded successors atomically against the explicit active release.

    No release membership or current pointer is modified. An absent, changed or
    withheld original aborts the whole batch rather than silently overwriting it.
    """
    candidates = batch_candidates(external)
    originals = {a["id"]: payload(a, d["sources"])
                 for _, d, articles in iter_catalog() for a in articles}
    staged = []
    with conn.transaction():
        conn.execute("SELECT pg_advisory_xact_lock(716032)")
        active = conn.execute("SELECT release_id FROM knowledge.current_release").fetchone()
        if active != (expected_release,):
            raise ValueError("active release differs from expected release")
        resolved = []
        for row, manifest in candidates:
            key = row["target_article"]
            matches = conn.execute("""SELECT version_id, article FROM public_read.articles
                WHERE release_id=%s AND article->>'id'=%s""",
                (expected_release, key)).fetchall()
            if len(matches) != 1 or matches[0][1] != originals[key]:
                raise ValueError("eligible released original missing or changed: " + key)
            resolved.append((row, manifest, matches[0][0]))
        for row, manifest, original_id in resolved:
            successor = _stage_preview(conn, original_id, row, manifest)
            staged.append({"seed_id":row["seed_id"],"article_id":row["target_article"],
                           "original_version":str(original_id),"staged_version":str(successor)})
    return {"expected_release":str(expected_release),"staged":staged,
            "count":len(staged),"publication_decision":None}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    mode = p.add_mutually_exclusive_group(required=True)
    mode.add_argument("--seed")
    mode.add_argument("--release", type=UUID, help="Stage all recorded successors against this active release")
    mode.add_argument("--preview-batch", action="store_true", help="Offline preview; no database connection")
    p.add_argument("--external", action="store_true", help="Use only the two recorded external candidates")
    p.add_argument("--expected-version", type=UUID)
    p.add_argument("--stage", action="store_true")
    a = p.parse_args()
    if a.external and a.seed:
        p.error('external mode requires batch preview or release staging')
    if a.preview_batch:
        if a.stage or a.expected_version:
            p.error("preview does not stage or accept an expected version")
        rows = [{"seed_id":row["seed_id"],"article_id":row["target_article"],
                 "added_sections":row["sections_after"]-row["sections_before"],
                 "added_bibliography":row["new_source_count"]}
                for row, _ in batch_candidates(a.external)]
        result = {"count":len(rows),"candidates":rows,"publication_decision":None}
    else:
        if not a.stage or bool(a.seed) != bool(a.expected_version):
            p.error("use --stage and either --seed with --expected-version or --release")
        import psycopg
        with psycopg.connect(os.environ["SATAC_IMPORT_DSN"]) as conn:
            if a.release:
                result = stage_batch(conn,a.release,a.external)
            else:
                result = {"staged_version":str(stage(conn,a.seed,a.expected_version)),
                          "publication_decision":None}
    print(json.dumps(result,ensure_ascii=False))


if __name__ == "__main__":
    main()
