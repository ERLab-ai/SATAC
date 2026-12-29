-- D17-b: distinguish a taxon from a habitat/method Concept.
-- Source-specific parent claims reuse the existing relation and release contracts.
BEGIN;
ALTER TABLE knowledge.entity DROP CONSTRAINT entity_kind_check;
ALTER TABLE knowledge.entity ADD CONSTRAINT entity_kind_check
 CHECK (kind IN ('Place','Person','Community','Polity','Event','Route','Institution','Work','Manuscript','Artifact','Concept','Taxon'));
INSERT INTO knowledge.predicate VALUES ('TAXON_PARENT',ARRAY['Taxon'],ARRAY['Taxon'],false);
ALTER TABLE knowledge.claim_version ADD CONSTRAINT taxon_parent_nonreflexive
 CHECK (predicate<>'TAXON_PARENT' OR subject_id<>object_id);
COMMIT;
