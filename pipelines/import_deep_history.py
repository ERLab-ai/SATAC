"""Stage Arabic deep history, fossils and ancient writing articles."""
from pathlib import Path
from pipelines.article_catalog import load_registered
from pipelines.import_natural_history import stage_collection
SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/deep_history.v1.json"

def load():
    return load_registered(SOURCE)


def stage(conn):
    return stage_collection(conn,load(),"deep-history-v1","deep-history-editorial-v1","deep-history-editorial-evidence")
