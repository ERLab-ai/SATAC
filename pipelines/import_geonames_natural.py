"""Stage attributed natural reference points using the existing Place/NAME contract.
No temporal extent, inferred feature geometry, release mutation or automatic publication.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path

SAMPLE = Path(__file__).resolve().parents[1] / "data/migration_samples/geonames_natural.v1.json"
CODES = {"H.WAD":"وادٍ", "T.DUNE":"كثبان رملية", "T.ISL":"جزيرة",
         "T.ISLS":"جزر", "T.HLL":"تلال"}
PRECISION = "نقطة مرجعية تقريبية من GeoNames؛ لا تمثل امتداد المعلم"


def load(path=SAMPLE):
    raw = Path(path).read_bytes()
    data = json.loads(raw)
    if (data["version"] != "satac-geonames-natural-v1" or data["crs"] != "EPSG:4326"
        or data["role"] != "approximate_reference_point_not_extent"
        or data["license"] != "https://creativecommons.org/licenses/by/4.0/"
        or not data["attribution"].strip()):
        raise ValueError("invalid dataset contract")
    seen = set()
    for r in data["records"]:
        if (type(r["id"]) is not int or r["id"] <= 0 or r["id"] in seen
            or r["country"] != "SA" or r["feature_code"] not in CODES
            or r["source_url"] != "https://www.geonames.org/" + str(r["id"])
            or not r["name_ar"].strip() or not r["name_source"].strip()
            or r["arabic_name_status"] not in {"source","transliterated"}
            or type(r["lon"]) not in (float,int) or type(r["lat"]) not in (float,int)
            or not 34 <= r["lon"] <= 56 or not 15 <= r["lat"] <= 33):
            raise ValueError("invalid or duplicate reference")
        seen.add(r["id"])
    if not seen:
        raise ValueError("empty dataset")
    return data, hashlib.sha256(raw).hexdigest()


def preview():
    from pipelines.h3_foundation import point_cell
    from pipelines.h3_growth import build
    data, checksum = load()
    index = build()
    cells = {}
    for r in data["records"]:
        cell = point_cell([r["lon"],r["lat"]],4)
        cells.setdefault(cell, []).append(r["id"])
    return {"records":len(data["records"]), "sha256":checksum, "h3_resolution":4,
            "distinct_cells":len(cells), "cells":cells,
            "cells_without_article_anchors":sorted(set(cells)-set(index["by_cell"])),
            "local_presence_asserted":False, "publication_decision":None}


def stage(conn):
    from pipelines.import_genesis_places import uid
    data, checksum = load()
    versions = []
    with conn.transaction():
        conn.execute("SELECT pg_advisory_xact_lock(716033)")
        for r in data["records"]:
            ident = str(r["id"])
            eid = uid("geonames-place:"+ident)
            src = uid("geonames-natural-source:"+checksum+":"+ident)
            title = "GeoNames — " + r["name_source"] + " (CC BY 4.0; adapted by SATAC)"
            conn.execute("INSERT INTO knowledge.source_version(id,title,content_sha256) VALUES(%s,%s,%s) ON CONFLICT DO NOTHING",
                         (src,title,checksum))
            if conn.execute("SELECT title,content_sha256 FROM knowledge.source_version WHERE id=%s",(src,)).fetchone() != (title,checksum):
                raise ValueError("source changed")
            conn.execute("INSERT INTO knowledge.entity(id,kind) VALUES(%s,'Place') ON CONFLICT DO NOTHING",(eid,))
            conn.execute("INSERT INTO knowledge.legacy_crosswalk(namespace,legacy_id,entity_id) VALUES('geonames',%s,%s) ON CONFLICT DO NOTHING",(ident,eid))
            if conn.execute("SELECT entity_id FROM knowledge.legacy_crosswalk WHERE namespace='geonames' AND legacy_id=%s",(ident,)).fetchone() != (eid,):
                raise ValueError("existing GeoNames identity differs")
            for lang,name in (("ar",r["name_ar"]),("en",r["name_source"])):
                cid = uid("geonames-name:"+ident+":"+lang)
                vid = uid("geonames-name-version:"+ident+":"+lang+":"+checksum)
                note = CODES[r["feature_code"]] + "؛ " + PRECISION
                if lang == "ar" and r["arabic_name_status"] == "transliterated":
                    note += "؛ الاسم العربي نقل تحريري يحتاج تحققًا"
                conn.execute("INSERT INTO knowledge.claim(id) VALUES(%s) ON CONFLICT DO NOTHING",(cid,))
                conn.execute("""INSERT INTO knowledge.claim_version(id,claim_id,subject_id,predicate,object_text,language,verification_status,scientific_note)
                    VALUES(%s,%s,%s,'NAME',%s,%s,'review_required',%s) ON CONFLICT(id) DO NOTHING""",
                    (vid,cid,eid,name,lang,note))
                if conn.execute("SELECT claim_id,subject_id,object_text,language,scientific_note FROM knowledge.claim_version WHERE id=%s",(vid,)).fetchone() != (cid,eid,name,lang,note):
                    raise ValueError("existing name differs")
                locator = r["source_url"] + " | GeoNames CC BY 4.0 | "+data["retrieved_date"]
                conn.execute("""INSERT INTO knowledge.evidence(id,version_id,source_version_id,locator,stance)
                    VALUES(%s,%s,%s,%s,'context') ON CONFLICT DO NOTHING""",
                    (uid("geonames-evidence:"+str(vid)),vid,src,locator))
                if lang == "ar":
                    conn.execute("""INSERT INTO knowledge.geometry_attestation(id,version_id,role,geom,precision_label,derivation)
                        VALUES(%s,%s,'location',ST_SetSRID(ST_MakePoint(%s,%s),4326),%s,%s) ON CONFLICT DO NOTHING""",
                        (uid("geonames-geometry:"+str(vid)),vid,r["lon"],r["lat"],PRECISION,r["source_url"]))
                versions.append(vid)
    return sorted(versions)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--stage",action="store_true")
    a=p.parse_args()
    if not a.stage:
        result=preview()
    else:
        import psycopg
        with psycopg.connect(os.environ["SATAC_IMPORT_DSN"]) as conn:
            result={"staged_versions":[str(x) for x in stage(conn)],"publication_decision":None}
    print(json.dumps(result,ensure_ascii=False,sort_keys=True))


if __name__ == "__main__":
    main()
