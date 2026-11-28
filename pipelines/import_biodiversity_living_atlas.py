"""Stage Arabic articles on biodiversity and protected landscapes."""
from pathlib import Path
from pipelines.import_natural_history import load_collection, stage_collection
from pipelines.import_natural_history import load as load_0
from pipelines.import_landscape_prehistory import load as load_1
from pipelines.import_ancient_civilizations import load as load_2
from pipelines.import_late_antiquity_early_islam import load as load_3
from pipelines.import_islamic_knowledge import load as load_4
from pipelines.import_medieval_late_arabia import load as load_5
from pipelines.import_saudi_state_history import load as load_6
from pipelines.import_contemporary_saudi import load as load_7
from pipelines.import_regional_atlas import load as load_8

SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/biodiversity_living_atlas.v1.json"

def load():
    prior=[r["article"]["id"] for d in (load_0(),load_1(),load_2(),load_3(),load_4(),load_5(),load_6(),load_7(),load_8()) for r in d["articles"]]
    return load_collection(SOURCE,19,prior)

def stage(conn):
    return stage_collection(conn,load(),"biodiversity-living-atlas-v1","biodiversity-living-atlas-editorial-v1","biodiversity-living-atlas-editorial-evidence")
