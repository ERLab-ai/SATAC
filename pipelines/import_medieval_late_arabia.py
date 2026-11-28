"""Stage original Arabic articles on medieval and early modern Arabia."""
from pathlib import Path
from pipelines.import_natural_history import load as load_first, load_collection, stage_collection
from pipelines.import_landscape_prehistory import load as load_second
from pipelines.import_ancient_civilizations import load as load_third
from pipelines.import_late_antiquity_early_islam import load as load_fourth
from pipelines.import_islamic_knowledge import load as load_fifth

SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/medieval_late_arabia.v1.json"

def load():
    prior=[r["article"]["id"] for d in (load_first(),load_second(),load_third(),load_fourth(),load_fifth()) for r in d["articles"]]
    return load_collection(SOURCE,14,prior)

def stage(conn):
    return stage_collection(conn,load(),"medieval-late-arabia-v1","medieval-late-arabia-editorial-v1","medieval-late-arabia-editorial-evidence")
