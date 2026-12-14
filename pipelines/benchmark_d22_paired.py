"""D22-d: same-host serial paired HTTP benchmark, disposable rehearsal only.

Run from the candidate checkout after the combined release rehearsal, before
its database is dropped. Both servers read the same database using its reader
role. No writes, production traffic, concurrency or latency acceptance gate.
"""
import argparse
from contextlib import contextmanager, ExitStack
import hashlib
import json
import os
from pathlib import Path
import platform
import socket
import statistics
import subprocess
import sys
import time
from uuid import UUID


BASELINE = "b250cdbb3d175d03085edb83127057d54d980e2d"
RELEASE = "d1400000-0000-4000-8000-000000000003"
ARCHIVE = "a3700000-0000-4000-8000-000000000004"


def require(condition, message):
    if not condition:
        raise AssertionError(message)


def digest(body):
    return hashlib.sha256(json.dumps(body, sort_keys=True, ensure_ascii=False,
                                     separators=(",", ":")).encode("utf-8")).hexdigest()


def git_sha(root):
    return subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=root, text=True).strip()


@contextmanager
def server(root, port):
    import httpx
    # Refuse to connect to an already running service on the chosen port.
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", port))
    process = subprocess.Popen([sys.executable, "-m", "uvicorn", "apps.api.main:app",
                                "--host", "127.0.0.1", "--port", str(port),
                                "--no-access-log"], cwd=root, stdout=subprocess.DEVNULL)
    try:
        with httpx.Client(base_url=f"http://127.0.0.1:{port}", timeout=15, trust_env=False) as client:
            for _ in range(100):
                require(process.poll() is None, "benchmark server exited")
                try:
                    if client.get("/health").status_code == 200:
                        break
                except httpx.RequestError:
                    pass
                time.sleep(.1)
            else:
                raise RuntimeError("benchmark server not ready")
            yield client
    finally:
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


def read(client, path, params):
    start = time.perf_counter()
    response = client.get(path, params=params)
    elapsed = (time.perf_counter() - start) * 1000
    if response.status_code != 200:
        code = "unknown"
        try:
            value = response.json().get("error", {}).get("code")
            if value in ("grid_busy", "grid_unavailable", "database_unavailable",
                         "reader_configuration_invalid", "release_not_found", "claim_not_found"):
                code = value
        except (ValueError, AttributeError, TypeError):
            pass
        raise RuntimeError(f"benchmark HTTP {response.status_code}: {code}")
    body = response.json()
    if "release" in params:
        require(body.get("release_id") == params["release"], "release mismatch")
    return body, elapsed, len(response.content)


def setup_cases(client):
    cases = []
    for label, slug, source_label, target_label, coordinates, target_coordinates, resolution, time_filter, target_count in (
        ("earthquake", "red_sea_rift", "usp00010vz", "usp000gxa6", (36.499, 25.203), (37.768, 25.207), 5, {"from": "1979", "to": "2009"}, 1),
        ("al_wajh", "al_wajh_carbonate_lagoon", "Al_Wajh_1", "Al_Wajh_2", (36.718030, 25.575843), (36.725113, 25.587413), 8, {"as_of": "2019"}, 2),
    ):
        article = read(client, "/api/v1/articles/" + slug, {"release": RELEASE, "include_knowledge_entities": "true"})[0]
        source, = [x for x in article["knowledge_entities"] if source_label in x["name"]]
        target, = [x for x in article["knowledge_entities"] if target_label in x["name"]]
        entity = read(client, "/api/v1/entities/" + source["entity_id"], {"release": RELEASE})[0]
        name, = [x for x in entity["names"] if x["version_id"] == source["name_version_id"]]

        def cell(coords, res):
            return read(client, "/api/v1/h3/point", {"lon": coords[0], "lat": coords[1], "resolution": res})[0]["cell_id"]

        left, right = cell(coordinates, resolution), cell(target_coordinates, resolution)
        require(left != right, "comparison cells must differ")
        common = {"release": RELEASE, "certainty": "certain", **time_filter}
        negative = {"release": RELEASE, "certainty": "certain", **({"as_of": "1979"} if label == "earthquake" else time_filter)}
        negative_cell = left if label == "earthquake" else cell(coordinates, 0)
        claim_path = "/api/v1/claims/" + name["claim_id"]
        identity = {"source": source["name_version_id"], "target": target["name_version_id"],
                    "article": slug, "left": left, "right": right, "target_count": target_count}
        cases.extend([
            {"case": label + "/editorial_context", "phase": "editorial_context", "path": claim_path,
             "params": {"release": RELEASE, "include_article_contexts": "true"}, **identity},
            {"case": label + "/comparison_targets", "phase": "comparison_targets", "path": claim_path,
             "params": {**common, "point_comparison_cell": left}, **identity},
            {"case": label + "/comparison", "phase": "comparison", "path": "/api/v1/h3/cells/" + left + "/dated-comparison",
             "params": {**common, "compare_cell": right}, **identity},
            {"case": label + "/no_matching_targets", "phase": "no_matching_targets", "path": claim_path,
             "params": {**negative, "point_comparison_cell": negative_cell}, **identity},
        ])
    return cases


