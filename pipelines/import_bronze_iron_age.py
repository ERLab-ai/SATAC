"""Stage Arabic Bronze and Iron Age articles."""
from pathlib import Path
from pipelines.article_catalog import load_registered
from pipelines.import_natural_history import stage_collection
SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/bronze_iron_age.v1.json"

def load():
    return load_registered(SOURCE)


def stage(conn):
    d=load()
    unchanged={**d,"articles":[r for r in d["articles"] if r["article"]["id"]!="umm_an_nar_culture"]}
    corrected={**d,"articles":[r for r in d["articles"] if r["article"]["id"]=="umm_an_nar_culture"]}
    return (stage_collection(conn,unchanged,"bronze-iron-age-v1","bronze-iron-age-editorial-v1","bronze-iron-age-editorial-evidence")
            +stage_collection(conn,corrected,"bronze-iron-age-v2","bronze-iron-age-editorial-v2","bronze-iron-age-editorial-evidence-v2"))
