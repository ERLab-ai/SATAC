-- D11-e: narrow disposable proof, NOT an approved migration.
-- All DDL, fixture rows, release activation and curator actions roll back.
-- The existing production schema and policy must be unchanged afterwards.
\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
 IF current_setting('satac.observation_rehearsal',true) IS DISTINCT FROM 'on'
 OR EXISTS(SELECT 1 FROM knowledge.predicate WHERE code='OBSERVATION')
 THEN RAISE EXCEPTION 'disposable observation rehearsal only'; END IF;
END $$;
ALTER TABLE knowledge.claim_version DROP CONSTRAINT claim_object_xor;
ALTER TABLE knowledge.claim_version ADD CONSTRAINT claim_object_xor CHECK (
 (predicate IN ('NAME','ARTICLE','EDITORIAL_LINK','EDITORIAL_JOURNEY','DIRECTORY_ENTRY','ROUTE_SEGMENT','HISTORICAL_SNAPSHOT','GEOLOGY_RECORD','CELL_METRIC','EXTENDED_TOPIC','OBSERVATION') AND object_id IS NULL AND object_text IS NOT NULL AND btrim(object_text)<>'' AND language IS NOT NULL AND language IN ('ar','en'))
 OR (predicate NOT IN ('NAME','ARTICLE','EDITORIAL_LINK','EDITORIAL_JOURNEY','DIRECTORY_ENTRY','ROUTE_SEGMENT','HISTORICAL_SNAPSHOT','GEOLOGY_RECORD','CELL_METRIC','EXTENDED_TOPIC','OBSERVATION') AND object_id IS NOT NULL AND object_text IS NULL AND language IS NULL));
INSERT INTO knowledge.predicate VALUES ('OBSERVATION',ARRAY['Community'],ARRAY[]::text[],false);
-- Deliberately narrow proof of one count metric, not a general SQL validator.
-- Source IDs/locators remain exclusively in evidence; time in temporal_extent.
CREATE FUNCTION knowledge.validate_observation_rehearsal(a jsonb) RETURNS void
 LANGUAGE plpgsql SET search_path=pg_catalog AS $$
 DECLARE k text;
 BEGIN
 IF jsonb_typeof(a) IS DISTINCT FROM 'object'
 OR NOT (a ?& ARRAY['definition_id','definition_version','quantity','unit','scope','stratum','method','value'])
 OR a-ARRAY['definition_id','definition_version','quantity','unit','scope','stratum','method','value']<>'{}'::jsonb
 OR a->>'definition_id' IS DISTINCT FROM 'population'
 OR a->'definition_version' IS DISTINCT FROM '1'::jsonb
 OR a->>'quantity' IS DISTINCT FROM 'reported_population_count'
 OR a->>'unit' IS DISTINCT FROM 'persons'
 THEN RAISE EXCEPTION 'invalid rehearsal observation shape' USING ERRCODE='23514'; END IF;
 FOREACH k IN ARRAY ARRAY['scope','stratum','method'] LOOP
 IF jsonb_typeof(a->k) IS DISTINCT FROM 'string' OR a->>k !~ '^[a-z][a-z0-9_]{0,79}$'
 THEN RAISE EXCEPTION 'invalid rehearsal context' USING ERRCODE='23514'; END IF;
 END LOOP;
 IF jsonb_typeof(a->'value') IS DISTINCT FROM 'string' OR a->>'value' !~ '^(0|[1-9][0-9]{0,29})$'
 THEN RAISE EXCEPTION 'invalid rehearsal count' USING ERRCODE='23514'; END IF;
 END $$;