def validate(body, case):
    require(body["release_id"] == case["params"]["release"], "incorrect release")
    phase = case["phase"]
    if phase == "editorial_context":
        require(body["claim"]["version_id"] == case["source"], "wrong source version")
        require(body["article_contexts_role"] == "editorial_context_only", "incorrect editorial role")
        require(any(x["article_id"] == case["article"] and x["name_version_id"] == case["source"] for x in body["article_contexts"]), "missing source context")
    elif phase in ("comparison_targets", "no_matching_targets"):
        result = body["point_comparison"]
        require(body["claim"]["version_id"] == case["source"] == result["source_version_id"], "wrong source version")
        require(result["role"] == "shared_editorial_context_and_dated_point_only", "incorrect target role")
        require(result["source_cell"] == case["params"]["point_comparison_cell"], "wrong source cell")
        require(result["complete"] is True, "incomplete target query")
        for field in ("as_of", "from", "to", "certainty"):
            require(result[field] == case["params"].get(field), "wrong temporal scope")
        targets = result["targets"]
        if phase == "no_matching_targets":
            require(targets == [], "incorrect negative case")
        else:
            require(len(targets) == case["target_count"], "incorrect target count")
            require(any(x["name_version_id"] == case["target"] and x["cell_id"] == case["right"] for x in targets), "missing target")
    elif phase == "comparison":
        result = body
        require(result["mode"] == "place" and result["evidence_kind"] == "points" and result["complete"] is True, "incorrect comparison scope")
        for side, cell_id, version in (("left", case["left"], case["source"]), ("right", case["right"], case["target"])):
            page = result[side]
            require(page["release_id"] == RELEASE and page["cell_id"] == cell_id, "wrong comparison side")
            require(any(x["version_id"] == version for x in page["records"]), "missing comparison witness")
            for field in ("as_of", "from", "to", "certainty"):
                require(page[field] == case["params"].get(field), "wrong side temporal scope")
    else:
        raise ValueError("unknown phase")
    if phase != "editorial_context":
        require(result["local_presence_asserted"] is False and result["historical_change_asserted"] is False, "unsupported inference")


