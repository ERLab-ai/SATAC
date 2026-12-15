"""Stage a bounded literary/epigraphic sample from the recorded v4 research.

No canonical merge, geometry, inferred dates, network access or publication.
"""
import argparse
import json
import os
from pathlib import Path

from pipelines.h3_domestic_discovery import MANIFEST as DOMESTIC_MANIFEST, replay
from pipelines.h3_growth import digest
from pipelines.scope_revisions import git_blob

MANIFEST = DOMESTIC_MANIFEST.with_name("h3-domestic-asha-abraha-jazm.v1.json")
BLOB = "1f8936a961892247e013ff5cec5345609a4e2310"
# A distinct identity namespace, not the editorial article-work namespace.
ENTITIES = (
    ("asha-maymun", "Person", "الأعشى ميمون بن قيس", "yamama-asha-work", "bio"),
    ("asha-waddi-hurayra", "Work", "معلقة الأعشى — ودّع هريرة", "yamama-asha-work", "poem"),
    ("abraha", "Person", "أبرهة", "najran-abraha-attestations", "beeston"),
    ("murayghan-ry506", "Artifact", "نقش مريغان 1 (Ry 506)", "najran-abraha-attestations", "robin"),
    ("jazm-script", "Concept", "خط الجزم", "north-arabia-jazm-writing", "spa"),
)
RELATIONS = (
    ("asha-maymun", "AUTHORED", "asha-waddi-hurayra", "yamama-asha-work", "poem",
     "نسبة القصيدة في مجموعة المعلقات العشر؛ لا تعيين لزمن نظمها أو مكانه."),
    ("abraha", "ATTESTED_BY", "murayghan-ry506", "najran-abraha-attestations", "beeston",
     "شاهد نقشـي بحسب دراسة بيستون؛ تأريخه المقترح نحو 552م لا يؤرخ حياة أبرهة أو جميع الوقائع الواردة فيه."),
)


def candidate_report():
    if git_blob(MANIFEST) != BLOB:
        raise ValueError("recorded literary research differs from pinned basis")
    reviewed = replay(path=MANIFEST)
    runs = {r["seed_id"]: r for r in json.loads(MANIFEST.read_bytes())["runs"]}
    if set(runs) != {r["seed_id"] for r in reviewed["results"]}:
        raise ValueError("reviewed seed mismatch")
    kinds = {key: kind for key, kind, *_ in ENTITIES}
    records = []
    def claim(key, predicate, obj, seed, source, note=None):
        run = runs[seed]
        evidence = run["sources"][source]
        sections = [s["title"] for s in run["sections"] if source in s["source_ids"]]
        if not sections:
            raise ValueError("source not used in recorded research")
        return {"subject": key, "predicate": predicate, "object": obj,
                "note": note, "seed_id": seed, "source": evidence,
                "context_article": run["article_id"], "basis_sections": sections}
    for key, kind, name, seed, source in ENTITIES:
        records.append(claim(key, "NAME", name, seed, source))
    for key, pred, obj, seed, source, note in RELATIONS:
        if pred == "AUTHORED" and (kinds[key], kinds[obj]) != ("Person", "Work"):
            raise ValueError("invalid authorship types")
        if pred == "ATTESTED_BY" and kinds[obj] != "Artifact":
            raise ValueError("invalid attestation type")
        records.append(claim(key, pred, obj, seed, source, note))
    return {"version": "satac-literary-epigraphic-candidate-v1", "manifest_blob": BLOB,
            "entities": [{"key": key, "kind": kind} for key, kind, *_ in ENTITIES],
            "claims": records, "identity_resolution": "not_assessed",
            "local_presence_asserted": False, "temporal_extent_asserted": False,
            "publication_decision": None}


def stage(conn):
    return stage_report(conn, candidate_report())


def evidence_locator(claim):
    """Prefer the claim-specific citation locator, without evaluating a missing default."""
    if "locator" in claim:
        return claim["locator"]
    return claim["source"]["locator"]


def stage_report(conn, report):
    """Shared deterministic staging for recorded literary/epigraphic batches."""
    from pipelines.import_genesis_places import uid
    ids = {e["key"]: uid("literary-entity:" + e["key"]) for e in report["entities"]}
    versions = []
    with conn.transaction():
        conn.execute("SELECT pg_advisory_xact_lock(716032)")
        conn.execute("SELECT pg_advisory_xact_lock(716034)")
        for entity in report["entities"]:
            eid, kind = ids[entity["key"]], entity["kind"]
            conn.execute("INSERT INTO knowledge.entity(id,kind) VALUES(%s,%s) ON CONFLICT DO NOTHING", (eid, kind))
            if conn.execute("SELECT kind FROM knowledge.entity WHERE id=%s", (eid,)).fetchone() != (kind,):
                raise ValueError("entity kind mismatch")
        for claim in report["claims"]:
            subject, pred = ids[claim["subject"]], claim["predicate"]
            obj = None if pred == "NAME" else ids[claim["object"]]
            literal = claim["object"] if pred == "NAME" else None
            lang = "ar" if pred == "NAME" else None
            cid = uid("literary-claim:" + claim["subject"] + ":" + pred + ":" +
                      (claim["object"] if obj is not None else "ar"))
            vid = uid("literary-version:" + str(cid) + ":" + digest(claim))
            expected = (cid, subject, pred, obj, literal, lang, claim["note"], False, False)
            conn.execute("INSERT INTO knowledge.claim(id) VALUES(%s) ON CONFLICT DO NOTHING", (cid,))
            conn.execute("""INSERT INTO knowledge.claim_version
                (id,claim_id,subject_id,predicate,object_id,object_text,language,scientific_note,verification_status)
                VALUES(%s,%s,%s,%s,%s,%s,%s,%s,'review_required') ON CONFLICT(id) DO NOTHING""",
                (vid, *expected[:7]))
            actual = conn.execute("""SELECT claim_id,subject_id,predicate,object_id,object_text,language,
                scientific_note,synthetic,restricted FROM knowledge.claim_version WHERE id=%s""", (vid,)).fetchone()
            if actual != expected:
                raise ValueError("staged claim mismatch")
            source = claim["source"]
            sid = uid("article-enrichment-source:" + digest(source))
            conn.execute("INSERT INTO knowledge.source_version(id,title) VALUES(%s,%s) ON CONFLICT DO NOTHING",
                         (sid, source["title"]))
            if conn.execute("SELECT title FROM knowledge.source_version WHERE id=%s", (sid,)).fetchone() != (source["title"],):
                raise ValueError("source identity mismatch")
            evidence = (vid, sid, evidence_locator(claim), "supports")
            eid = uid("literary-evidence:" + str(vid) + ":" + str(sid))
            conn.execute("""INSERT INTO knowledge.evidence(id,version_id,source_version_id,locator,stance)
                VALUES(%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING""", (eid, *evidence))
            if conn.execute("""SELECT version_id,source_version_id,locator,stance
                FROM knowledge.evidence WHERE id=%s""", (eid,)).fetchone() != evidence:
                raise ValueError("evidence identity mismatch")
            versions.append(str(vid))
    return {"entities": {k: str(v) for k, v in ids.items()},
            "staged_versions": versions, "publication_decision": None}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--stage", action="store_true", help="Explicit staging only; default is offline preview")
    args = p.parse_args()
    if args.stage:
        import psycopg
        with psycopg.connect(os.environ["SATAC_IMPORT_DSN"]) as conn:
            result = stage(conn)
    else:
        result = candidate_report()
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
