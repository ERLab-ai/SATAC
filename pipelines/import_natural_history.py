"""Stage original Arabic natural-history articles, separately from immutable v0.13."""
import hashlib
import json
from pathlib import Path
from pipelines.article_catalog import load_registered
from pipelines.import_genesis_places import uid

SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/natural_history.v1.json"

def load_collection(path, expected, prior_ids=()):
    d=json.loads(path.read_text(encoding="utf-8"))
    _,legacy=load_legacy()
    legacy_ids={a["id"] for a in legacy["articles"]}|set(prior_ids)
    ids={r["article"]["id"] for r in d["articles"]}
    if len(ids)!=expected or len(d["articles"])!=expected or ids & legacy_ids:
        raise ValueError("invalid expansion inventory")
    for row in d["articles"]:
        a=row["article"]
        if not set(a["related"])<=ids|legacy_ids or not set(a["sources"])<=d["sources"].keys():
            raise ValueError("broken article links")
    return d

def load():
    return load_registered(SOURCE)



def stage(conn):
    return stage_collection(conn,load(),"natural-history-v1","natural-history-editorial-v1","natural-history-editorial-evidence")
