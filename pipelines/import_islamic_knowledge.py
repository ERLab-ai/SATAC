"""Stage original Arabic articles on Islamic civilization and knowledge transfer."""
from pathlib import Path
from pipelines.article_catalog import load_registered
from pipelines.import_natural_history import stage_collection

SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/islamic_knowledge.v1.json"

def load():
    return load_registered(SOURCE)


def stage(conn):
    return stage_collection(conn,load(),"islamic-knowledge-v1","islamic-knowledge-editorial-v1","islamic-knowledge-editorial-evidence")
