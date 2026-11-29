"""Stage Arabic articles on biodiversity and protected landscapes."""
from pathlib import Path
from pipelines.article_catalog import load_registered
from pipelines.import_natural_history import stage_collection

SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/biodiversity_living_atlas.v1.json"

def load():
    return load_registered(SOURCE)


def stage(conn):
    return stage_collection(conn,load(),"biodiversity-living-atlas-v1","biodiversity-living-atlas-editorial-v1","biodiversity-living-atlas-editorial-evidence")
