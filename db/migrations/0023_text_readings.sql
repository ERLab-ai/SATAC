-- D14-c2: bounded full reading, independent of excerpts and editorial articles.
BEGIN;
INSERT INTO knowledge.predicate VALUES ('TEXT_READING',ARRAY['Work'],ARRAY[]::text[],false);
ALTER TABLE knowledge.claim_version DROP CONSTRAINT claim_object_xor;
ALTER TABLE knowledge.claim_version ADD CONSTRAINT claim_object_xor CHECK (
 (predicate IN ('NAME','ARTICLE','EDITORIAL_LINK','EDITORIAL_JOURNEY','DIRECTORY_ENTRY','ROUTE_SEGMENT','HISTORICAL_SNAPSHOT','GEOLOGY_RECORD','CELL_METRIC','EXTENDED_TOPIC','TEXT_EXCERPT','TEXT_READING') AND object_id IS NULL AND object_text IS NOT NULL AND btrim(object_text)<>'' AND language IS NOT NULL AND language IN ('ar','en'))
 OR (predicate NOT IN ('NAME','ARTICLE','EDITORIAL_LINK','EDITORIAL_JOURNEY','DIRECTORY_ENTRY','ROUTE_SEGMENT','HISTORICAL_SNAPSHOT','GEOLOGY_RECORD','CELL_METRIC','EXTENDED_TOPIC','TEXT_EXCERPT','TEXT_READING') AND object_id IS NOT NULL AND object_text IS NULL AND language IS NULL));
