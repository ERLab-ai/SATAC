"""Stage original Arabic archaeology, transport and civilization articles."""
from pathlib import Path
from pipelines.article_catalog import load_registered
from pipelines.import_natural_history import stage_collection
SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/heritage_connections.v1.json"

def load():
    return load_registered(SOURCE)


def stage(conn):
    return stage_collection(conn,load(),"heritage-connections-v1","heritage-connections-editorial-v1","heritage-connections-editorial-evidence")
