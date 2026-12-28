-- Disposable transaction only: verify /maps/* static asset access and revocation.
BEGIN;
DO $$ BEGIN
 IF public_read.asset_allowed('/maps/world-relief.webp') IS DISTINCT FROM true
 OR public_read.asset_allowed('/maps/arabia-detail.webp') IS DISTINCT FROM true
 OR public_read.asset_allowed('/assets/app.js') IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'maps asset path contract failed'; END IF;
 PERFORM knowledge.revoke_asset('/maps/world-relief.webp','fixture','fixture');
 IF public_read.asset_allowed('/maps/world-relief.webp')
 OR NOT public_read.asset_allowed('/maps/arabia-detail.webp')
 THEN RAISE EXCEPTION 'maps asset withholding failed'; END IF;
 IF has_function_privilege('satac_reader','knowledge.valid_asset_path(text)','EXECUTE')
 OR NOT has_function_privilege('satac_reader','public_read.asset_allowed(text)','EXECUTE')
 THEN RAISE EXCEPTION 'maps asset role contract failed'; END IF;
END $$;
ROLLBACK;
SELECT 'PASS: /maps/* static asset access, selective withholding and reader isolation';
