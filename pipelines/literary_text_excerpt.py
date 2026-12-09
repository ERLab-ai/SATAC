"""D14-c1: stage a short classical verse from a checked reading, never publish.

The underlying ancient verse is distinct from modern editorial notes, layout and edition.
No full edition, inscription transcription, inferred time or geography is imported.
"""
import argparse
import json
import os

from pipelines.h3_growth import digest
from pipelines.literary_epigraphic_entities import candidate_report
from pipelines.import_genesis_places import uid

EXCERPT = "ودِّع هريرة إنَّ الرَّكب مرتحل\nوهل تطيق وداعًا أيُّها الرَّجل"
LOCATOR = "الفصل الحادي عشر؛ المعلقة الثامنة؛ البيت الأول قبل حاشية ٣٦٦"
NOTE = "مطلع المعلقة بحسب قراءة النص المنشور في مجموعة المعلقات العشر؛ بيت واحد لا طبعة كاملة. لم تُقابل الروايات المختلفة."


def report():
    source = next(c["source"] for c in candidate_report()["claims"]
                  if c["subject"] == "asha-waddi-hurayra" and c["predicate"] == "NAME")
    return {"subject": "asha-waddi-hurayra", "predicate": "TEXT_EXCERPT",
            "text": EXCERPT, "language": "ar", "source": source, "locator": LOCATOR,
            "note": NOTE, "scope": "opening_verse_only", "publication_decision": None}


def stage(conn):
    row = report()
    entity = uid("literary-entity:" + row["subject"])
    source = uid("article-enrichment-source:" + digest(row["source"]))
    claim = uid("literary-excerpt:" + row["subject"] + ":" + str(source) + ":opening")
    version = uid("literary-excerpt-version:" + str(claim) + ":" + digest(row))
    evidence = uid("literary-excerpt-evidence:" + str(version) + ":" + str(source))
    with conn.transaction():
        conn.execute("SELECT pg_advisory_xact_lock(716032)")
        conn.execute("SELECT pg_advisory_xact_lock(716034)")
        if conn.execute("SELECT kind FROM knowledge.entity WHERE id=%s", (entity,)).fetchone() != ("Work",):
            raise ValueError("stage D14-a entity first")
        conn.execute("INSERT INTO knowledge.source_version(id,title) VALUES(%s,%s) ON CONFLICT DO NOTHING",
                     (source,row["source"]["title"]))
        if conn.execute("SELECT title FROM knowledge.source_version WHERE id=%s",(source,)).fetchone() != (row["source"]["title"],):
            raise ValueError("source identity mismatch")
        conn.execute("INSERT INTO knowledge.claim(id) VALUES(%s) ON CONFLICT DO NOTHING",(claim,))
        expected=(claim,entity,"TEXT_EXCERPT",row["text"],row["language"],row["note"])
        conn.execute("""INSERT INTO knowledge.claim_version
            (id,claim_id,subject_id,predicate,object_text,language,scientific_note,verification_status)
            VALUES(%s,%s,%s,%s,%s,%s,%s,'review_required') ON CONFLICT(id) DO NOTHING""",(version,*expected))
        if conn.execute("""SELECT claim_id,subject_id,predicate,object_text,language,scientific_note
            FROM knowledge.claim_version WHERE id=%s""",(version,)).fetchone()!=expected:
            raise ValueError("excerpt version mismatch")
        conn.execute("""INSERT INTO knowledge.evidence(id,version_id,source_version_id,locator,stance)
            VALUES(%s,%s,%s,%s,'supports') ON CONFLICT DO NOTHING""",(evidence,version,source,row["locator"]))
        if conn.execute("""SELECT version_id,source_version_id,locator,stance FROM knowledge.evidence WHERE id=%s""",
                        (evidence,)).fetchone()!=(version,source,row["locator"],"supports"):
            raise ValueError("excerpt evidence mismatch")
    return version


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--stage",action="store_true")
    args=p.parse_args()
    if args.stage:
        import psycopg
        with psycopg.connect(os.environ["SATAC_IMPORT_DSN"]) as conn:
            result={"staged_version":str(stage(conn)),"publication_decision":None}
    else:
        result=report()
    print(json.dumps(result,ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
