"""D15-a: bounded multi-domain candidate batch; stage only."""
import argparse
import json
import os
from pathlib import Path
from pipelines.literary_epigraphic_entities import stage_report

DATA=Path(__file__).resolve().parents[1]/"data/discovery/multidomain-knowledge.v1.json"


def report():
    raw=json.loads(DATA.read_text(encoding="utf-8"))
    if raw["format"]!="satac-multidomain-knowledge-v1":
        raise ValueError("unexpected recorded batch")
    kinds={e["key"]:e["kind"] for e in raw["entities"]}
    if len(kinds)!=len(raw["entities"]) or set(kinds.values())!={"Institution","Person","Work","Manuscript","Concept"}:
        raise ValueError("invalid entity identities")
    def make(subject,predicate,obj,row):
        source=raw["sources"][row["source"]]
        if not all(source[k] for k in ("url","title","locator","published")) or not row["note"].strip():
            raise ValueError("missing recorded basis")
        return {"subject":subject,"predicate":predicate,"object":obj,"source":source,"note":row["note"]}
    claims=[make(e["key"],"NAME",e["name"],e) for e in raw["entities"]]
    for row in raw["relations"]:
        pred=row["predicate"]
        if (kinds[row["subject"]],pred,kinds[row["object"]]) not in {
            ("Person","AUTHORED","Work"),("Work","ATTESTED_BY","Manuscript")
        }:
            raise ValueError("unsupported relation in recorded batch")
        claims.append(make(row["subject"],pred,row["object"],row))
    if len({(c["subject"],c["predicate"],c["object"]) for c in claims})!=len(claims):
        raise ValueError("duplicate claim")
    return {"version":raw["format"],"checked":raw["checked"],
            "entities":[{"key":k,"kind":v} for k,v in kinds.items()],"claims":claims,
            "identity_resolution":"not_assessed","local_presence_asserted":False,
            "temporal_extent_asserted":False,"publication_decision":None}


def stage(conn):
    return stage_report(conn,report())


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
