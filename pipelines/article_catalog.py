"""Ordered encyclopedia catalog. Validate each predecessor once per load.

The archive stays byte-identical; no global cache, network access, database
dependency, or editorial promotion. Each caller gets a fresh decoded object.
"""
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "data/migration_samples"
LEGACY_NAME = "encyclopedia.v0.13.json"
LEGACY_BLOB = "0f7f8a35bc75a2603f22217117a63c78cb776801"
COLLECTIONS = (
    ("natural_history.v1.json", 10),
    ("landscape_prehistory.v1.json", 12),
    ("ancient_civilizations.v1.json", 13),
    ("late_antiquity_early_islam.v1.json", 15),
    ("islamic_knowledge.v1.json", 16),
    ("medieval_late_arabia.v1.json", 14),
    ("saudi_state_history.v1.json", 18),
    ("contemporary_saudi.v1.json", 26),
    ("regional_atlas.v1.json", 27),
    ("biodiversity_living_atlas.v1.json", 19),
    ("cultural_heritage.v1.json", 20),
    ("geology_resources.v1.json", 16),
    ("cross_continental_trade.v1.json", 15),
    ("heritage_connections.v1.json", 30),
    ("deep_history.v1.json", 15),
    ("bronze_iron_age.v1.json", 14),
    ("ancient_polities.v1.json", 21),
    ("physical_environments.v1.json", 11),
    ("watersheds_coasts_biodiversity.v1.json", 14),
    ("agriculture_environmental_history.v1.json", 24),
    ("civilizational_institutions.v1.json", 25),
    ("global_maritime_connections.v1.json", 25),
    ("science_comparative_landscapes.v1.json", 25),
    ("foundation_knowledge.v1.json", 25),
)

def _read(path):
    return json.loads(path.read_bytes())

def read_legacy(root=ROOT):
    raw = (root / LEGACY_NAME).read_bytes()
    blob = hashlib.sha1(b"blob " + str(len(raw)).encode() + b"\0" + raw).hexdigest()
    if blob != LEGACY_BLOB:
        raise ValueError("legacy Git blob differs")
    d = json.loads(raw)
    ids = {a["id"] for a in d["articles"]}
    if len(ids) != len(d["articles"]) or len(ids) != 50 or len(d["sources"]) != 24:
        raise ValueError("legacy inventory mismatch")
    if any(not set(a["related"]) <= ids or not set(a["sources"]) <= d["sources"].keys()
           for a in d["articles"]):
        raise ValueError("broken legacy references")
    return d

def iter_catalog(root=ROOT, through=None):
    """Yield (filename, data, articles) in registry order, validating prefixes."""
    root = Path(root)
    if through is not None and through not in {name for name, _ in COLLECTIONS} | {LEGACY_NAME}:
        raise ValueError("unregistered article collection: " + through)
    legacy = read_legacy(root)
    seen = {a["id"] for a in legacy["articles"]}
    yield LEGACY_NAME, legacy, legacy["articles"]
    if through == LEGACY_NAME:
        return
    for name, expected in COLLECTIONS:
        d = _read(root / name)
        articles = [row["article"] for row in d["articles"]]
        ids = {a["id"] for a in articles}
        if len(ids) != expected or len(articles) != expected or ids & seen:
            raise ValueError("invalid expansion inventory: " + name)
        allowed = seen | ids
        for a in articles:
            if not set(a["related"]) <= allowed or not set(a["sources"]) <= d["sources"].keys():
                raise ValueError("broken article links: " + name + "/" + a["id"])
        seen.update(ids)
        yield name, d, articles
        if name == through:
            return

def load_registered(path):
    path = Path(path)
    for name, data, _ in iter_catalog(path.parent, through=path.name):
        if name == path.name:
            return data
    raise ValueError("unregistered article collection")
