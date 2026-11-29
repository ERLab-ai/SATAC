"""Stage original Arabic encyclopedia articles on Saudi state history."""
from pathlib import Path
from pipelines.article_catalog import load_registered
from pipelines.import_natural_history import stage_collection

SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/saudi_state_history.v1.json"

def load():
    return load_registered(SOURCE)


def stage(conn):
    return stage_collection(conn,load(),"saudi-state-history-v1","saudi-state-history-editorial-v1","saudi-state-history-editorial-evidence")
