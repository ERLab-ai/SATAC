"""D11-f actual PostgreSQL read projection, disposable rollback only.

The owner connection runs D11-e's temporary DDL and fixtures. SET LOCAL ROLE
satac_reader tests the helpers against the live access-masked view without
granting the role private access or committing any prototype schema/data.
"""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import unittest
from uuid import uuid4

import psycopg
from psycopg.rows import dict_row
from fastapi import HTTPException
from apps.api.main import query_claims
from apps.api.observation_projection import page, pair

SQL=Path(__file__).resolve().parents[3]/"db/tests/observation_rehearsal.sql"


@contextmanager
def restricted(conn):
    conn.execute("SET LOCAL ROLE satac_reader")
    try:
        assert conn.execute("SELECT current_user AS role").fetchone()["role"]=="satac_reader"
        yield
    finally:
        conn.execute("RESET ROLE")


class ObservationProjectionTests(unittest.TestCase):
    def test_disposable_projection(self):
        raw=SQL.read_text(encoding="utf-8")
        setup=raw.split("BEGIN;\n",1)[1].split("DO $test$",1)[0]
        self.assertIn("CREATE OR REPLACE VIEW public_read.release_claims",setup)
        self.assertNotIn("ROLLBACK;",setup)
        subject,other=uuid4(),uuid4()
        release,other_release=uuid4(),uuid4()
        first,second,stratum,unpublished,foreign,undated=[uuid4() for _ in range(6)]
        s1,s2,hidden=[uuid4() for _ in range(3)]
        obs={"definition_id":"population","definition_version":1,"quantity":"reported_population_count",
             "unit":"persons","scope":"fixture_scope","stratum":"total","method":"fixture_method","value":"100"}
        with psycopg.connect(os.environ["SATAC_ADMIN_TEST_DSN"],row_factory=dict_row) as conn:
            prior=conn.execute("SELECT release_id FROM knowledge.current_release").fetchone()["release_id"]
            try:
                conn.execute("SET LOCAL satac.observation_rehearsal='on'")
                conn.execute(setup,prepare=False)
                conn.execute("INSERT INTO knowledge.entity VALUES(%s,'Community'),(%s,'Community')",(subject,other))
                conn.execute("INSERT INTO knowledge.source_version(id,title,restricted) VALUES(%s,'fixture one',false),(%s,'fixture two',false),(%s,'hidden fixture',true)",(s1,s2,hidden))
                for vid,eid,year,value,group in [(first,subject,550,"100","total"),
                    (second,subject,560,"200","total"),(stratum,subject,560,"50","other"),
                    (unpublished,subject,550,"300","total"),(foreign,other,550,"600","total"),
                    (undated,subject,None,"700","total")]:
                    cid=uuid4()
                    conn.execute("INSERT INTO knowledge.claim VALUES(%s)",(cid,))
                    conn.execute("""INSERT INTO knowledge.claim_version(id,claim_id,subject_id,predicate,object_text,language)
                        VALUES(%s,%s,%s,'OBSERVATION',%s,'ar')""",
                        (vid,cid,eid,json.dumps({**obs,"value":value,"stratum":group})))
                    if year is not None:
                        conn.execute("""INSERT INTO knowledge.temporal_extent VALUES
                        (%s,'bounded',%s,%s,'bounded',%s,%s,'fixture reference year','CE','year','fixture')""",
                        (vid,year,year,year,year))
                for vid,source in [(first,s1),(first,hidden),(second,s2)]:
                    conn.execute("""INSERT INTO knowledge.evidence(id,version_id,source_version_id,locator,stance)
                        VALUES(%s,%s,%s,'fixture row','supports')""",(uuid4(),vid,source))
                # Defensive regression: an attached geometry must not turn the count into local presence.
                conn.execute("""INSERT INTO knowledge.geometry_attestation(id,version_id,role,geom,precision_label,derivation)
                    VALUES(%s,%s,'location',public.ST_SetSRID(public.ST_Point(39,21),4326),'approximate','fixture')""",(uuid4(),first))
                conn.execute("SELECT knowledge.publish(%s,%s)",(release,[first,second,stratum,foreign,undated]))
                conn.execute("SELECT knowledge.publish(%s,%s)",(other_release,[first]))
                conn.execute("SET LOCAL statement_timeout='5s'")
                with restricted(conn):
                    b=page(conn,release,subject,as_of="550")
                    self.assertEqual([r["version_id"] for r in b["records"]],[str(first)])
                    self.assertEqual(len(b["records"][0]["references"]),1)
                    self.assertNotIn("geometries",b["records"][0])
                    self.assertFalse(b["local_presence_asserted"])
                    p=page(conn,release,subject,start="550",end="560",limit=1)
                    self.assertFalse(p["complete"])
                    from uuid import UUID
                    rest=page(conn,release,subject,start="550",end="560",after=UUID(p["next_after"]))
                    self.assertEqual({r["version_id"] for r in p["records"]+rest["records"]},
                                     {str(first),str(second),str(stratum)})
                    self.assertTrue(rest["complete"])
                    self.assertEqual(page(conn,release,subject,as_of="600")["records"],[])
                    result=pair(conn,release,subject,first,second)
                    self.assertEqual(result["difference"],"100")
                    self.assertFalse(result["historical_change_asserted"])
                    self.assertFalse(result["causality_asserted"])
                    self.assertEqual(result["method_comparability"],"not_assessed")
                    for rel,entity,a,b,status in [(release,subject,second,first,422),
                        (release,subject,first,stratum,422),(other_release,subject,first,second,404),
                        (release,other,first,second,404),(release,subject,first,unpublished,404)]:
                        with self.assertRaises(HTTPException) as err:
                            pair(conn,rel,entity,a,b)
                        self.assertEqual(err.exception.status_code,status)
                    self.assertEqual(query_claims(conn,release,None,25,None,"any",entity=subject)[1],[])
                    self.assertEqual(query_claims(conn,release,None,25,None,"any",bbox="38,20,40,22")[1],[])
                    self.assertEqual(query_claims(conn,release,None,25,None,"any",exclude_observations=True)[1],[])
                    with self.assertRaises(HTTPException):
                        page(conn,release,subject)
                conn.execute("SELECT knowledge.revoke_source(%s,'fixture evidence mask','fixture')",(s2,))
                with restricted(conn):
                    self.assertEqual(pair(conn,release,subject,first,second)["after"]["references"],[])
                conn.execute("SELECT knowledge.revoke_embedded_source(%s,'fixture embedded mask','fixture')",(s2,))
                with restricted(conn):
                    with self.assertRaises(HTTPException) as err:
                        pair(conn,release,subject,first,second)
                    self.assertEqual(err.exception.status_code,404)
                    self.assertEqual([r["version_id"] for r in page(conn,release,subject,as_of="560")["records"]],[str(stratum)])
                conn.execute("SELECT knowledge.withhold_version(%s,'fixture withdrawal','fixture')",(first,))
                with restricted(conn):
                    self.assertEqual(page(conn,other_release,subject,as_of="550")["records"],[])
                self.assertTrue(conn.execute("SELECT knowledge.verify_release(%s) AS ok",(release,)).fetchone()["ok"])
            finally:
                conn.rollback()
            self.assertFalse(conn.execute("SELECT EXISTS(SELECT 1 FROM knowledge.predicate WHERE code='OBSERVATION') AS present").fetchone()["present"])
            self.assertEqual(conn.execute("SELECT release_id FROM knowledge.current_release").fetchone()["release_id"],prior)
            self.assertFalse(conn.execute("SELECT EXISTS(SELECT 1 FROM knowledge.release WHERE id=%s) AS present",(release,)).fetchone()["present"])