REVOKE ALL ON FUNCTION knowledge.validate_observation_rehearsal(jsonb) FROM PUBLIC;
-- Extend the live trigger body instead of silently replacing other predicates.
DO $patch$
DECLARE original text; marker text:=' IF NEW.predicate=''EXTENDED_TOPIC'' THEN';
BEGIN
 SELECT pg_get_functiondef('knowledge.validate_relation()'::regprocedure) INTO original;
 IF (length(original)-length(replace(original,marker,'')))<>length(marker)
 THEN RAISE EXCEPTION 'relation validator changed; reconcile before rehearsal'; END IF;
 EXECUTE replace(original,marker,$branch$ IF NEW.predicate='OBSERVATION' THEN
 IF s<>'Community' OR NEW.object_id IS NOT NULL OR NEW.object_text IS NULL OR NEW.language IS DISTINCT FROM 'ar'
 THEN RAISE EXCEPTION 'invalid rehearsal observation subject' USING ERRCODE='23514'; END IF;
 PERFORM knowledge.validate_observation_rehearsal(NEW.object_text::jsonb);
 RETURN NEW;
 END IF;
 IF NEW.predicate='EXTENDED_TOPIC' THEN$branch$);
END $patch$;
-- Derived from 0015 projection, with a structured observation instead of raw object_text.
CREATE OR REPLACE FUNCTION knowledge.project(v uuid) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,knowledge,public AS $$
 SELECT jsonb_strip_nulls(jsonb_build_object(
 'claim_id',c.claim_id,'version_id',c.id,'subject_id',c.subject_id,'predicate',c.predicate,'object_id',c.object_id,
 'scientific_note',c.scientific_note,'conflict_group_id',c.conflict_group_id,
 'object_text',CASE WHEN c.predicate NOT IN ('ARTICLE','EDITORIAL_LINK','EDITORIAL_JOURNEY','DIRECTORY_ENTRY','ROUTE_SEGMENT','HISTORICAL_SNAPSHOT','GEOLOGY_RECORD','CELL_METRIC','EXTENDED_TOPIC','OBSERVATION') THEN c.object_text END,'language',c.language,
 'observation',CASE WHEN c.predicate='OBSERVATION' THEN c.object_text::jsonb END,
 'article',CASE WHEN c.predicate='ARTICLE' THEN c.object_text::jsonb END,
 'directory',CASE WHEN c.predicate='DIRECTORY_ENTRY' THEN c.object_text::jsonb END,
 'route_segment',CASE WHEN c.predicate='ROUTE_SEGMENT' THEN c.object_text::jsonb END,
 'snapshot',CASE WHEN c.predicate='HISTORICAL_SNAPSHOT' THEN c.object_text::jsonb END,
 'editorial',CASE WHEN c.predicate IN ('EDITORIAL_LINK','EDITORIAL_JOURNEY') THEN c.object_text::jsonb END,
 'entity_kind',CASE WHEN c.predicate='NAME' THEN (SELECT kind FROM knowledge.entity WHERE id=c.subject_id) END,
 'temporal',(SELECT to_jsonb(t)-'version_id' FROM knowledge.temporal_extent t WHERE t.version_id=c.id),
 'geometries',(SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('role',g.role,'geometry',public.ST_AsGeoJSON(g.geom,15)::jsonb,'precision',g.precision_label,'uncertainty_m',g.uncertainty_m)) ORDER BY g.id)
 FROM knowledge.geometry_attestation g WHERE g.version_id=c.id AND NOT g.restricted),
 'references',(SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('source_version_id',s.id,'title',s.title,'locator',e.locator,'stance',e.stance)) ORDER BY e.id)
 FROM knowledge.evidence e JOIN knowledge.source_version s ON s.id=e.source_version_id WHERE e.version_id=c.id AND NOT s.restricted)
 )) || CASE WHEN c.predicate='GEOLOGY_RECORD' THEN jsonb_build_object('geology',c.object_text::jsonb) ELSE '{}'::jsonb END || CASE WHEN c.predicate='CELL_METRIC' THEN jsonb_build_object('cell',c.object_text::jsonb) ELSE '{}'::jsonb END || CASE WHEN c.predicate='EXTENDED_TOPIC' THEN jsonb_build_object('topic',c.object_text::jsonb) ELSE '{}'::jsonb END FROM knowledge.claim_version c WHERE c.id=v $$;
