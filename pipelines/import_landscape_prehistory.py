"""Stage the second original Arabic encyclopedia expansion."""
from pathlib import Path
from pipelines.import_natural_history import load as load_first, load_collection, stage_collection

SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/landscape_prehistory.v1.json"

def load():
    return load_collection(SOURCE,12,[r["article"]["id"] for r in load_first()["articles"]])

def stage(conn):
    return stage_collection(conn,load(),"landscape-prehistory-v1","landscape-prehistory-editorial-v1","landscape-prehistory-editorial-evidence")
