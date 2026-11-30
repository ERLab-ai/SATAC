"""Stage the validated Hatra editorial successor; no publication."""
import argparse
import json
import os

from pipelines.h3_regional_discovery import MANIFEST, replay
from pipelines.stage_h3_bukhara_enrichment import _stage_preview


def stage(conn, expected_version):
    result = replay()
    record = json.loads(MANIFEST.read_bytes())
    key = "hatra_kingdom"
    run = next(r for r in record["runs"] if r.get("patch", {}).get("article_id") == key)
    preview = {"target_article": key, **result["article_previews"][key]}
    return _stage_preview(conn, expected_version, preview, run)


def main():
    from uuid import UUID
    import psycopg
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--expected-version", required=True, type=UUID)
    p.add_argument("--stage", required=True, action="store_true")
    a = p.parse_args()
    with psycopg.connect(os.environ["SATAC_IMPORT_DSN"]) as conn:
        vid = stage(conn, a.expected_version)
    print(json.dumps({"staged_version":str(vid),"publication_decision":None}))


if __name__ == "__main__":
    main()
