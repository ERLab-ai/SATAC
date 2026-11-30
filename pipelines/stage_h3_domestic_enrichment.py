"""Stage a validated domestic editorial successor; no publication or activation."""
import argparse
import json
import os
from uuid import UUID

from pipelines.h3_domestic_discovery import MANIFESTS, history
from pipelines.stage_h3_bukhara_enrichment import _stage_preview


def stage(conn, seed_id, expected_version):
    result = history()
    matches = [r for r in result["results"] if r["seed_id"] == seed_id]
    if len(matches) != 1:
        raise ValueError("unknown domestic research candidate")
    run = next(r for path in MANIFESTS for r in json.loads(path.read_bytes())["runs"] if r["seed_id"] == seed_id)
    return _stage_preview(conn, expected_version, matches[0], run)


def main():
    import psycopg
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--seed", required=True, choices=("rabigh-coasts","tayma-palaeoclimate","ahsa-water","jeddah-architecture","rabadhah-archaeology"))
    p.add_argument("--expected-version", required=True, type=UUID)
    p.add_argument("--stage", required=True, action="store_true")
    a = p.parse_args()
    with psycopg.connect(os.environ["SATAC_IMPORT_DSN"]) as conn:
        vid = stage(conn, a.seed, a.expected_version)
    print(json.dumps({"staged_version":str(vid),"publication_decision":None}))


if __name__ == "__main__":
    main()