-- Derived from 0021 common access overlay: include OBSERVATION in both embedded masks.
CREATE OR REPLACE VIEW public_read.release_claims WITH (security_barrier=true) AS
 SELECT m.release_id,m.version_id,
 (m.payload-'references'-'geometries')
 || CASE WHEN refs.kept IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('references',refs.kept) END
 || CASE WHEN geoms.kept IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('geometries',geoms.kept) END AS payload
 FROM knowledge.release_member m
 LEFT JOIN LATERAL (
 SELECT jsonb_agg(e ORDER BY ord) AS kept
 FROM jsonb_array_elements(coalesce(m.payload->'references','[]'::jsonb)) WITH ORDINALITY AS a(e,ord)
 WHERE EXISTS(SELECT 1 FROM knowledge.source_version s WHERE s.id=(e->>'source_version_id')::uuid AND NOT s.restricted
 AND NOT EXISTS(SELECT 1 FROM knowledge.source_revocation sr WHERE sr.source_version_id=s.id))
 ) refs ON true
 LEFT JOIN LATERAL (
 SELECT jsonb_agg(g ORDER BY ord) AS kept
 FROM jsonb_array_elements(coalesce(m.payload->'geometries','[]'::jsonb)) WITH ORDINALITY AS a(g,ord)
 WHERE NOT EXISTS(SELECT 1 FROM knowledge.geometry_revocation gr WHERE gr.version_id=m.version_id
 AND gr.geometry_sha256=encode(public.digest(convert_to((g->'geometry')::text,'UTF8'),'sha256'),'hex'))
 ) geoms ON true
 WHERE NOT EXISTS(SELECT 1 FROM knowledge.withdrawal w WHERE w.version_id=m.version_id)
 AND NOT EXISTS (
   SELECT 1 FROM knowledge.embedded_source_revocation x
   WHERE m.payload->>'predicate' IN ('ARTICLE','EDITORIAL_LINK','EDITORIAL_JOURNEY','DIRECTORY_ENTRY','ROUTE_SEGMENT','HISTORICAL_SNAPSHOT','GEOLOGY_RECORD','CELL_METRIC','EXTENDED_TOPIC','OBSERVATION')
     AND m.payload->'references' @> jsonb_build_array(jsonb_build_object('source_version_id',x.source_version_id))
 )
 AND NOT EXISTS (
   SELECT 1 FROM knowledge.embedded_url_revocation u
   WHERE m.payload->>'predicate' IN ('ARTICLE','EDITORIAL_LINK','EDITORIAL_JOURNEY','DIRECTORY_ENTRY','ROUTE_SEGMENT','HISTORICAL_SNAPSHOT','GEOLOGY_RECORD','CELL_METRIC','EXTENDED_TOPIC','OBSERVATION')
     AND jsonb_path_exists(m.payload - 'references' - 'geometries',
       'strict $.** ? (@.type() == "string" && @ == $url)', jsonb_build_object('url',u.url))
 )
 AND (m.payload->>'predicate' <> 'CANONICAL_IDENTITY' OR EXISTS (
   SELECT 1 FROM knowledge.claim_version c JOIN knowledge.identity_decision d ON d.id=c.identity_decision_id
   JOIN knowledge.source_version s ON s.id=d.source_version_id
   WHERE c.id=m.version_id AND NOT s.restricted
   AND NOT EXISTS(SELECT 1 FROM knowledge.source_revocation x WHERE x.source_version_id=s.id)
   AND NOT EXISTS(SELECT 1 FROM knowledge.identity_decision next WHERE next.previous_id=d.id)
   AND refs.kept @> jsonb_build_array(jsonb_build_object('source_version_id',s.id,'locator',d.locator,'stance','supports'))
 ));

DO $test$
DECLARE subject uuid:=gen_random_uuid(); wrong_subject uuid:=gen_random_uuid();
 c uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid(); missing_c uuid:=gen_random_uuid(); bad_c uuid:=gen_random_uuid();
 v1 uuid:=gen_random_uuid(); v2 uuid:=gen_random_uuid(); successor uuid:=gen_random_uuid();
 missing_v uuid:=gen_random_uuid(); bad_v uuid:=gen_random_uuid();
 source1 uuid:=gen_random_uuid(); source2 uuid:=gen_random_uuid();
 r1 uuid:='d11e0000-0000-4000-8000-000000000001';
 r2 uuid:='d11e0000-0000-4000-8000-000000000002';
 h1 text; h2 text; projected jsonb;
 observation jsonb:='{"definition_id":"population","definition_version":1,"quantity":"reported_population_count","unit":"persons","scope":"fixture_scope","stratum":"total","method":"fixture_method","value":"100"}';
