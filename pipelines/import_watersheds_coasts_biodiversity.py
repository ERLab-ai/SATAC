"""Stage watershed, coast and biodiversity articles for editorial review."""
from pathlib import Path
from pipelines.article_catalog import load_registered
from pipelines.import_natural_history import stage_collection
SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/watersheds_coasts_biodiversity.v1.json"

def load():
    return load_registered(SOURCE)


def stage(conn):
    return stage_collection(conn,load(),"watersheds-coasts-biodiversity-v1","watersheds-coasts-biodiversity-editorial-v1","watersheds-coasts-biodiversity-editorial-evidence")
