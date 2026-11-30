"""Bounded live bibliographic discovery; candidate metadata only, never publishes.

Run from a separate research environment, without database credentials.
A durable local journal prevents repeating reserved queries, even after a crash.
"""
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import sqlite3
from urllib.parse import urlencode
from urllib.request import Request, build_opener, HTTPRedirectHandler

from pipelines.h3_growth_cycle import normalized

PROVIDER = "crossref-works-v1"
MAX_BYTES = 1_000_000


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def crossref(query, rows):
    if type(rows) is not int or not 1 <= rows <= 10:
        raise ValueError("rows must be 1..10")
    url = "https://api.crossref.org/works?" + urlencode({
        "query.bibliographic": query, "rows": rows, "select": "DOI,title,published"})
    req = Request(url, headers={"Accept": "application/json", "User-Agent": "SATAC-discovery/1.0"})
    with build_opener(NoRedirect()).open(req, timeout=15) as response:
        raw = response.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError("provider response exceeds size limit")
    payload = json.loads(raw)
    items = payload["message"]["items"]
    if not isinstance(items, list) or len(items) > rows:
        raise ValueError("unexpected provider response")
    results = []
    seen = set()
    for item in items:
        doi = item.get("DOI", "")
        if not isinstance(doi, str) or not doi.startswith("10.") or "/" not in doi:
            continue
        doi = doi.strip().lower()
        if doi in seen:
            continue
        seen.add(doi)
        titles = item.get("title", [])
        title = titles[0][:1000] if isinstance(titles, list) and titles and isinstance(titles[0], str) else ""
        results.append({"doi": doi, "title": title,
                        "access": "bibliographic_metadata_only",
                        "rights": "not_assessed", "evidence_status": "unverified"})
    return results, hashlib.sha256(raw).hexdigest()


def candidates():
    """Use only exact active reviewed plans, excluding domestic AND external history."""
    from pipelines.h3_scoped_growth import report, authorize
    from pipelines.h3_domestic_discovery import history, replay
    from pipelines.stage_h3_domestic_enrichment import EXTERNAL_MANIFEST
    raw = report(limit=24, resolution=4)
    prior = history()
    external = replay(path=EXTERNAL_MANIFEST, expected_scope="external")
    for old in (prior, external):
        if any(raw[k] != old[k] for k in ("catalog_fingerprint", "registry_fingerprint")):
            raise ValueError("research basis changed; reconcile history")
    records = prior["results"] + external["results"]
    seeds = {row["seed_id"] for row in records}
    queries = {normalized(q) for row in records for q in row["recorded_queries"]}
    result = []
    for plan in raw["selected"] + raw["budget_deferred"]:
        if plan["seed_id"] in seeds or normalized(plan["query"]) in queries:
            continue
        authorize(plan)
        result.append(plan)
    return result


def now():
    return datetime.now(timezone.utc).isoformat()


def open_journal(path):
    conn = sqlite3.connect(path, timeout=15)
    conn.execute("""CREATE TABLE IF NOT EXISTS discovery_attempts (
        query_key TEXT PRIMARY KEY, query TEXT NOT NULL, plan TEXT NOT NULL,
        provider TEXT NOT NULL, started_at TEXT NOT NULL, finished_at TEXT,
        status TEXT NOT NULL CHECK(status IN ('reserved','metadata_found','no_metadata_found','failed')),
        result TEXT, response_sha256 TEXT, error TEXT)""")
    conn.commit()
    return conn


def key(query):
    return hashlib.sha256((PROVIDER + "\\0" + normalized(query)).encode()).hexdigest()


def run(conn, plans, *, execute=False, limit=3, rows=5, provider=crossref):
    if type(limit) is not int or not 1 <= limit <= 6:
        raise ValueError("limit must be 1..6")
    if type(rows) is not int or not 1 <= rows <= 10:
        raise ValueError("rows must be 1..10")
    selected, suppressed, attempts = [], [], []
    seen = set()
    for plan in plans:
        query = plan["query"]
        if not isinstance(query, str) or not normalized(query) or len(query) > 1000:
            raise ValueError("invalid query")
        ident = key(query)
        if ident in seen or conn.execute("SELECT 1 FROM discovery_attempts WHERE query_key=?", (ident,)).fetchone():
            suppressed.append(plan["seed_id"])
            continue
        seen.add(ident)
        if len(selected) >= limit:
            break
        if not execute:
            selected.append(plan["seed_id"])
            continue
        # Commit reservation before I/O. A crash leaves an auditable reserved row,
        # not an automatic retry of an uncertain external request.
        with conn:
            inserted = conn.execute("""INSERT OR IGNORE INTO discovery_attempts
                (query_key,query,plan,provider,started_at,status) VALUES(?,?,?,?,?,'reserved')""",
                (ident, query, json.dumps(plan, ensure_ascii=False, sort_keys=True), PROVIDER, now())).rowcount
        if not inserted:
            suppressed.append(plan["seed_id"])
            continue
        selected.append(plan["seed_id"])
        try:
            items, checksum = provider(query, rows)
            if not isinstance(items, list) or len(items) > rows:
                raise ValueError("invalid provider result")
            status = "metadata_found" if items else "no_metadata_found"
            result = json.dumps(items, ensure_ascii=False, sort_keys=True)
            error = None
        except Exception as exc:
            status, result, checksum, error = "failed", None, None, type(exc).__name__
        with conn:
            conn.execute("""UPDATE discovery_attempts SET finished_at=?,status=?,result=?,
                response_sha256=?,error=? WHERE query_key=? AND status='reserved'""",
                (now(), status, result, checksum, error, ident))
        attempts.append({"seed_id": plan["seed_id"], "status": status,
                         "metadata_candidates": len(items) if status == "metadata_found" else 0})
    return {"provider": PROVIDER, "selected": selected, "suppressed": suppressed,
            "attempts": attempts, "request_budget": limit, "requests_reserved": len(attempts),
            "local_tasks_completed": 0, "canonical_writes": 0, "publication_decision": None,
            "mode": "execute" if execute else "preview"}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--journal", type=Path, required=True)
    p.add_argument("--execute", action="store_true", help="Permit bounded live provider requests")
    p.add_argument("--limit", type=int, default=3)
    p.add_argument("--rows", type=int, default=5)
    a = p.parse_args()
    plans = candidates()
    conn = open_journal(a.journal)
    try:
        print(json.dumps(run(conn, plans, execute=a.execute, limit=a.limit, rows=a.rows), ensure_ascii=False))
    finally:
        conn.close()


if __name__ == "__main__":
    main()
