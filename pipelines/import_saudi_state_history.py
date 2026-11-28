"""Stage original Arabic encyclopedia articles on Saudi state history."""
from pathlib import Path
from pipelines.import_natural_history import load as load_first, load_collection, stage_collection
from pipelines.import_landscape_prehistory import load as load_second
from pipelines.import_ancient_civilizations import load as load_third
from pipelines.import_late_antiquity_early_islam import load as load_fourth
from pipelines.import_islamic_knowledge import load as load_fifth
from pipelines.import_medieval_late_arabia import load as load_sixth

SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/saudi_state_history.v1.json"

def load():
    prior=[r["article"]["id"] for d in (load_first(),load_second(),load_third(),load_fourth(),load_fifth(),load_sixth()) for r in d["articles"]]
    return load_collection(SOURCE,18,prior)

def stage(conn):
    return stage_collection(conn,load(),"saudi-state-history-v1","saudi-state-history-editorial-v1","saudi-state-history-editorial-evidence")
