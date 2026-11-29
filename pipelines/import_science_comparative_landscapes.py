"""Stage science and comparative landscapes articles for editorial review."""
from pathlib import Path
from pipelines.article_catalog import load_registered
from pipelines.import_natural_history import stage_collection
SOURCE=Path(__file__).resolve().parents[1]/"data/migration_samples/science_comparative_landscapes.v1.json"

def load():
    return load_registered(SOURCE)


def stage(conn):
    return stage_collection(conn,load(),"science-comparative-landscapes-v1","science-comparative-landscapes-editorial-v1","science-comparative-landscapes-editorial-evidence")
