"""Stage Arabic geological and resource articles."""
from pathlib import Path
from pipelines.article_catalog import load_registered
from pipelines.import_natural_history import stage_collection
SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/geology_resources.v1.json"

def load():
    return load_registered(SOURCE)


def stage(conn):
    return stage_collection(conn,load(),"geology-resources-v1","geology-resources-editorial-v1","geology-resources-editorial-evidence")
