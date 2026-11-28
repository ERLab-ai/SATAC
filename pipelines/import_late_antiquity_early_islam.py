"""Stage original Arabic articles on late antiquity and early Islam."""
from pathlib import Path
from pipelines.import_natural_history import load as load_first, load_collection, stage_collection
from pipelines.import_landscape_prehistory import load as load_second
from pipelines.import_ancient_civilizations import load as load_third

SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/late_antiquity_early_islam.v1.json"

def load():
    prior=[r["article"]["id"] for d in (load_first(),load_second(),load_third()) for r in d["articles"]]
    return load_collection(SOURCE,15,prior)

def stage(conn):
    return stage_collection(conn,load(),"late-antiquity-early-islam-v1","late-antiquity-early-islam-editorial-v1","late-antiquity-early-islam-editorial-evidence")
