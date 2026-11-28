"""Stage original Arabic articles on ancient Arabian civilizations and exchange."""
from pathlib import Path
from pipelines.import_natural_history import load as load_first, load_collection, stage_collection
from pipelines.import_landscape_prehistory import load as load_second

SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/ancient_civilizations.v1.json"

def load():
    prior=[r["article"]["id"] for d in (load_first(),load_second()) for r in d["articles"]]
    return load_collection(SOURCE,13,prior)

def stage(conn):
    return stage_collection(conn,load(),"ancient-civilizations-v1","ancient-civilizations-editorial-v1","ancient-civilizations-editorial-evidence")
