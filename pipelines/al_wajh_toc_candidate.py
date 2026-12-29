"""D23-a: offline source-summary candidate, not a canonical observation or stage operation."""
import json
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "data/discovery"
DATA = ROOT / "al-wajh-toc-candidate.v1.json"
BASIS = ROOT / "al-wajh-sampling-events.v1.json"


def report(raw=None, basis=None):
    if raw is None:
        raw = json.loads(DATA.read_bytes())
    if basis is None:
        basis = json.loads(BASIS.read_bytes())
    if (raw["format"], raw["article"], raw["scope"], raw["campaign_basis"]) != (
        "satac-al-wajh-toc-candidate-v1", "al_wajh_carbonate_lagoon",
        "reported_dataset_summary_not_station_observation", BASIS.name
    ):
        raise ValueError("candidate scope mismatch")
    if any(raw[k] is not False for k in (
        "row_level_verified", "counts_reconciled", "geometry_asserted",
        "temporal_extent_asserted"
    )) or raw["station_observations"] != [] or raw["publication_decision"] is not None:
        raise ValueError("unsupported promotion")
    d, study = raw["dataset"], raw["related_study"]
    if (d["doi"], study["doi"], basis["source"]["doi"], basis["article"]) != (
        "10.1594/PANGAEA.940746", "10.1111/sed.12955",
        "10.1594/PANGAEA.940746", raw["article"]
    ) or not all(s["locator"] and s["access"] for s in (d, study)):
        raise ValueError("source provenance mismatch")
    n, m, points = d["reported_toc_count"], study["reported_toc_count"], d["reported_data_points"]
    if any(type(v) is not int or v <= 0 for v in (n, m, points)):
        raise ValueError("invalid reported count")
    lo, hi = (Decimal(v) for v in d["reported_range_pct"])
    if not (lo.is_finite() and hi.is_finite() and 0 <= lo <= hi <= 100):
        raise ValueError("invalid reported percentage range")
    events = basis["events"]
    expected = [f"sampling-pangaea-940746-al-wajh-{i}" for i in (1, 2, 3)]
    if [e["key"] for e in events] != expected:
        raise ValueError("existing event identity mismatch")
    return {
        "format": raw["format"], "article": raw["article"], "scope": raw["scope"],
        "dataset": d, "related_study": study,
        "reported_count_difference": n - m,
        "count_status": "unreconciled_distinct_reported_counts",
        "reported_range_width_percentage_points": str(hi - lo),
        "existing_campaign_event_keys_context_only": expected,
        "station_observations": [], "row_level_verified": False,
        "counts_reconciled": False, "geometry_asserted": False,
        "temporal_extent_asserted": False, "publication_decision": None,
    }


if __name__ == "__main__":
    print(json.dumps(report(), ensure_ascii=False, indent=2))