CREATE OR REPLACE FUNCTION knowledge.validate_relation() RETURNS trigger LANGUAGE plpgsql
 SET search_path=pg_catalog,knowledge AS $$
 DECLARE p knowledge.predicate; s text; o text;
 BEGIN
 SELECT * INTO STRICT p FROM knowledge.predicate WHERE code=NEW.predicate;
 SELECT kind INTO STRICT s FROM knowledge.entity WHERE id=NEW.subject_id;
 IF NEW.predicate='TEXT_READING' THEN
 IF s<>'Work' OR NEW.object_id IS NOT NULL OR NEW.object_text IS NULL
 OR btrim(NEW.object_text)='' OR char_length(NEW.object_text)>16000
 OR NEW.language IS DISTINCT FROM 'ar' THEN
 RAISE EXCEPTION 'invalid literary reading' USING ERRCODE='23514'; END IF;
 RETURN NEW;
 END IF;
 IF NEW.predicate='TEXT_EXCERPT' THEN
 IF NOT (s=ANY(p.domain_types)) OR NEW.object_id IS NOT NULL OR NEW.object_text IS NULL
 OR btrim(NEW.object_text)='' OR char_length(NEW.object_text)>2000
 OR NEW.language IS DISTINCT FROM 'ar' THEN
 RAISE EXCEPTION 'invalid text excerpt' USING ERRCODE='23514'; END IF;
 RETURN NEW;
 END IF;
 IF NEW.predicate='EXTENDED_TOPIC' THEN
 IF s<>'Work' OR NEW.object_id IS NOT NULL OR NEW.object_text IS NULL OR NEW.language IS DISTINCT FROM 'ar' THEN RAISE EXCEPTION 'invalid extended topic' USING ERRCODE='23514'; END IF;
 PERFORM knowledge.validate_topic(NEW.object_text::jsonb);
 RETURN NEW;
 END IF;
 IF NEW.predicate='CELL_METRIC' THEN
 IF s<>'Place' OR NEW.object_id IS NOT NULL OR NEW.object_text IS NULL OR NEW.language IS DISTINCT FROM 'ar' THEN RAISE EXCEPTION 'invalid cell metric' USING ERRCODE='23514'; END IF;
 PERFORM knowledge.validate_cell(NEW.object_text::jsonb);
 RETURN NEW;
 END IF;
 IF NEW.predicate='GEOLOGY_RECORD' THEN
 IF s<>'Place' OR NEW.object_id IS NOT NULL OR NEW.object_text IS NULL OR NEW.language IS DISTINCT FROM 'ar' THEN RAISE EXCEPTION 'invalid geology record' USING ERRCODE='23514'; END IF;
 PERFORM knowledge.validate_geology(NEW.object_text::jsonb);
 RETURN NEW;
 END IF;
 IF NEW.predicate='HISTORICAL_SNAPSHOT' THEN
 IF s<>'Work' OR NEW.object_id IS NOT NULL OR NEW.object_text IS NULL OR NEW.language IS DISTINCT FROM 'ar' THEN RAISE EXCEPTION 'invalid historical snapshot' USING ERRCODE='23514'; END IF;
 PERFORM knowledge.validate_snapshot(NEW.object_text::jsonb);
 RETURN NEW;
 END IF;
 IF NEW.predicate='ROUTE_SEGMENT' THEN
 IF s<>'Route' OR NEW.object_id IS NOT NULL OR NEW.object_text IS NULL OR NEW.language IS DISTINCT FROM 'ar' THEN RAISE EXCEPTION 'invalid route segment' USING ERRCODE='23514'; END IF;
 PERFORM knowledge.validate_route(NEW.object_text::jsonb);
 RETURN NEW;
 END IF;
 IF NEW.predicate='DIRECTORY_ENTRY' THEN
 IF s<>'Place' OR NEW.object_id IS NOT NULL OR NEW.object_text IS NULL OR NEW.language IS DISTINCT FROM 'ar' THEN RAISE EXCEPTION 'invalid directory entry' USING ERRCODE='23514'; END IF;
 PERFORM knowledge.validate_directory(NEW.object_text::jsonb);
 RETURN NEW;
 END IF;
 IF NEW.predicate IN ('EDITORIAL_LINK','EDITORIAL_JOURNEY') THEN
 IF s<>'Work' OR NEW.object_id IS NOT NULL OR NEW.object_text IS NULL OR NEW.language IS DISTINCT FROM 'ar' THEN RAISE EXCEPTION 'invalid editorial record' USING ERRCODE='23514'; END IF;
 PERFORM knowledge.validate_editorial(NEW.predicate,NEW.object_text::jsonb);
 RETURN NEW;
 END IF;
 IF NEW.predicate='ARTICLE' THEN
 IF s<>'Work' OR NEW.object_id IS NOT NULL OR NEW.object_text IS NULL OR NEW.language IS DISTINCT FROM 'ar' THEN
 RAISE EXCEPTION 'invalid article claim' USING ERRCODE='23514'; END IF;
 PERFORM knowledge.validate_article(NEW.object_text::jsonb);
 RETURN NEW;
 END IF;
 IF NEW.predicate='NAME' THEN
 IF NEW.object_id IS NOT NULL OR NEW.object_text IS NULL OR btrim(NEW.object_text)='' OR NEW.language IS NULL OR NEW.language NOT IN ('ar','en') THEN
 RAISE EXCEPTION 'invalid name claim' USING ERRCODE='23514'; END IF;
 RETURN NEW;
 END IF;
 IF NEW.object_id IS NULL OR NEW.object_text IS NOT NULL OR NEW.language IS NOT NULL THEN
 RAISE EXCEPTION 'invalid relation object' USING ERRCODE='23514'; END IF;
 SELECT kind INTO STRICT o FROM knowledge.entity WHERE id=NEW.object_id;
 IF NOT (s=ANY(p.domain_types) OR '*'=ANY(p.domain_types)) OR
    NOT (o=ANY(p.range_types) OR '*'=ANY(p.range_types)) OR
    (p.requires_justification AND nullif(btrim(NEW.justification),'') IS NULL)
 THEN RAISE EXCEPTION 'invalid relation' USING ERRCODE='23514'; END IF;
 RETURN NEW;
 END $$;
-- The existing explicit embedded-source withdrawal policy applies to quoted content.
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
   WHERE m.payload->>'predicate' IN ('ARTICLE','EDITORIAL_LINK','EDITORIAL_JOURNEY','DIRECTORY_ENTRY','ROUTE_SEGMENT','HISTORICAL_SNAPSHOT','GEOLOGY_RECORD','CELL_METRIC','EXTENDED_TOPIC','TEXT_EXCERPT','TEXT_READING')
     AND m.payload->'references' @> jsonb_build_array(jsonb_build_object('source_version_id',x.source_version_id))
 )
 AND NOT EXISTS (
   SELECT 1 FROM knowledge.embedded_url_revocation u
   WHERE m.payload->>'predicate' IN ('ARTICLE','EDITORIAL_LINK','EDITORIAL_JOURNEY','DIRECTORY_ENTRY','ROUTE_SEGMENT','HISTORICAL_SNAPSHOT','GEOLOGY_RECORD','CELL_METRIC','EXTENDED_TOPIC','TEXT_EXCERPT','TEXT_READING')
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
COMMIT;
