"""Stage original Arabic articles on contemporary Saudi Arabia."""
from pathlib import Path
from pipelines.article_catalog import load_registered
from pipelines.import_natural_history import stage_collection

SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/contemporary_saudi.v1.json"

def load():
    return load_registered(SOURCE)


def stage(conn):
    return stage_collection(conn,load(),"contemporary-saudi-v1","contemporary-saudi-editorial-v1","contemporary-saudi-editorial-evidence")
