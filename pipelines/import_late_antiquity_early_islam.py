"""Stage original Arabic articles on late antiquity and early Islam."""
from pathlib import Path
from pipelines.article_catalog import load_registered
from pipelines.import_natural_history import stage_collection

SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/late_antiquity_early_islam.v1.json"

def load():
    return load_registered(SOURCE)


def stage(conn):
    return stage_collection(conn,load(),"late-antiquity-early-islam-v1","late-antiquity-early-islam-editorial-v1","late-antiquity-early-islam-editorial-evidence")
