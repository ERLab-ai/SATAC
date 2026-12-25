"""Source-specific complete reading; stage only, no publication."""
import argparse
import json
import os
from pathlib import Path

from pipelines.h3_growth import digest
from pipelines.import_genesis_places import uid
from pipelines.literary_text_excerpt import EXCERPT

DATA = Path(__file__).resolve().parents[1] / "data/discovery/asha-reading-shanqiti.v1.json"


def report():
    row = json.loads(DATA.read_text(encoding="utf-8"))
    if (row["format"] != "satac-literary-reading-v1" or row["subject"] != "asha-waddi-hurayra"
        or row["reading_key"] != "shanqiti-hindawi-2018" or row["language"] != "ar"
        or row["source"]["rights"] != "publisher_declares_text_public_domain"
        or len(row["verses"]) != 64 or any(len(v) != 2 or any(not isinstance(h,str) or not h.strip()
            or "\n" in h for h in v) for v in row["verses"])
        or "\n".join(row["verses"][0]) != EXCERPT):
        raise ValueError("invalid recorded reading")
    text = "\n\n".join("\n".join(v) for v in row["verses"])
    if len(text)>16000:
        raise ValueError("reading exceeds bounded contract")
    return {**row,"predicate":"TEXT_READING","text":text,"publication_decision":None}


def stage(conn):
    row=report()
    entity=uid("literary-entity:"+row["subject"])
    source=uid("literary-reading-source:"+digest(row["source"]))
    claim=uid("literary-reading:"+row["subject"]+":"+row["reading_key"])
    version=uid("literary-reading-version:"+str(claim)+":"+digest(row))
    evidence=uid("literary-reading-evidence:"+str(version)+":"+str(source))
    with conn.transaction():
        conn.execute("SELECT pg_advisory_xact_lock(716032)")
        conn.execute("SELECT pg_advisory_xact_lock(716034)")
        if conn.execute("SELECT kind FROM knowledge.entity WHERE id=%s",(entity,)).fetchone()!=("Work",):
            raise ValueError("stage D14-a work first")
        conn.execute("INSERT INTO knowledge.source_version(id,title) VALUES(%s,%s) ON CONFLICT DO NOTHING",(source,row["source"]["title"]))
        if conn.execute("SELECT title FROM knowledge.source_version WHERE id=%s",(source,)).fetchone()!=(row["source"]["title"],):
            raise ValueError("source identity mismatch")
        conn.execute("INSERT INTO knowledge.claim(id) VALUES(%s) ON CONFLICT DO NOTHING",(claim,))
        expected=(claim,entity,"TEXT_READING",row["text"],row["language"],row["note"],False,False)
        conn.execute("""INSERT INTO knowledge.claim_version(id,claim_id,subject_id,predicate,object_text,language,scientific_note,verification_status)
            VALUES(%s,%s,%s,%s,%s,%s,%s,'review_required') ON CONFLICT(id) DO NOTHING""",(version,*expected[:6]))
        if conn.execute("""SELECT claim_id,subject_id,predicate,object_text,language,scientific_note,synthetic,restricted
            FROM knowledge.claim_version WHERE id=%s""",(version,)).fetchone()!=expected:
            raise ValueError("reading version mismatch")
        conn.execute("""INSERT INTO knowledge.evidence(id,version_id,source_version_id,locator,stance)
            VALUES(%s,%s,%s,%s,'supports') ON CONFLICT(id) DO NOTHING""",(evidence,version,source,row["locator"]))
        if conn.execute("""SELECT version_id,source_version_id,locator,stance FROM knowledge.evidence WHERE id=%s""",(evidence,)).fetchone()!=(version,source,row["locator"],"supports"):
            raise ValueError("reading evidence mismatch")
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
