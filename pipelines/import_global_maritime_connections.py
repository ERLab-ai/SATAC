"""Stage global maritime connections articles for editorial review."""
from pathlib import Path
from pipelines.article_catalog import load_registered
from pipelines.import_natural_history import stage_collection
SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/global_maritime_connections.v1.json"

def load():
    return load_registered(SOURCE)


def stage(conn):
    return stage_collection(conn,load(),"global-maritime-connections-v1","global-maritime-connections-editorial-v1","global-maritime-connections-editorial-evidence")
