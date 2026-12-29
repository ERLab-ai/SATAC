"""D14-c3: distinct Murayghan witnesses, not a transcription."""
import argparse
import json
import os
from pipelines.literary_epigraphic_entities import candidate_report, stage_report


def report():
    source = next(c["source"] for c in candidate_report()["claims"]
                  if c["subject"] == "murayghan-ry506" and c["predicate"] == "NAME")
    if source["doi"] != "10.3406/crai.2012.93448":
        raise ValueError("source mismatch")
    def claim(subject, predicate, obj, locator, note):
        return {"subject": subject, "predicate": predicate, "object": obj,
                "source": source, "locator": locator, "note": note}
    return {
        "version": "satac-murayghan-witnesses-v1",
        "research_access": {"checked": "2026-12-05", "author_copy": "https://www.academia.edu/37661247",
                            "dasi_candidate": "https://dasi.cnr.it/csai-epi-2447", "dasi_status": "access_denied"},
        "entities": [{"key":"abraha","kind":"Person"},
                     {"key":"murayghan-2","kind":"Artifact"},
                     {"key":"murayghan-3","kind":"Artifact"}],
        "claims": [
            claim("murayghan-2", "NAME", "نقش مريغان 2 (Sayyid–Murayghan)",
                  "Robin & Tayran 2012, pp. 525–526, note 1",
                  "شاهد صغير مستقل بحسب اصطلاح الترقيم الذي شرحه الباحثان؛ لا يطابق مريغان 1 (Ry 506) ولا مريغان 3."),
            claim("murayghan-3", "NAME", "نقش مريغان 3",
                  "Robin & Tayran 2012, pp. 525–526, note 1; pp. 531–533",
                  "الشاهد الذي عرضته الدراسة سنة 2012 بعد اكتشافه عام 2009. كان يسمى مريغان 2 في عمل سابق لروبان، ثم صحح الباحثان الترقيم. لا يحمل النقش تاريخًا صريحًا بحسب مناقشة الدراسة."),
            claim("abraha", "ATTESTED_BY", "murayghan-3",
                  "Robin & Tayran 2012, p. 529; section La date de l’inscription Murayghan 3",
                  "تنسب الدراسة هذا الشاهد المستقل إلى أبرهة وتناقش تأريخه بالمقارنة مع مريغان 1. لا يُستنتج من هذه العلاقة تاريخ حياة أبرهة أو وقوع حملة الفيل."),
        ],
        "identity_resolution": "no_merge",
        "transcription_imported": False,
        "translation_imported": False,
        "local_presence_asserted": False,
        "temporal_extent_asserted": False,
        "publication_decision": None,
    }


def stage(conn):
    from pipelines.import_genesis_places import uid
    with conn.transaction():
        conn.execute("SELECT pg_advisory_xact_lock(716032)")
        conn.execute("SELECT pg_advisory_xact_lock(716034)")
        if conn.execute("SELECT kind FROM knowledge.entity WHERE id=%s",
                        (uid("literary-entity:abraha"),)).fetchone() != ("Person",):
            raise ValueError("stage D14-a first")
        return stage_report(conn, report())


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--stage",action="store_true")
    args=p.parse_args()
    if args.stage:
        import psycopg
        with psycopg.connect(os.environ["SATAC_IMPORT_DSN"]) as conn:
            result=stage(conn)
    else:
        result=report()
    print(json.dumps(result,ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
