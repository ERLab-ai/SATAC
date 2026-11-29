"""Stage agriculture and environmental-history articles for editorial review."""
from pathlib import Path
from pipelines.article_catalog import load_registered
from pipelines.import_natural_history import stage_collection
SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/agriculture_environmental_history.v1.json"

def load():
    return load_registered(SOURCE)


def stage(conn):
    return stage_collection(conn,load(),"agriculture-environmental-history-v1","agriculture-environmental-history-editorial-v1","agriculture-environmental-history-editorial-evidence")
