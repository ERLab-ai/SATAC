"""Stage civilizational institutions articles for editorial review."""
from pathlib import Path
from pipelines.article_catalog import load_registered
from pipelines.import_natural_history import stage_collection
SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/civilizational_institutions.v1.json"

def load():
    return load_registered(SOURCE)


def stage(conn):
    return stage_collection(conn,load(),"civilizational-institutions-v1","civilizational-institutions-editorial-v1","civilizational-institutions-editorial-evidence")
