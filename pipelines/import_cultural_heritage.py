"""Stage Arabic articles about living heritage, crafts and local architecture."""
from pathlib import Path
from pipelines.article_catalog import load_registered
from pipelines.import_natural_history import stage_collection

SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/cultural_heritage.v1.json"

def load():
    return load_registered(SOURCE)


def stage(conn):
    return stage_collection(conn,load(),"cultural-heritage-v1","cultural-heritage-editorial-v1","cultural-heritage-editorial-evidence")