BEGIN
 -- Invented values and entity only; no real census records or identity binding.
 INSERT INTO knowledge.entity VALUES(subject,'Community'),(wrong_subject,'Work');
 INSERT INTO knowledge.claim VALUES(c),(c2),(missing_c),(bad_c);
 INSERT INTO knowledge.source_version(id,title) VALUES(source1,'D11-e fixture source one'),(source2,'D11-e fixture source two');
 BEGIN
 INSERT INTO knowledge.claim_version(id,claim_id,subject_id,predicate,object_text,language)
 VALUES(bad_v,bad_c,wrong_subject,'OBSERVATION',observation::text,'ar');
 RAISE EXCEPTION 'wrong subject accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
 INSERT INTO knowledge.claim_version(id,claim_id,subject_id,predicate,object_text,language)
 VALUES(bad_v,bad_c,subject,'OBSERVATION',jsonb_set(observation,'{value}','"-1"')::text,'ar');
 RAISE EXCEPTION 'negative count accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
 INSERT INTO knowledge.claim_version(id,claim_id,subject_id,predicate,object_text,language)
 VALUES(bad_v,bad_c,subject,'OBSERVATION',jsonb_set(observation,'{value}','100')::text,'ar');
 RAISE EXCEPTION 'numeric instead of exact string accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 INSERT INTO knowledge.claim_version(id,claim_id,subject_id,predicate,object_text,language,synthetic)
 VALUES(bad_v,bad_c,subject,'OBSERVATION',observation::text,'ar',true);
 BEGIN PERFORM knowledge.publish(gen_random_uuid(),ARRAY[bad_v]);
 RAISE EXCEPTION 'synthetic publication accepted'; EXCEPTION WHEN check_violation THEN NULL; END;

 INSERT INTO knowledge.claim_version(id,claim_id,subject_id,predicate,object_text,language)
 VALUES(v1,c,subject,'OBSERVATION',observation::text,'ar'),
 (v2,c2,subject,'OBSERVATION',jsonb_set(observation,'{value}','"200"')::text,'ar'),
 (missing_v,missing_c,subject,'OBSERVATION',jsonb_set(observation,'{stratum}','"fixture_other"')::text,'ar');
 INSERT INTO knowledge.temporal_extent VALUES
 (v1,'bounded',550,550,'bounded',550,550,'fixture year 550','CE','year','rehearsal reference year'),
 (v2,'bounded',560,560,'bounded',560,560,'fixture year 560','CE','year','rehearsal reference year'),
 (missing_v,'bounded',550,550,'bounded',550,550,'fixture year 550','CE','year','rehearsal reference year');
 INSERT INTO knowledge.evidence(id,version_id,source_version_id,locator,stance)
 VALUES(gen_random_uuid(),v1,source1,'fixture row one','supports'),
 (gen_random_uuid(),v2,source2,'fixture row two','supports');
 IF EXISTS(SELECT 1 FROM public_read.release_claims WHERE version_id IN (v1,v2,missing_v))
 THEN RAISE EXCEPTION 'staging leak'; END IF;
 h1:=knowledge.publish(r1,ARRAY[v1,v2,missing_v]);
 SELECT p.payload INTO STRICT projected FROM public_read.release_claims p WHERE p.release_id=r1 AND p.version_id=v1;
 IF projected->'observation' IS DISTINCT FROM observation
 OR projected ? 'object_text' OR projected ? 'justification' OR projected ? 'verification_status'
 OR projected->'references'->0->>'source_version_id' IS DISTINCT FROM source1::text
 OR public_read.temporal_match(projected->'temporal',550,550) IS DISTINCT FROM 'certain'
 OR public_read.temporal_match(projected->'temporal',560,560) IS DISTINCT FROM 'none'
 THEN RAISE EXCEPTION 'structured observation projection failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public_read.release_claims WHERE release_id=r1 AND version_id=missing_v AND NOT (payload ? 'references'))
 OR NOT EXISTS(SELECT 1 FROM knowledge.review_task WHERE version_id=missing_v AND reason='documentation')
 THEN RAISE EXCEPTION 'missing source policy changed'; END IF;

 INSERT INTO knowledge.claim_version(id,claim_id,supersedes_id,subject_id,predicate,object_text,language)
 VALUES(successor,c,v1,subject,'OBSERVATION',jsonb_set(observation,'{value}','"101"')::text,'ar');
 INSERT INTO knowledge.temporal_extent VALUES
 (successor,'bounded',550,550,'bounded',550,550,'fixture year 550','CE','year','rehearsal reference year');
 INSERT INTO knowledge.evidence(id,version_id,source_version_id,locator,stance)
 VALUES(gen_random_uuid(),successor,source1,'fixture row one','supports');
 IF EXISTS(SELECT 1 FROM public_read.release_claims WHERE version_id=successor) THEN RAISE EXCEPTION 'successor leaked'; END IF;
 h2:=knowledge.correct(v1,successor,r2,'fixture correction','fixture basis','fixture actor');
 IF EXISTS(SELECT 1 FROM public_read.release_claims WHERE version_id=v1)
 OR NOT EXISTS(SELECT 1 FROM public_read.release_claims WHERE release_id=r2 AND version_id=successor AND payload->'observation'->>'value'='101')
 OR NOT EXISTS(SELECT 1 FROM public_read.release_claims WHERE release_id=r2 AND version_id=v2)
 OR NOT knowledge.verify_release(r1) OR NOT knowledge.verify_release(r2)
 THEN RAISE EXCEPTION 'correction or archive preservation failed'; END IF;

 -- Ordinary evidence revocation masks references, not the underlying assertion.
 PERFORM knowledge.revoke_source(source2,'fixture evidence revocation','fixture actor');
 IF NOT EXISTS(SELECT 1 FROM public_read.release_claims WHERE release_id=r2 AND version_id=v2 AND NOT (payload ? 'references'))
 THEN RAISE EXCEPTION 'evidence-only revocation semantics changed'; END IF;
 -- Explicit embedded-data revocation must remove the whole literal from all releases.
 PERFORM knowledge.revoke_embedded_source(source2,'fixture embedded revocation','fixture actor');
 IF EXISTS(SELECT 1 FROM public_read.release_claims WHERE version_id=v2)
 OR NOT EXISTS(SELECT 1 FROM public_read.release_claims WHERE release_id=r2 AND version_id=successor)
 THEN RAISE EXCEPTION 'embedded observation revocation failed'; END IF;
 PERFORM knowledge.withhold_version(missing_v,'fixture access withdrawal','fixture actor');
 IF EXISTS(SELECT 1 FROM public_read.release_claims WHERE version_id=missing_v)
 OR NOT knowledge.verify_release(r1) OR NOT knowledge.verify_release(r2)
 OR (SELECT manifest_sha256 FROM knowledge.release WHERE id=r1) IS DISTINCT FROM h1
 OR (SELECT manifest_sha256 FROM knowledge.release WHERE id=r2) IS DISTINCT FROM h2
 THEN RAISE EXCEPTION 'withholding or immutable manifest failed'; END IF;
 IF has_schema_privilege('satac_reader','knowledge','USAGE')
 OR has_table_privilege('satac_reader','knowledge.claim_version','SELECT')
 OR has_function_privilege('satac_reader','knowledge.validate_observation_rehearsal(jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'private access boundary failed'; END IF;
END $test$;
ROLLBACK;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM knowledge.predicate WHERE code='OBSERVATION')
 OR EXISTS(SELECT 1 FROM knowledge.release WHERE id IN ('d11e0000-0000-4000-8000-000000000001','d11e0000-0000-4000-8000-000000000002'))
 OR to_regprocedure('knowledge.validate_observation_rehearsal(jsonb)') IS NOT NULL
 THEN RAISE EXCEPTION 'rehearsal did not roll back'; END IF;
END $$;
SELECT 'PASS: disposable OBSERVATION prototype: staging, exact count, release correction, source/embedded access and rollback';
