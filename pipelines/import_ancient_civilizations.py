"""Stage original Arabic articles on ancient Arabian civilizations and exchange."""
from pathlib import Path
from pipelines.article_catalog import load_registered
from pipelines.import_natural_history import stage_collection

SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/ancient_civilizations.v1.json"

def load():
    return load_registered(SOURCE)


def stage(conn):
    return stage_collection(conn,load(),"ancient-civilizations-v1","ancient-civilizations-editorial-v1","ancient-civilizations-editorial-evidence")
