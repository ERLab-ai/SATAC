"""D22-z: reconcile disposable journey diagnostics; no latency acceptance gate."""
import argparse
import json
import math
import re
import statistics
from pathlib import Path

from pipelines.benchmark_d22_paired import BASELINE, RELEASE, require

SCOPE = "disposable_combined_ci_clone"
PHASES = ("editorial_context", "comparison_targets", "comparison", "no_matching_targets")
SCENARIOS = ("earthquake", "al_wajh")
FAMILIES = {"editorial_context": "claim_editorial_context",
            "comparison_targets": "claim_comparison_targets",
            "comparison": "h3_dated_comparison",
            "no_matching_targets": "claim_comparison_targets"}


def positive(value):
    return type(value) in (int, float) and math.isfinite(value) and value > 0


def close(actual, expected, tolerance, label):
    require(type(actual) in (int, float) and math.isfinite(actual)
            and abs(actual - expected) <= tolerance, label)


def by_key(rows, key, expected):
    result = {r[key]: r for r in rows}
    require(len(rows) == len(result) == len(expected) and set(result) == set(expected),
            f"incorrect or duplicate {key} inventory")
    return result


def audit(paired, reports):
    require(paired["format"] == "satac-d22-paired-api-v1"
            and paired["scope"] == SCOPE and paired["release_id"] == RELEASE,
            "incorrect paired scope")
    sha, run = paired["candidate_sha"], paired["ci_run_id"]
    require(paired["baseline_sha"] == BASELINE and sha != BASELINE
            and isinstance(sha, str) and re.fullmatch(r"[0-9a-f]{40}", sha)
            and isinstance(run, str) and run.isdigit(), "incorrect measurement identity")
    require(type(paired["public_claim_versions"]) is int and paired["public_claim_versions"] > 0,
            "invalid public claim count")
    require(paired["production_traffic_measured"] is False
            and paired["acceptance_decision"] is None
            and paired["setup_requests_excluded"] is True, "incorrect measurement limits")
    expected_cases = [s + "/" + p for s in SCENARIOS for p in PHASES]
    cases = by_key(paired["results"], "case", expected_cases)
    require(set(reports) == {"api", "browser-earthquake", "browser-al-wajh"}, "incorrect report inventory")
    for report in reports.values():
        require(report["format"] == "satac-d22-journey-diagnostics-v1"
                and report["scope"] == SCOPE and report["checkout_sha"] == sha
                and report["ci_run_id"] == run and report["production_traffic_measured"] is False
                and report["acceptance_decision"] is None, "journey provenance mismatch")
    serial = reports["api"]["metrics"]
    require(serial["serial"] is True and serial["setup_requests_excluded"] is True
            and serial["warmup_controlled"] is False, "incorrect serial method")
    scenarios = by_key(serial["scenarios"], "scenario", ("earthquake", "al-wajh"))
    results, browsers = [], []
    measured = warmups = serial_count = 0
    for scenario in SCENARIOS:
        serial_name = scenario.replace("_", "-")
        entry = scenarios[serial_name]
        require(entry["release"] == RELEASE and entry["repetitions"] == 3
                and entry["measured_requests"] == len(entry["raw"]) == 12, "serial scope/count")
        summaries = by_key(entry["summary"], "phase", PHASES)
        browser = reports["browser-" + serial_name]["metrics"]
        require(browser["release"] == RELEASE and browser["viewport"] == [390, 844]
                and browser["observations_per_phase"] == 1
                and browser["initial_cell"] == entry["source_cell"], "browser scope")
        if "comparison_cell" in browser:
            require(browser["comparison_cell"] == entry["target_cell"], "browser target mismatch")
        browser_phases = PHASES if scenario == "earthquake" else PHASES[:3]
        browser_rows = by_key(browser["metrics"], "phase", browser_phases)
        for phase in PHASES:
            name = scenario + "/" + phase
            row = cases[name]
            n, warm = row["pairs"], row["warmup_pairs"]
            require(n == 10 and warm == 2, "incorrect pair count")
            require(row["orders"] == [["before", "after"], ["after", "before"]]*5,
                    "unbalanced pair order")
            samples = row["samples_ms"]
            require(set(samples) == {"before", "after"}
                    and all(len(v) == n and all(positive(t) for t in v) for v in samples.values()),
                    "invalid paired samples")
            before, after = samples["before"], samples["after"]
            require(set(row["medians_ms"]) == set(samples), "invalid median keys")
            for side, values in samples.items():
                close(row["medians_ms"][side], statistics.median(values), .0011, "paired median mismatch")
            # Original differences/ratios are computed before rounding individual samples.
            close(row["median_paired_delta_ms"], statistics.median(b-a for a,b in zip(before,after)),
                  .002, "paired delta mismatch")
            close(row["median_paired_reduction_pct"],
                  100*(1-statistics.median(b/a for a,b in zip(before,after))), .011,
                  "paired reduction mismatch")
            require(row["identical_public_json"] is True
                    and re.fullmatch(r"[0-9a-f]{64}", row["response_sha256"]), "response identity missing")
            sizes = row["decoded_response_byte_counts"]
            require(len(sizes) == 1 and type(sizes[0]) is int and sizes[0] > 0, "response size drift")
            raw = [r for r in entry["raw"] if r["phase"] == phase]
            by_key(raw, "iteration", (1, 2, 3))
            require(all(r["status"] == 200 and r["decoded_response_bytes"] == sizes[0]
                        and positive(r["elapsed_ms"]) for r in raw), "serial response mismatch")
            times = [r["elapsed_ms"] for r in raw]
            summary = summaries[phase]
            require(summary["samples"] == 3 and summary["statuses"] == [200]*3
                    and summary["decoded_response_bytes"] == sizes*3, "serial summary mismatch")
            for key, value in (("min_ms", min(times)), ("median_ms", statistics.median(times)),
                               ("max_ms", max(times))):
                close(summary[key], value, .011, "serial statistic mismatch")
            if phase in browser_rows:
                b = browser_rows[phase]
                counts = b["api_request_families"]
                require(all(type(v) is int and v >= 0 for v in counts.values())
                        and sum(counts.values()) == b["api_requests_started"]
                        and counts.get(FAMILIES[phase], 0) == b["target_requests_started"]
                        and b["target_requests_started"] == 1 and b["target_requests_failed"] == 0
                        and b["status"] == 200 and b["decoded_response_bytes"] == sizes[0]
                        and positive(b["click_to_observed_ready_ms"]), "browser measurement mismatch")
                if phase == "comparison":
                    require(counts.get("entity_detail", 0) == 0, "unexpected comparison entity lookup")
                    browsers.append({"scenario": scenario, "comparison_requests": b["api_requests_started"],
                                     "comparison_target_requests": 1, "entity_detail_requests": 0,
                                     "click_to_observed_ready_ms": b["click_to_observed_ready_ms"]})
            measured += 2*n
            warmups += 2*warm
            serial_count += len(raw)
            results.append({"case": name, "medians_ms": row["medians_ms"],
                            "median_paired_delta_ms": row["median_paired_delta_ms"],
                            "median_paired_reduction_pct": row["median_paired_reduction_pct"],
                            "response_sha256": row["response_sha256"], "decoded_response_bytes": sizes[0]})
    require(measured == paired["measured_requests"] == 160
            and warmups == paired["warmup_requests"] == 32 and serial_count == 24,
            "request accounting mismatch")
    return {"format": "satac-d22-audit-v1", "scope": SCOPE, "candidate_sha": sha, "baseline_sha": BASELINE,
            "ci_run_id": run, "release_id": RELEASE, "public_claim_versions": paired["public_claim_versions"],
            "measured_requests": measured, "warmup_requests": warmups, "serial_requests": serial_count,
            "cases_verified": len(results), "identical_public_json_reported": True,
            "paired_statistics_recomputed_from_rounded_samples": True,
            "results": results, "browser_comparisons": browsers,
            "production_traffic_measured": False, "concurrent_load_measured": False,
            "browser_latency_paired": False, "acceptance_decision": None}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    def read(name):
        return json.loads((args.directory / name).read_text(encoding="utf-8"))
    result = audit(read("d22-paired-api.json"), {name: read("d22-"+name+".json")
                   for name in ("api", "browser-earthquake", "browser-al-wajh")})
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2, ensure_ascii=False)+"\n", encoding="utf-8")
    print("D22_AUDIT "+json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
