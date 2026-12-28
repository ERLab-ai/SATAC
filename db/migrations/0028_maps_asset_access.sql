-- A07: extend static asset access control to tracked Natural Earth basemap assets (/maps/*).
BEGIN;
CREATE OR REPLACE FUNCTION knowledge.valid_asset_path(p text) RETURNS boolean
 LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT coalesce(length(p)<=240 AND (p='/land.geojson' OR
 p ~ '^/(physical|legacy-art|maps)/([A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+[.][A-Za-z0-9]+$'),false)
 $$;
REVOKE ALL ON FUNCTION knowledge.valid_asset_path(text) FROM PUBLIC;
COMMIT;
