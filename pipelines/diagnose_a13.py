"""A13 query-plan diagnostic: isolated benchmark clone, reader role only.

Trace the actual candidate SQL/parameters through query_claims, then EXPLAIN
the same statements after the official HTTP measurements. No query changes,
private reads, writes, thresholds, or production instrumentation.
"""
import argparse
import json
import os
from pathlib import Path
from time import perf_counter
from uuid import UUID

from psycopg.conninfo import conninfo_to_dict
from apps.api.main import query_claims, reader, time_range

RELEASE=UUID("eeee0000-0000-4000-8000-000000000003")
CASES=(
    ("a13_filtered_map","40,20,43,24","550","certain",36,False),
    ("scale_world_first_page","-180,-85,180,85",None,"any",200,True),
)


class TraceConnection:
    """Record the statements executed by the real read path, not a SQL copy."""
    def __init__(self, conn):
        self.conn=conn
        self.statements=[]

    def execute(self, sql, params=(), **kwargs):
        start=perf_counter()
        result=self.conn.execute(sql,params,**kwargs)
        if sql.startswith("WITH visible AS MATERIALIZED"):
            self.statements.append((sql,tuple(params),round((perf_counter()-start)*1000,3)))
        return result


def diagnose():
    if os.environ.get("SATAC_BENCHMARK_ONLY")!="1":
        raise RuntimeError("isolated benchmark flag required")
    cfg=conninfo_to_dict(os.environ["SATAC_READER_DSN"])
    if (cfg.get("dbname"),cfg.get("host"))!=("satac_benchmark","127.0.0.1"):
        raise RuntimeError("isolated benchmark DSN required")
    result=[]
    for label,bbox,as_of,certainty,count,has_next in CASES:
        with reader() as conn:
            db=conn.execute("SELECT current_database() AS db").fetchone()["db"]
            if db!="satac_benchmark":
                raise RuntimeError("unexpected database")
            member_count=conn.execute("SELECT count(*) AS n FROM public_read.release_claims WHERE release_id=%s",
                                      (RELEASE,)).fetchone()["n"]
            if member_count!=10000:
                raise RuntimeError("unexpected benchmark membership")
            trace=TraceConnection(conn)
            bounds=time_range(as_of,None,None,certainty)
            rid,rows,cursor=query_claims(trace,RELEASE,None,200,bounds,certainty,
                                          bbox=bbox,lens="location")
            if rid!=RELEASE or sum(len(row["matched"]) for row in rows)!=count or (cursor is not None)!=has_next:
                raise AssertionError("diagnostic read drift")
            if not 1<=len(trace.statements)<=11:
                raise AssertionError("unexpected scan shape")
            plans=[]
            # Do not EXPLAIN in query_claims itself: the diagnostic must not
            # alter its deadline or the official benchmark sample distribution.
            for i,(sql,params,elapsed) in enumerate(trace.statements,1):
                plan=conn.execute("EXPLAIN (ANALYZE, BUFFERS, SETTINGS, TIMING OFF, FORMAT JSON) "+sql,
                                  params,prepare=False).fetchone()["QUERY PLAN"][0]
                plans.append({"chunk":i,"observed_execute_ms":elapsed,
                              "planning_ms":plan.get("Planning Time"),
                              "execution_ms":plan.get("Execution Time"),
                              "plan":plan})
            if label=="a13_filtered_map":
                # Traverse a selective result across real external cursors.
                # Compare against the full result from the same read snapshot.
                paged=[]
                after=None
                for _ in range(7):
                    page_rid,page,next_after=query_claims(conn,RELEASE,after,7,bounds,certainty,
                                                         bbox=bbox,lens="location")
                    if page_rid!=RELEASE:
                        raise AssertionError("pagination release drift")
                    paged.extend(page)
                    if next_after is None:
                        break
                    if next_after==after or next_after!=str(page[-1]["version_id"]):
                        raise AssertionError("pagination cursor drift")
                    after=UUID(next_after)
                else:
                    raise AssertionError("pagination failed to terminate")
                if paged!=rows:
                    raise AssertionError("filtered pagination payload drift")
            settings=conn.execute("""SELECT current_setting('jit') AS jit,
                current_setting('work_mem') AS work_mem,
                current_setting('shared_buffers') AS shared_buffers,
                current_setting('statement_timeout') AS statement_timeout,
                version() AS postgresql,public.PostGIS_Full_Version() AS postgis""").fetchone()
            result.append({"case":label,"feature_count":count,"has_next":has_next,
                           "chunks":len(plans),"settings":settings,"plans":plans})
    return {"scope":"isolated_synthetic_post_measurement_diagnostic",
            "release_id":str(RELEASE),"cases":result}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output",type=Path,required=True)
    args=p.parse_args()
    report=diagnose()
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(json.dumps(report,indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
    print("A13_QUERY_PLAN_SUMMARY "+json.dumps({"scope":report["scope"],"cases":[
        {"case":c["case"],"chunks":c["chunks"],"feature_count":c["feature_count"],
         "observed_execute_ms":[p["observed_execute_ms"] for p in c["plans"]],
         "execution_ms":[p["execution_ms"] for p in c["plans"]],
         "planning_ms":[p["planning_ms"] for p in c["plans"]]} for c in report["cases"]]}))


if __name__=="__main__":
    main()
