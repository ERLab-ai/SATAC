-- D18-b: a rock unit is neither a place nor an age concept.
BEGIN;
ALTER TABLE knowledge.entity DROP CONSTRAINT entity_kind_check;
ALTER TABLE knowledge.entity ADD CONSTRAINT entity_kind_check
 CHECK (kind IN ('Place','Person','Community','Polity','Event','Route','Institution','Work','Manuscript','Artifact','Concept','Taxon','RockUnit'));
INSERT INTO knowledge.predicate VALUES ('DEPOSITION_AGE',ARRAY['RockUnit'],ARRAY['Concept'],false);
COMMIT;
