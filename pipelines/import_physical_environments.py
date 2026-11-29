"""Stage Arabic physical-environment articles for editorial review."""
from pathlib import Path
from pipelines.article_catalog import load_registered
from pipelines.import_natural_history import stage_collection
SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/physical_environments.v1.json"

def load():
    return load_registered(SOURCE)


def stage(conn):
    return stage_collection(conn,load(),"physical-environments-v1","physical-environments-editorial-v1","physical-environments-editorial-evidence")
