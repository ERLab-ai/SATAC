-- D17-c: occurrence is an independent evidence-aware relation, not a taxonomic edge.
BEGIN;
INSERT INTO knowledge.predicate VALUES ('TAXON_RECORDED_IN',ARRAY['Taxon'],ARRAY['Place'],false);
COMMIT;
