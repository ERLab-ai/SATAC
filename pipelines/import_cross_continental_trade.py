"""Stage original Arabic cross-continental articles."""
from pathlib import Path
from pipelines.article_catalog import load_registered
from pipelines.import_natural_history import stage_collection
SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/cross_continental_trade.v1.json"

def load():
    return load_registered(SOURCE)


def stage(conn):
    return stage_collection(conn,load(),"cross-continental-trade-v1","cross-continental-trade-editorial-v1","cross-continental-trade-editorial-evidence")
