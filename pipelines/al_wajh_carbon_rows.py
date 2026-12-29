"""D23-b: reconcile source-row candidates; no database writes or publication."""
import csv
import hashlib
import io
import json
from collections import defaultdict
from decimal import Decimal
from pathlib import Path
from statistics import median

ROOT = Path(__file__).resolve().parents[1] / "data/discovery"
DATA = ROOT / "al-wajh-carbon-rows.v1.tsv"
META = ROOT / "al-wajh-carbon-rows.v1.json"
BASIS = ROOT / "al-wajh-sampling-events.v1.json"
HEADER = ("event", "latitude", "longitude", "elevation_m", "depth_sed_m",
          "tc_pct", "toc_pct", "metadata_latitude", "metadata_longitude",
          "metadata_elevation_m")
D = Decimal


def report(data=None, meta=None, basis=None):
    if data is None:
        data = DATA.read_bytes()
    if meta is None:
        meta = json.loads(META.read_bytes())
    if basis is None:
        basis = json.loads(BASIS.read_bytes())
    if (meta["format"], meta["doi"], meta["article"], meta["scope"],
        meta["publication_decision"], meta["license"]) != (
            "satac-pangaea-940746-row-candidate-v1", "10.1594/PANGAEA.940746",
            "al_wajh_carbonate_lagoon", "source_row_candidates_not_canonical_observations",
            None, "CC BY 4.0"):
        raise ValueError("source or scope mismatch")
    if (basis["source"]["doi"], basis["article"]) != (meta["doi"], meta["article"]):
        raise ValueError("basis mismatch")
    reader = csv.DictReader(io.StringIO(data.decode("utf-8")), delimiter="\t")
    if tuple(reader.fieldnames or ()) != HEADER:
        raise ValueError("unexpected table header")
    rows = list(reader)
    expected = [f"Al_Wajh_{i}" for i in range(1, 158)]
    if [r["event"] for r in rows] != expected or (len(rows), 2*len(rows)) != (
            meta["rows"], meta["measurements"]):
        raise ValueError("row inventory mismatch")
    coordinates = defaultdict(list)
    toc, tc = [], []
    for r in rows:
        if set(r) != set(HEADER) or any(v is None for v in r.values()):
            raise ValueError("invalid row structure")
        numbers = {k: D(r[k]) for k in HEADER[1:]}
        if not all(v.is_finite() for v in numbers.values()):
            raise ValueError("nonfinite value")
        lat, lon = numbers["metadata_latitude"], numbers["metadata_longitude"]
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            raise ValueError("invalid coordinates")
        if (abs(lat-numbers["latitude"]) > D("0.00005")
            or abs(lon-numbers["longitude"]) > D("0.00005")
            or abs(numbers["metadata_elevation_m"]-numbers["elevation_m"]) > D("0.5")):
            raise ValueError("table/metadata precision mismatch")
        if not (numbers["depth_sed_m"] == 0 and numbers["metadata_elevation_m"] <= 0
                and 0 <= numbers["toc_pct"] <= numbers["tc_pct"] <= 100):
            raise ValueError("invalid measurement")
        coordinates[(lat, lon)].append(r["event"])
        toc.append(numbers["toc_pct"])
        tc.append(numbers["tc_pct"])
    events = basis["events"]
    if len(events) != 3:
        raise ValueError("existing event inventory mismatch")
    reused = {}
    for r, event in zip(rows[:3], events, strict=True):
        i = int(r["event"].rsplit("_", 1)[1])
        if (event["key"] != f"sampling-pangaea-940746-al-wajh-{i}"
                or event["event_label"] != r["event"]
                or [D(str(v)) for v in event["coordinates"]] !=
                    [D(r["metadata_longitude"]), D(r["metadata_latitude"])]
                or D(str(event["elevation_m"])) != D(r["metadata_elevation_m"])):
            raise ValueError("existing event identity mismatch")
        reused[r["event"]] = event["key"]
    lo, hi = (D(x) for x in meta["reported_abstract_toc_range_pct"])
    return {
        "format": meta["format"], "doi": meta["doi"], "article": meta["article"],
        "normalized_tsv_sha256": hashlib.sha256(data).hexdigest(),
        "rows": len(rows), "measurements": 2*len(rows),
        "toc_range_pct": [str(min(toc)), str(max(toc))],
        "toc_median_pct": str(median(toc)),
        "toc_mean_pct": str(sum(toc)/len(toc)),
        "tc_range_pct": [str(min(tc)), str(max(tc))],
        "reported_abstract_toc_range_pct": [str(lo), str(hi)],
        "outside_reported_range": [{"event": r["event"], "toc_pct": r["toc_pct"]}
                                   for r, v in zip(rows, toc) if not lo <= v <= hi],
        "coincident_coordinates": [v for v in coordinates.values() if len(v)>1],
        "existing_event_keys": reused,
        "unbound_event_labels": expected[3:],
        "reported_article_count": meta["reported_article_count"],
        "reported_dataset_count": meta["reported_dataset_count"],
        "counts_reconciled": False, "range_reconciled": False,
        "publication_decision": None,
    }


if __name__ == "__main__":
    print(json.dumps(report(), ensure_ascii=False, indent=2))
