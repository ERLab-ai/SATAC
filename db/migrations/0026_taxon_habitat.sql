-- D17-d: habitat use describes a source-backed ecological association, not a spatial extent.
BEGIN;
INSERT INTO knowledge.predicate VALUES ('TAXON_USES_HABITAT',ARRAY['Taxon'],ARRAY['Concept'],false);
COMMIT;
