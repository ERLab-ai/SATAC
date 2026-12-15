-- D23-e extension of D11-e disposable schema, never a migration.
-- Applied after D11-e setup in the same uncommitted test transaction.
DO $$ BEGIN
 IF current_setting('satac.observation_rehearsal',true) IS DISTINCT FROM 'on'
 OR current_setting('satac.carbon_rehearsal',true) IS DISTINCT FROM 'on'
 THEN RAISE EXCEPTION 'disposable carbon rehearsal only'; END IF;
END $$;
-- Temporary kind for testing the distinction between a sample and its event.
-- No canonical ontology decision is made.
ALTER TABLE knowledge.entity DROP CONSTRAINT entity_kind_check;
ALTER TABLE knowledge.entity ADD CONSTRAINT entity_kind_check CHECK
 (kind IN ('Place','Person','Community','Polity','Event','Route','Institution','Work','Manuscript','Artifact','Concept','Taxon','RockUnit','SedimentSample'));
UPDATE knowledge.predicate SET domain_types=ARRAY['Community','SedimentSample']
 WHERE code='OBSERVATION' AND domain_types=ARRAY['Community'];
CREATE FUNCTION knowledge.validate_carbon_rehearsal(a jsonb) RETURNS void
 LANGUAGE plpgsql SET search_path=pg_catalog AS $$
 BEGIN
 IF jsonb_typeof(a) IS DISTINCT FROM 'object'
 OR NOT (a ?& ARRAY['definition_id','definition_version','quantity','unit','scope','stratum','method','value'])
 OR a-ARRAY['definition_id','definition_version','quantity','unit','scope','stratum','method','value']<>'{}'::jsonb
 OR a->>'definition_id' IS DISTINCT FROM 'geology'
 OR a->'definition_version' IS DISTINCT FROM '1'::jsonb
 OR a->>'quantity' NOT IN ('total_carbon_content','total_organic_carbon_content')
 OR jsonb_typeof(a->'quantity') IS DISTINCT FROM 'string'
 OR a->>'unit' IS DISTINCT FROM 'percent'
 OR a->>'scope' IS DISTINCT FROM 'reported_individual_sediment_sample'
 OR a->>'stratum' IS DISTINCT FROM 'reported_sediment_depth_zero'
 THEN RAISE EXCEPTION 'invalid carbon rehearsal shape' USING ERRCODE='23514'; END IF;
 -- Keep the method check separate from the PL/pgSQL IF parser's THEN.
 IF (a->>'quantity'='total_carbon_content'
     AND a->>'method' IS DISTINCT FROM 'reported_tc_method_unresolved')
 OR (a->>'quantity'='total_organic_carbon_content'
     AND a->>'method' IS DISTINCT FROM 'reported_toc_leco_cs744')
 THEN RAISE EXCEPTION 'invalid carbon rehearsal method' USING ERRCODE='23514'; END IF;
 IF jsonb_typeof(a->'value') IS DISTINCT FROM 'string'
 OR a->>'value' !~ '^(0|[1-9][0-9]{0,2})([.][0-9]{1,12})?$'
 THEN RAISE EXCEPTION 'invalid carbon rehearsal decimal' USING ERRCODE='23514'; END IF;
 IF (a->>'value')::numeric>100
 THEN RAISE EXCEPTION 'invalid carbon rehearsal percentage' USING ERRCODE='23514'; END IF;
 END $$;
REVOKE ALL ON FUNCTION knowledge.validate_carbon_rehearsal(jsonb) FROM PUBLIC;
DO $patch$
DECLARE original text; marker text:='IF s<>''Community'' OR NEW.object_id';
 validator text:='PERFORM knowledge.validate_observation_rehearsal(NEW.object_text::jsonb);';
BEGIN
 SELECT pg_get_functiondef('knowledge.validate_relation()'::regprocedure) INTO original;
 IF (length(original)-length(replace(original,marker,'')))<>length(marker)
 OR (length(original)-length(replace(original,validator,'')))<>length(validator)
 THEN RAISE EXCEPTION 'D11-e validator drift'; END IF;
 original:=replace(original,marker,'IF s NOT IN (''Community'',''SedimentSample'') OR NEW.object_id');
 EXECUTE replace(original,validator,$branch$
 IF s='SedimentSample' THEN
   PERFORM knowledge.validate_carbon_rehearsal(NEW.object_text::jsonb);
 ELSE
   PERFORM knowledge.validate_observation_rehearsal(NEW.object_text::jsonb);
 END IF;
 $branch$);
END $patch$;
