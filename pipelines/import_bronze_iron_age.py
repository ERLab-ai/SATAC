"""Stage Arabic Bronze and Iron Age articles."""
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
SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/bronze_iron_age.v1.json"

def load():
    prior=[r["article"]["id"] for d in (load_0(),load_1(),load_2(),load_3(),load_4(),load_5(),load_6(),load_7(),load_8(),load_9(),load_10(),load_11(),load_12(),load_13(),load_14()) for r in d["articles"]]
    return load_collection(SOURCE,14,prior)

def stage(conn):
    d=load()
    unchanged={**d,"articles":[r for r in d["articles"] if r["article"]["id"]!="umm_an_nar_culture"]}
    corrected={**d,"articles":[r for r in d["articles"] if r["article"]["id"]=="umm_an_nar_culture"]}
    return (stage_collection(conn,unchanged,"bronze-iron-age-v1","bronze-iron-age-editorial-v1","bronze-iron-age-editorial-evidence")
            +stage_collection(conn,corrected,"bronze-iron-age-v2","bronze-iron-age-editorial-v2","bronze-iron-age-editorial-evidence-v2"))
