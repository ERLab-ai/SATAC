"""Stage original Arabic articles on medieval and early modern Arabia."""
from pathlib import Path
from pipelines.article_catalog import load_registered
from pipelines.import_natural_history import stage_collection

SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/medieval_late_arabia.v1.json"

def load():
    return load_registered(SOURCE)


def stage(conn):
    return stage_collection(conn,load(),"medieval-late-arabia-v1","medieval-late-arabia-editorial-v1","medieval-late-arabia-editorial-evidence")
