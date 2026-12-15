"""D23-e: actual source decimals through a rollback-only publication rehearsal.

No migration, canonical sample identity, permanent staging or public endpoint.
The temporary sample subjects are fixture UUIDs, not resolved identities.
"""
import json
import os
from pathlib import Path
import unittest
from uuid import UUID, uuid4

import psycopg
from psycopg.rows import dict_row
from apps.api.main import query_claims
from pipelines.al_wajh_spatial_measurement_candidate import candidate_report
from pipelines.al_wajh_sampling_events import stage as stage_events
from pipelines.import_genesis_places import uid

ROOT = Path(__file__).resolve().parents[3]
D11 = ROOT / "db/tests/observation_rehearsal.sql"
D23 = ROOT / "db/tests/carbon_observation_rehearsal.sql"


def literal(record):
    metric = record["metric"]
    return {k: metric[k] for k in ("definition_id", "definition_version", "quantity", "unit")} | {
        "scope": record["scope"]["key"], "stratum": record["stratum"]["key"],
        "method": record["method"]["key"], "value": record["value"],
    }


@unittest.skipUnless(os.environ.get("SATAC_D23_REHEARSAL") == "1",
                     "explicit disposable carbon rehearsal only")
class CarbonObservationRehearsalTests(unittest.TestCase):
    def test_source_decimals_and_access_overlay(self):
        d = candidate_report(8)
        self.assertEqual((d["row_count"], d["measurement_count"]), (157, 314))
        setup = D11.read_text(encoding="utf-8").split("BEGIN;\n", 1)[1].split("DO $test$", 1)[0]
        self.assertIn("CREATE OR REPLACE VIEW public_read.release_claims", setup)
        self.assertNotIn("ROLLBACK;", setup)
        release, archive, source, hidden = [uuid4() for _ in range(4)]
        all_ids, expected, subject_ids = [], {}, []
        with psycopg.connect(os.environ["SATAC_ADMIN_TEST_DSN"]) as conn:
            prior = conn.execute("SELECT release_id FROM knowledge.current_release").fetchone()
            original_kind = conn.execute("""SELECT pg_get_constraintdef(oid)
                FROM pg_constraint WHERE conrelid='knowledge.entity'::regclass
                AND conname='entity_kind_check'""").fetchone()
            try:
                conn.execute("SET LOCAL satac.observation_rehearsal='on'")
                conn.execute("SET LOCAL satac.carbon_rehearsal='on'")
                conn.execute(setup, prepare=False)
                conn.execute(D23.read_text(encoding="utf-8"), prepare=False)
                # Verify the existing event staging path separately, using its own IDs.
                events = stage_events(conn)
                self.assertEqual(len(events["entities"]), 3)
                for sample in d["samples"][:3]:
                    key = sample["existing_event_key"]
                    self.assertEqual(events["entities"][key], str(uid("literary-entity:" + key)))
                event_ids = set(events["entities"].values())
                conn.execute("""INSERT INTO knowledge.source_version(id,title,content_sha256)
                    VALUES(%s,%s,%s)""", (source, d["source"]["citation"], d["source"]["normalized_tsv_sha256"]))
                conn.execute("""INSERT INTO knowledge.source_version(id,title,restricted)
                    VALUES(%s,'restricted fixture evidence',true)""", (hidden,))
                for sample in d["samples"]:
                    subject = uuid4()
                    self.assertNotIn(str(subject), event_ids)
                    subject_ids.append(subject)
                    conn.execute("INSERT INTO knowledge.entity VALUES(%s,'SedimentSample')", (subject,))
                    for record in sample["observations"]:
                        self.assertIsNone(record["subject"]["entity_id"])
                        self.assertEqual(record["time"]["kind"], "unknown")
                        self.assertIsNone(record["uncertainty"])
                        cid, vid = uuid4(), uuid4()
                        obs = literal(record)
                        conn.execute("INSERT INTO knowledge.claim VALUES(%s)", (cid,))
                        conn.execute("""INSERT INTO knowledge.claim_version
                            (id,claim_id,subject_id,predicate,object_text,language)
                            VALUES(%s,%s,%s,'OBSERVATION',%s,'ar')""",
                            (vid,cid,subject,json.dumps(obs)))
                        conn.execute("""INSERT INTO knowledge.temporal_extent VALUES
                            (%s,'unknown',NULL,NULL,'unknown',NULL,NULL,%s,'unknown','unknown',
                             'no inferred laboratory date')""",
                            (vid,record["time"]["original_text"]))
                        conn.execute("""INSERT INTO knowledge.evidence
                            (id,version_id,source_version_id,locator,stance)
                            VALUES(%s,%s,%s,%s,'supports')""",
                            (uuid4(),vid,source,record["source"]["locator"]))
                        all_ids.append(vid)
                        expected[str(vid)] = (str(subject),obs,record["source"]["locator"])
                self.assertEqual(len(set(subject_ids)),157)
                self.assertEqual(len(set(all_ids)),314)
                conn.execute("""INSERT INTO knowledge.evidence
                    (id,version_id,source_version_id,locator,stance)
                    VALUES(%s,%s,%s,'restricted fixture locator','context')""",
                    (uuid4(),all_ids[0],hidden))
                # Wrong entity kind and invalid literals fail at the actual trigger.
                example = literal(d["samples"][0]["observations"][1])
                for subject, bad in [
                    (subject_ids[0], {**example,"value":0.5}),
                    (subject_ids[0], {**example,"value":"100.01"}),
                    (subject_ids[0], {**example,"value":"-0.01"}),
                    (subject_ids[0], {**example,"unit":"persons"}),
                    (subject_ids[0], {**example,"quantity":"reported_population_count"}),
                    (subject_ids[0], {**example,"quantity":None}),
                    (subject_ids[0], {**example,"method":"reported_tc_method_unresolved"}),
                    (subject_ids[0], {**example,"method":None}),
                    (subject_ids[0], {**example,"value":"1e-2"}),
                    (subject_ids[0], {**example,"source":"invented"}),
                    (uid("literary-entity:"+d["samples"][0]["existing_event_key"]),example),
                ]:
                    with self.assertRaises(psycopg.errors.CheckViolation):
                        with conn.transaction():
                            cid = uuid4()
                            conn.execute("INSERT INTO knowledge.claim VALUES(%s)",(cid,))
                            conn.execute("""INSERT INTO knowledge.claim_version
                                (id,claim_id,subject_id,predicate,object_text,language)
                                VALUES(%s,%s,%s,'OBSERVATION',%s,'ar')""",
                                (uuid4(),cid,subject,json.dumps(bad)))
                # Snapshot and live masks use the same existing publication functions.
                def visible(rid):
                    return conn.execute("""SELECT version_id,payload FROM public_read.release_claims
                        WHERE release_id=%s ORDER BY version_id""",(rid,)).fetchall()
                conn.execute("SET LOCAL ROLE satac_reader")
                self.assertFalse(conn.execute("""SELECT EXISTS(SELECT 1 FROM public_read.release_claims
                    WHERE version_id=ANY(%s::uuid[]))""",(all_ids,)).fetchone()[0])
                conn.execute("RESET ROLE")
                h1 = conn.execute("SELECT knowledge.publish(%s,%s)",(archive,all_ids[:2])).fetchone()[0]
                h2 = conn.execute("SELECT knowledge.publish(%s,%s)",(release,all_ids)).fetchone()[0]
                conn.execute("SET LOCAL ROLE satac_reader")
                try:
                    rows = visible(release)
                    self.assertEqual(len(rows),314)
                    self.assertEqual(len(visible(archive)),2)
                    for vid,payload in rows:
                        subject,obs,locator = expected[str(vid)]
                        self.assertEqual(payload["subject_id"],subject)
                        self.assertEqual(payload["observation"],obs)
                        self.assertEqual(payload["temporal"]["start_kind"],"unknown")
                        self.assertEqual(payload["temporal"]["end_kind"],"unknown")
                        for key in ("object_id","object_text","geometries","verification_status","justification"):
                            self.assertNotIn(key,payload)
                        self.assertEqual(len(payload["references"]),1)
                        self.assertEqual(payload["references"][0]["source_version_id"],str(source))
                        self.assertEqual(payload["references"][0]["locator"],locator)
                    self.assertEqual(conn.execute("""SELECT DISTINCT public_read.temporal_match(payload->'temporal',2019,2019)
                        FROM public_read.release_claims WHERE release_id=%s""",(release,)).fetchall(),[("undated",)])
                    conn.row_factory = dict_row
                    try:
                        self.assertEqual(query_claims(conn,release,None,25,None,"any",entity=subject_ids[0])[1],[])
                        self.assertEqual(query_claims(conn,release,None,25,None,"any",bbox="36,25,38,26")[1],[])
                        self.assertEqual(query_claims(conn,release,None,25,None,"any",exclude_observations=True)[1],[])
                        self.assertEqual(query_claims(conn,release,None,25,(2019,2019),"any",predicate="OBSERVATION")[1],[])
                        # Walk every keyset page, not just the first 25 observations.
                        seen = []
                        after = None
                        for _ in range(13):
                            rid, page, cursor = query_claims(conn,release,after,25,None,"any",predicate="OBSERVATION")
                            self.assertEqual(rid,release)
                            seen.extend(str(row["version_id"]) for row in page)
                            if cursor is None:
                                break
                            self.assertEqual(len(page),25)
                            after = UUID(cursor)
                        self.assertIsNone(cursor)
                        self.assertEqual(seen, sorted(expected))
                        self.assertEqual(len(seen),314)
                    finally:
                        from psycopg.rows import tuple_row
                        conn.row_factory = tuple_row
                finally:
                    conn.execute("RESET ROLE")
                conn.execute("SELECT knowledge.revoke_source(%s,'D23 fixture evidence mask','fixture')",(source,))
                conn.execute("SET LOCAL ROLE satac_reader")
                self.assertEqual(len(visible(release)),314)
                self.assertTrue(all("references" not in p for _,p in visible(release)))
                conn.execute("RESET ROLE")
                conn.execute("SELECT knowledge.withhold_version(%s,'D23 fixture withdrawal','fixture')",(all_ids[0],))
                conn.execute("SET LOCAL ROLE satac_reader")
                self.assertEqual(len(visible(release)),313)
                self.assertEqual(len(visible(archive)),1)
                conn.execute("RESET ROLE")
                conn.execute("SELECT knowledge.revoke_embedded_source(%s,'D23 fixture embedded mask','fixture')",(source,))
                conn.execute("SET LOCAL ROLE satac_reader")
                self.assertEqual(visible(release),[])
                self.assertEqual(visible(archive),[])
                conn.execute("RESET ROLE")
                for rid,h in ((archive,h1),(release,h2)):
                    self.assertTrue(conn.execute("SELECT knowledge.verify_release(%s)",(rid,)).fetchone()[0])
                    self.assertEqual(conn.execute("SELECT manifest_sha256 FROM knowledge.release WHERE id=%s",(rid,)).fetchone()[0],h)
            finally:
                conn.rollback()
            self.assertEqual(conn.execute("SELECT release_id FROM knowledge.current_release").fetchone(),prior)
            self.assertFalse(conn.execute("SELECT EXISTS(SELECT 1 FROM knowledge.predicate WHERE code='OBSERVATION')").fetchone()[0])
            self.assertEqual(conn.execute("""SELECT pg_get_constraintdef(oid)
                FROM pg_constraint WHERE conrelid='knowledge.entity'::regclass
                AND conname='entity_kind_check'""").fetchone(),original_kind)
            self.assertIsNone(conn.execute("SELECT to_regprocedure('knowledge.validate_carbon_rehearsal(jsonb)')").fetchone()[0])
            self.assertFalse(conn.execute("SELECT EXISTS(SELECT 1 FROM knowledge.release WHERE id=ANY(%s::uuid[]))",([release,archive],)).fetchone()[0])
            self.assertFalse(conn.execute("SELECT EXISTS(SELECT 1 FROM knowledge.entity WHERE id=ANY(%s::uuid[]))",(subject_ids,)).fetchone()[0])
            self.assertFalse(conn.execute("SELECT EXISTS(SELECT 1 FROM knowledge.source_version WHERE id=%s)",(source,)).fetchone()[0])
        print("D23_E_REHEARSAL: 157 temporary subjects; 314 source decimals; 2 releases; access overlay and rollback verified")
