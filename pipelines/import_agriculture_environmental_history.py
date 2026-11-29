"""Stage agriculture and environmental-history articles for editorial review."""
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
from pipelines.import_biodiversity_living_atlas import load as load_9
from pipelines.import_cultural_heritage import load as load_10
from pipelines.import_geology_resources import load as load_11
from pipelines.import_cross_continental_trade import load as load_12
from pipelines.import_heritage_connections import load as load_13
from pipelines.import_deep_history import load as load_14
from pipelines.import_bronze_iron_age import load as load_15
from pipelines.import_ancient_polities import load as load_16
from pipelines.import_physical_environments import load as load_17
from pipelines.import_watersheds_coasts_biodiversity import load as load_18
SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/agriculture_environmental_history.v1.json"

def load():
    prior=[r["article"]["id"] for d in (load_0(),load_1(),load_2(),load_3(),load_4(),load_5(),load_6(),load_7(),load_8(),load_9(),load_10(),load_11(),load_12(),load_13(),load_14(),load_15(),load_16(),load_17(),load_18()) for r in d["articles"]]
    return load_collection(SOURCE,24,prior)

def stage(conn):
    return stage_collection(conn,load(),"agriculture-environmental-history-v1","agriculture-environmental-history-editorial-v1","agriculture-environmental-history-editorial-evidence")