def paired_case(clients, case, pairs, warmup):
    require(type(pairs) is int and pairs >= 2 and pairs % 2 == 0, "positive even pair count required")
    require(type(warmup) is int and warmup >= 0 and warmup % 2 == 0, "nonnegative even warmup required")
    samples = {"before": [], "after": []}
    differences, ratios, hashes, sizes = [], [], set(), set()
    orders = []
    for i in range(warmup + pairs):
        order = ("before", "after") if i % 2 == 0 else ("after", "before")
        values = {}
        for side in order:
            body, elapsed, size = read(clients[side], case["path"], case["params"])
            validate(body, case)
            hashes.add(digest(body))
            sizes.add(size)
            require(len(hashes) == 1, f"response drift: {case['case']}")
            require(elapsed > 0, "nonpositive measurement")
            values[side] = elapsed
        if i >= warmup:
            orders.append(order)
            for side in order:
                samples[side].append(round(values[side], 3))
            differences.append(values["after"] - values["before"])
            ratios.append(values["after"] / values["before"])
    medians = {k: round(statistics.median(v), 3) for k, v in samples.items()}
    return {"case": case["case"], "pairs": pairs, "warmup_pairs": warmup,
            "orders": orders, "samples_ms": samples, "medians_ms": medians,
            "median_paired_delta_ms": round(statistics.median(differences), 3),
            "median_paired_reduction_pct": round((1 - statistics.median(ratios)) * 100, 2),
            "response_sha256": next(iter(hashes)), "decoded_response_byte_counts": sorted(sizes),
            "identical_public_json": True}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline-root", type=Path, required=True)
    parser.add_argument("--candidate-root", type=Path, default=Path.cwd())
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if (os.environ.get("GITHUB_ACTIONS") != "true" or os.environ.get("SATAC_D14_REHEARSAL") != "1"
            or os.environ.get("SATAC_BENCHMARK_ONLY") != "1"):
        raise RuntimeError("disposable benchmark flags required")
    import psycopg
    from psycopg.conninfo import conninfo_to_dict
    dsn = os.environ["SATAC_READER_DSN"]
    options = conninfo_to_dict(dsn)
    require(options.get("host") == "127.0.0.1" and options.get("dbname") == "satac_d14_rehearsal"
            and options.get("user") == "satac_api_test" and not options.get("hostaddr")
            and not options.get("service"), "expected local disposable reader DSN")
    with psycopg.connect(dsn, connect_timeout=5) as conn:
        conn.execute("SET TRANSACTION READ ONLY")
        database, pg, postgis = conn.execute("SELECT current_database(),version(),public.PostGIS_Full_Version()").fetchone()
        require(database == "satac_d14_rehearsal", "benchmark restricted to disposable rehearsal database")
        releases = {str(x[0]) for x in conn.execute("SELECT release_id FROM public_read.releases WHERE release_id=ANY(%s)", ([UUID(RELEASE), UUID(ARCHIVE)],))}
        require(releases == {RELEASE, ARCHIVE}, "expected releases missing")
        count = conn.execute("SELECT count(*) FROM public_read.release_claims WHERE release_id=%s", (UUID(RELEASE),)).fetchone()[0]
    before, after = args.baseline_root.resolve(), args.candidate_root.resolve()
    before_sha, after_sha = git_sha(before), git_sha(after)
    require(before_sha == BASELINE and before_sha != after_sha, "incorrect pinned baseline or identical checkouts")
    with ExitStack() as stack:
        clients = {"before": stack.enter_context(server(before, 8765)), "after": stack.enter_context(server(after, 8766))}
        cases = setup_cases(clients["before"])
        require(cases == setup_cases(clients["after"]), "fixture setup mismatch")
        require(len(cases) == 8 and len({c["case"] for c in cases}) == 8, "incorrect case inventory")
        results = [paired_case(clients, c, pairs=10, warmup=2) for c in cases]
    report = {"format": "satac-d22-paired-api-v1", "scope": "disposable_combined_ci_clone",
              "baseline_sha": before_sha, "candidate_sha": after_sha, "release_id": RELEASE,
              "public_claim_versions": count, "ci_run_id": os.environ.get("GITHUB_RUN_ID"),
              "environment": {"os": platform.platform(), "python": platform.python_version(), "cpu_count": os.cpu_count(), "postgresql": pg, "postgis": postgis},
              "method": "serial alternating paired requests, two local servers, same read-only database, warmed per case; no concurrent load",
              "measured_requests": sum(2*r["pairs"] for r in results),
              "warmup_requests": sum(2*r["warmup_pairs"] for r in results),
              "setup_requests_excluded": True, "timing": "client wall time through HTTP body retrieval; JSON validation outside timer",
              "production_traffic_measured": False, "acceptance_decision": None, "results": results}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print("D22_PAIRED_REPORT " + json.dumps(report, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
