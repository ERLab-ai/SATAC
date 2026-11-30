"""Immutable append-only scope revisions; no geographic inference or publication."""
import hashlib
import json
from pathlib import Path

CATALOG = Path(__file__).resolve().parents[1] / "data/discovery/satac-scope-catalog.v1.json"


def git_blob(path):
    raw = Path(path).read_bytes()
    return hashlib.sha1(b"blob " + str(len(raw)).encode() + b"\0" + raw).hexdigest()


def revisions(catalog_path=CATALOG):
    catalog_path = Path(catalog_path)
    c = json.loads(catalog_path.read_bytes())
    if c["version"] != "satac-scope-catalog-v1" or not c["revisions"]:
        raise ValueError("invalid scope revision catalog")
    records, blobs = {}, set()
    previous = None
    old = None
    for number, row in enumerate(c["revisions"],1):
        version, name, blob = row["version"], row["file"], row["git_blob"]
        if (version != "satac-discovery-scope-v"+str(number)
            or version in records or blob in blobs or Path(name).name != name
            or row["parent"] != previous):
            raise ValueError("invalid scope revision lineage")
        path = catalog_path.parent / name
        if git_blob(path) != blob:
            raise ValueError("scope snapshot differs from registered blob")
        policy = json.loads(path.read_bytes())
        if policy["version"] != version:
            raise ValueError("scope revision version mismatch")
        if old is not None:
            # This revision contract allows only append-only domestic topics.
            # Explicit correction/removal requires a future reconciliation contract.
            if ({k:v for k,v in policy.items() if k not in ("version","domestic")}
                != {k:v for k,v in old.items() if k not in ("version","domestic")}
                or policy["domestic"][:len(old["domestic"])] != old["domestic"]
                or len(policy["domestic"]) <= len(old["domestic"])):
                raise ValueError("scope revision rewrites prior reviewed topics")
        records[version] = {**row,"path":path,"policy":policy}
        blobs.add(blob)
        previous, old = version, policy
    if c["active"] != previous:
        raise ValueError("active scope must be latest registered revision")
    return records


def active_policy_path(catalog_path=CATALOG):
    return list(revisions(catalog_path).values())[-1]["path"]


def policy_for_blob(blob, catalog_path=CATALOG):
    for r in revisions(catalog_path).values():
        if r["git_blob"] == blob:
            return r["path"]
    raise ValueError("unregistered research scope snapshot")
