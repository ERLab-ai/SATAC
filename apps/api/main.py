"""SATAC public read API candidate. Never connects as database owner."""
import hashlib
import json
import logging
import os
import re
from pathlib import Path
from contextlib import contextmanager
from decimal import Decimal
from typing import Literal
from threading import BoundedSemaphore
from uuid import UUID, uuid5

import psycopg
from psycopg.rows import dict_row
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response

app = FastAPI(title="SATAC Public API", version="0.14.0-dev", description="Release-scoped public knowledge; astronomical years are decimal strings.")
# Separate small concurrency budget for optional computational geometry.
H3_SLOTS = BoundedSemaphore(2)


@app.get("/api/v1/h3/viewport")
def h3_viewport(bbox: str=Query(...,max_length=128), zoom: float=Query(...,ge=0,le=24)):
    # Pure reference geometry, independent of releases; no private or public claims.
    from pipelines.h3_viewport import plan_viewport
    try:
        bounds=[float(x) for x in bbox.split(",")]
        plan_viewport(bounds,zoom)
    except (ValueError,TypeError,OverflowError):
        raise HTTPException(422,"invalid_viewport") from None
    if not H3_SLOTS.acquire(blocking=False):
        raise HTTPException(503,"grid_busy")
    try:
        from pipelines.h3_display import display_candidates
        result=display_candidates(bounds,zoom)
        if result is None:
            raise HTTPException(503,"grid_unavailable")
        return result
    except (ImportError,OSError,ValueError):
        raise HTTPException(503,"grid_unavailable") from None
    finally:
        H3_SLOTS.release()


YEAR = re.compile(r"^-?[0-9]{1,31}$")
MAX_YEAR = 10**30


@app.middleware('http')
async def public_response_headers(request: Request, call_next):
    response = await call_next(request)
    # An immutable release can still be subject to later withdrawal or access masking.
    response.headers['Cache-Control'] = 'no-store'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['X-Frame-Options'] = 'DENY'
    response.headers['Referrer-Policy'] = 'no-referrer'
    response.headers['Cross-Origin-Resource-Policy'] = 'same-origin'
    return response


@app.exception_handler(RequestValidationError)
def invalid_request(request: Request, exc: RequestValidationError):
    return JSONResponse(status_code=422, content={"error": {"code": "invalid_request", "message": "Invalid query parameters"}})


@app.exception_handler(HTTPException)
def http_error(request: Request, exc: HTTPException):
    return JSONResponse(status_code=exc.status_code, content={"error": {"code": str(exc.detail)}})


@app.exception_handler(psycopg.Error)
def database_error(request: Request, exc: psycopg.Error):
    # Record only the standard SQLSTATE; never emit SQL, DSN, payload or error text.
    logging.getLogger("uvicorn.error").warning("public_read_db_failure sqlstate=%s", exc.sqlstate or "unknown")
    return JSONResponse(status_code=503, content={"error": {"code": "database_unavailable"}})


@contextmanager
def reader():
    # Separate login inheriting only satac_reader; DB role assertions prevent owner connections.
    dsn = os.environ.get("SATAC_READER_DSN")
    if not dsn:
        raise HTTPException(503, "database_unavailable")
    options = {}
    password_file = os.environ.get("SATAC_READER_PASSWORD_FILE")
    if password_file:
        try:
            password = Path(password_file).read_text(encoding="utf-8").rstrip("\r\n")
        except (OSError, UnicodeError):
            raise HTTPException(503, "database_unavailable") from None
        if not password:
            raise HTTPException(503, "database_unavailable")
        options["password"] = password
    with psycopg.connect(dsn, row_factory=dict_row, connect_timeout=5, **options) as conn:
        with conn.transaction():
            conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
            conn.execute("SET LOCAL statement_timeout = '5s'")
            # Short, bounded public reads: avoid per-statement LLVM compilation.
            # Keep this transaction-local, not a server-wide setting.
            conn.execute("SET LOCAL jit = off")
            privileges = conn.execute("""SELECT pg_has_role(current_user,'satac_reader','USAGE') AS reader,
                pg_has_role(current_user,'satac_publisher','MEMBER') AS publisher,
                pg_has_role(current_user,'satac_curator','MEMBER') AS curator,
                has_schema_privilege(current_user,'knowledge','USAGE') AS private_access,
                EXISTS (SELECT 1 FROM pg_roles WHERE left(rolname,3)='pg_' AND pg_has_role(current_user,oid,'MEMBER')) AS predefined_role,
                (SELECT rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls FROM pg_roles WHERE rolname=current_user) AS elevated""").fetchone()
            if not privileges["reader"] or any(privileges[k] for k in ("publisher","curator","private_access","predefined_role","elevated")):
                raise HTTPException(503, "reader_configuration_invalid")
            yield conn


def resolve_release(conn, release):
    row = conn.execute(
        "SELECT release_id FROM public_read.releases WHERE " + ("release_id=%s" if release is not None else "is_current"),
        (release,) if release is not None else (),
    ).fetchone()
    if row is None:
        raise HTTPException(404, "release_not_found")
    return row["release_id"]


def parse_year(value):
    if not YEAR.fullmatch(value) or abs(int(value)) > MAX_YEAR:
        raise HTTPException(422, "invalid_year")
    return Decimal(value)


def time_range(as_of, start, end, certainty):
    if as_of is not None and (start is not None or end is not None):
        raise HTTPException(422, "conflicting_time_filters")
    if (start is None) != (end is None):
        raise HTTPException(422, "both_time_bounds_required")
    if as_of is None and start is None:
        if certainty != "any":
            raise HTTPException(422, "certainty_requires_time")
        return None
    lo, hi = (parse_year(as_of), parse_year(as_of)) if as_of is not None else (parse_year(start), parse_year(end))
    if lo > hi:
        raise HTTPException(422, "invalid_time_range")
    return lo, hi


def decode_payload(raw):
    # Preserve all 31-digit year values, including numeric values with trailing decimal zeros.
    precise = json.loads(raw, parse_float=Decimal)
    result = json.loads(raw)
    if "temporal" in result:
        for key in ("start_low","start_high","end_low","end_high"):
            if key in precise["temporal"]:
                result["temporal"][key] = str(int(precise["temporal"][key]))
    return result


def parse_bbox(value):
    try:
        west, south, east, north = map(float, value.split(","))
    except (ValueError, TypeError):
        raise HTTPException(422, "invalid_bbox")
    if not (-180 <= west <= 180 and -180 <= east <= 180 and -90 <= south < north <= 90 and west != east):
        raise HTTPException(422, "invalid_bbox")
    # Split a viewport crossing the antimeridian; geometries themselves must already be normalized.
    if west < east:
        return [(west,south,east,north)]
    parts = [(w,south,e,north) for w,e in ((west,180),(-180,east)) if w < e]
    if not parts:
        raise HTTPException(422, "invalid_bbox")
    return parts


def query_claims(conn, release, after, limit, bounds, certainty, entity=None, direction="both", predicate=None, bbox=None, lens=None, exclude_observations=False):
    if after is not None and release is None:
        raise HTTPException(422, "pagination_requires_release")
    rid = resolve_release(conn, release)
    conditions = ["release_id=%s"]
    args = [rid]
    if after is not None:
        conditions.append("version_id>%s")
        args.append(after)
    # A structured quantitative observation is neither a binary relation nor a map extent.
    if bbox is None and exclude_observations:
        conditions.append("payload->>'predicate'<>'OBSERVATION'")
    if entity is not None:
        conditions.append("payload->>'predicate' NOT IN ('NAME','ARTICLE','EDITORIAL_LINK','EDITORIAL_JOURNEY','DIRECTORY_ENTRY','ROUTE_SEGMENT','HISTORICAL_SNAPSHOT','GEOLOGY_RECORD','CELL_METRIC','EXTENDED_TOPIC','OBSERVATION','TEXT_EXCERPT','TEXT_READING')")
        if direction == "out":
            conditions.append("payload->>'subject_id'=%s")
            args.append(str(entity))
        elif direction == "in":
            conditions.append("payload->>'object_id'=%s")
            args.append(str(entity))
        else:
            conditions.append("(payload->>'subject_id'=%s OR payload->>'object_id'=%s)")
            args.extend([str(entity),str(entity)])
    if predicate is not None:
        conditions.append("payload->>'predicate'=%s")
        args.append(predicate)
    if bbox is not None:
        # Read ordered chunks of the existing access-masked view. Materialize each
        # bounded chunk once, so temporal and spatial expressions cannot repeatedly
        # expand the same lateral public projection. Never consult private payloads.
        # The externally visible cursor is still the last matching claim, not the
        # internal scan cursor. A request either returns a complete page or errors.
        boxes = parse_bbox(bbox)
        clauses = ["public.ST_Intersects(public.ST_GeomFromGeoJSON(g->'geometry'),public.ST_MakeEnvelope(%s,%s,%s,%s,4326))" for _ in boxes]
        geom_filter = "(g ? 'geometry') AND ("+" OR ".join(clauses)+")"
        geom_args = [x for box in boxes for x in box]
        if lens is not None:
            geom_filter += " AND g->>'role'=%s"
            geom_args.append(lens)
        # The protected view's JSON predicate above LIMIT caused full remaining-
        # release projection and top-N sorting in #615. Apply the observation
        # exclusion *inside* the bounded materialized batch instead. Nonmatches
        # still advance only the internal cursor; never emit observations.
        match_condition = "payload->>'predicate'<>'OBSERVATION'"
        time_args = []
        if bounds is not None:
            match_condition += " AND public_read.temporal_match(payload->'temporal',%s,%s)=ANY(%s::text[])"
            time_args = [*bounds, ["possible","certain"] if certainty == "any" else [certainty]]
        # Sparse dated scans pay repeated projection costs. Keep ordinary
        # first-page scans small, but amortize dated scans in bounded batches.
        chunk_size = 4096 if bounds is not None else 1024
        scan_after = None
        rows = []
        import time
        deadline = time.monotonic()+12
        while len(rows)<=limit:
            scan_conditions = conditions.copy()
            scan_args = args.copy()
            if scan_after is not None:
                scan_conditions.append("version_id>%s")
                scan_args.append(scan_after)
            if time.monotonic()>=deadline:
                raise HTTPException(503,"map_scan_budget_exceeded")
            sql = """WITH visible AS MATERIALIZED (
                SELECT version_id,payload FROM public_read.release_claims WHERE """+" AND ".join(scan_conditions)+"""
                ORDER BY version_id LIMIT %s
            ), matched AS MATERIALIZED (
                SELECT version_id,payload,CASE WHEN """+match_condition+""" THEN (
                    SELECT jsonb_agg(g ORDER BY ord)
                    FROM jsonb_array_elements(coalesce(payload->'geometries','[]'::jsonb))
                      WITH ORDINALITY AS a(g,ord)
                    WHERE """+geom_filter+"""
                ) END AS matched FROM visible
            )
            SELECT version_id,CASE WHEN matched IS NOT NULL THEN payload::text END AS raw,matched
            FROM matched ORDER BY version_id"""
            # Cursor-dependent selectivity: prevent automatic prepared statements
            # from switching the later chunks to a generic execution plan.
            chunk=conn.execute(sql,[*scan_args,chunk_size,*time_args,*geom_args],prepare=False).fetchall()
            rows.extend(r for r in chunk if r["matched"] is not None)
            if len(rows)>limit or len(chunk)<chunk_size:
                break
            scan_after=chunk[-1]["version_id"]
    else:
        if bounds is not None:
            conditions.append("public_read.temporal_match(payload->'temporal',%s,%s)=ANY(%s::text[])")
            args.extend([*bounds, ["possible","certain"] if certainty == "any" else [certainty]])
        sql = "SELECT version_id,payload::text AS raw FROM public_read.release_claims WHERE "+" AND ".join(conditions)+" ORDER BY version_id LIMIT %s"
        rows = conn.execute(sql,[*args,limit+1]).fetchall()
    page = rows[:limit]
    return rid,page,(str(page[-1]["version_id"]) if len(rows)>limit else None)


@app.get("/_asset-access", include_in_schema=False)
def asset_access(request: Request):
    """Internal gateway authorization, with no private audit metadata."""
    path=request.headers.get("X-SATAC-Asset","")
    if len(path)>240:
        raise HTTPException(403,"asset_unavailable")
    with reader() as conn:
        allowed=conn.execute("SELECT public_read.asset_allowed(%s) AS allowed",(path,)).fetchone()["allowed"]
    if not allowed:
        raise HTTPException(403,"asset_unavailable")
    return Response(status_code=204)


@app.get("/health")
def health():
    with reader() as conn:
        conn.execute("SELECT 1").fetchone()
    return {"status":"ok"}


@app.get("/ready")
def ready():
    with reader() as conn:
        if not conn.execute("SELECT 1 FROM public_read.releases WHERE is_current").fetchone():
            raise HTTPException(503, "no_active_release")
    return {"status":"ready"}


@app.get("/api/v1/releases")
def releases(after: UUID | None = None, limit: int = Query(50,ge=1,le=200)):
    with reader() as conn:
        rows = conn.execute("SELECT * FROM public_read.releases "+("WHERE release_id>%s " if after else "")+"ORDER BY release_id LIMIT %s",([after,limit+1] if after else [limit+1])).fetchall()
    page=rows[:limit]
    return {"releases":page,"next_after":str(page[-1]["release_id"]) if len(rows)>limit else None}


@app.get("/api/v1/claims/{claim_id}")
def claim(claim_id: UUID, release: UUID | None = None, include_article_contexts: bool=False,
          point_comparison_cell: str | None=Query(None,max_length=15),
          as_of: str | None=Query(None,max_length=32),
          start: str | None=Query(None,alias="from",max_length=32),
          end: str | None=Query(None,alias="to",max_length=32),
          certainty: Literal["any","possible","certain"]="any"):
    bounds=None
    if point_comparison_cell is not None:
        if release is None:
            raise HTTPException(422,"comparison_requires_release")
        bounds=time_range(as_of,start,end,certainty)
        if bounds is None:
            raise HTTPException(422,"time_required")
    with reader() as conn:
        rid=resolve_release(conn,release)
        row=conn.execute("SELECT payload::text AS raw FROM public_read.release_claims WHERE release_id=%s AND payload->>'claim_id'=%s",(rid,str(claim_id))).fetchone()
        if row is None:
            raise HTTPException(404,"claim_not_found")
        payload=decode_payload(row["raw"])
        result={"release_id":str(rid),"claim":payload}
        if include_article_contexts or point_comparison_cell is not None:
            # Reuse only the live, exact editorial links checked in this read
            # transaction; never cache public visibility across requests.
            comparison_links={} if point_comparison_cell is not None else None
            contexts=_claim_article_contexts(conn,rid,payload,comparison_links=comparison_links)
            if include_article_contexts:
                result["article_contexts"]=contexts
                result["article_contexts_role"]="editorial_context_only"
            if point_comparison_cell is not None:
                result["point_comparison"]=_claim_point_comparison(conn,rid,payload,comparison_links,
                    point_comparison_cell,bounds,certainty,as_of,start,end)
        return result


@app.get("/api/v1/export/claims")
def export_claims(release: UUID, after: UUID | None=None,
                  limit: int=Query(25,ge=1,le=50)):
    """Live, paginated JSON export of already public claim projections.

    Pin the release; never export private stored snapshots. Withdrawals and
    access masks are evaluated at each request, including archived releases.
    """
    with reader() as conn:
        rid,rows,cursor=query_claims(conn,release,after,limit,None,"any")
    return {"format":"satac-public-claims-v1","release_id":str(rid),
            "claims":[decode_payload(r["raw"]) for r in rows],"next_after":cursor}


@app.get("/api/v1/conflicts")
def scientific_conflicts(entity_id: UUID, release: UUID | None=None,
                         after: UUID | None=None, limit: int=Query(20,ge=1,le=50),
                         group_id: UUID | None=None, alternative_after: UUID | None=None):
    """Explicit scientific alternatives only; never infer conflict from differing claims."""
    if (after is not None or alternative_after is not None) and release is None:
        raise HTTPException(422,"pagination_requires_release")
    if (alternative_after is not None and group_id is None) or (group_id is not None and after is not None):
        raise HTTPException(422,"invalid_conflict_cursor")
    with reader() as conn:
        rid=resolve_release(conn,release)
        # Read only the live access-masked release projection. A withdrawn member
        # cannot establish group visibility or contribute an alternative.
        groups=conn.execute("""
            SELECT (payload->>'conflict_group_id')::uuid AS group_id, count(*) AS alternative_count
            FROM public_read.release_claims
            WHERE release_id=%s AND payload->>'subject_id'=%s AND payload ? 'conflict_group_id'
              AND (%s::uuid IS NULL OR (payload->>'conflict_group_id')::uuid>%s::uuid)
              AND (%s::uuid IS NULL OR (payload->>'conflict_group_id')::uuid=%s::uuid)
            GROUP BY 1 HAVING count(*)>=2 ORDER BY 1 LIMIT %s
        """,(rid,str(entity_id),after,after,group_id,group_id,limit+1)).fetchall()
        if group_id is not None and not groups:
            raise HTTPException(404,"conflict_not_found")
        result=[]
        for group in groups[:limit]:
            gid=group["group_id"]
            rows=conn.execute("""
                SELECT c.version_id,c.payload::text AS raw,
                  (SELECT n.name FROM public_read.entity_names n
                   WHERE n.release_id=c.release_id AND n.entity_id=(c.payload->>'object_id')::uuid
                   ORDER BY CASE n.lang WHEN 'ar' THEN 0 ELSE 1 END,n.version_id LIMIT 1) AS object_name
                FROM public_read.release_claims c
                WHERE c.release_id=%s AND c.payload->>'subject_id'=%s
                  AND c.payload->>'conflict_group_id'=%s
                  AND (%s::uuid IS NULL OR c.version_id>%s::uuid)
                ORDER BY c.version_id LIMIT 51
            """,(rid,str(entity_id),str(gid),alternative_after,alternative_after)).fetchall()
            alternatives=[]
            for row in rows[:50]:
                alternative=decode_payload(row["raw"])
                if row["object_name"] is not None:
                    alternative["object_name"]=row["object_name"]
                alternatives.append(alternative)
            result.append({"group_id":str(gid),"alternative_count":group["alternative_count"],
                           "alternatives":alternatives,
                           "next_alternative_after":str(rows[49]["version_id"]) if len(rows)>50 else None})
    return {"release_id":str(rid),"conflicts":result,
            "next_after":str(groups[limit-1]["group_id"]) if len(groups)>limit else None}


# Candidate D10 projection: classify explicit public assertions, never infer identity.
IDENTITY_DIMENSIONS = {
    "NAME":"names",
    "LOCATED_IN":"spatial_context",
    "BORN_IN":"people_and_settlement",
    "LIVED_IN":"people_and_settlement",
    "TRAVELED_TO":"mobility_and_connections",
    "TRADED_WITH":"economy_and_connections",
    "GOVERNED_BY":"authority_and_institutions",
    "FOUNDED":"founding_and_institutions",
    "AUTHORED":"works_and_culture",
    "STUDIED_UNDER":"knowledge_transmission",
    "PARTICIPATED_IN":"events_and_participation",
    "CONNECTED_TO":"explicit_connections",
    "INFLUENCED":"attributed_influence",
    "ATTESTED_BY":"attestations",
    "DEPOSITION_AGE":"geological_age",
}


PROFILE_SCOPES = {
    "all": tuple(IDENTITY_DIMENSIONS),
    "names": ("NAME",),
    "relations": tuple(p for p in IDENTITY_DIMENSIONS if p not in ("NAME","INFLUENCED","ATTESTED_BY")),
    "influence": ("INFLUENCED",),
    "attestations": ("ATTESTED_BY",),
}


@app.get("/api/v1/entities/{entity_id}/dated-profile")
def dated_entity_profile(entity_id: UUID, release: UUID,
                         as_of: str | None=Query(None,max_length=32),
                         start: str | None=Query(None,alias="from",max_length=32),
                         end: str | None=Query(None,alias="to",max_length=32),
                         certainty: Literal["any","possible","certain"]="any",
                         after: UUID | None=None, limit: int=Query(25,ge=1,le=50),
                         scope: Literal["all","names","relations","influence","attestations"]="all"):
    """Bounded explicit dated assertions about an entity, not an identity verdict.

    No article anchors, inferred relations, undated names, private tables or
    geometry-derived attribution. Empty results do not establish entity absence.
    """
    bounds=time_range(as_of,start,end,certainty)
    if bounds is None:
        raise HTTPException(422,"time_required")
    with reader() as conn:
        rid=resolve_release(conn,release)
        return _dated_profile_page(conn,rid,entity_id,bounds,certainty,as_of,start,end,after,limit,scope)


def _dated_profile_page(conn,rid,entity_id,bounds,certainty,as_of,start,end,after,limit,scope="all"):
    where=["release_id=%s",
           "payload->>'predicate'=ANY(%s::text[])",
           "(payload->>'subject_id'=%s OR (payload->>'predicate'<>'NAME' AND payload->>'object_id'=%s))",
           "public_read.temporal_match(payload->'temporal',%s,%s)=ANY(%s::text[])"]
    args=[rid,list(PROFILE_SCOPES[scope]),str(entity_id),str(entity_id),*bounds,
          ["possible","certain"] if certainty=="any" else [certainty]]
    if after is not None:
        where.append("version_id>%s");args.append(after)
    rows=conn.execute("SELECT version_id,payload::text AS raw FROM public_read.release_claims WHERE "+
                      " AND ".join(where)+" ORDER BY version_id LIMIT %s",[*args,limit+1]).fetchall()
    records=[]
    for row in rows[:limit]:
        p=decode_payload(row["raw"])
        pred=p["predicate"]
        outgoing=p["subject_id"]==str(entity_id)
        incoming=p.get("object_id")==str(entity_id)
        r={k:p[k] for k in ("claim_id","version_id","subject_id","predicate","object_id",
                            "object_text","language","scientific_note","temporal","references","conflict_group_id") if k in p}
        # Preserve public evidence stances, not internal justification or review states.
        r.update(dimension=IDENTITY_DIMENSIONS[pred],
                 evidence_role="dated_name" if pred=="NAME" else
                 "attributed_influence" if pred=="INFLUENCED" else
                 "explicit_attestation_link" if pred=="ATTESTED_BY" else "explicit_noncausal_relation",
                 direction="self" if outgoing and incoming else "out" if outgoing else "in",
                 interpretation="explicit_name_claim" if pred=="NAME" else
                 "explicit_influence_claim_not_causal_proof" if pred=="INFLUENCED" else "explicit_relation_claim")
        records.append(r)
    cursor=str(rows[limit-1]["version_id"]) if len(rows)>limit else None
    return {"release_id":str(rid),"entity_id":str(entity_id),"as_of":as_of,"from":start,"to":end,
            "certainty":certainty,"scope":scope,"records":records,"next_after":cursor,"complete":cursor is None,
            "profile_semantics":"explicit_dated_assertions_only",
            "identity_classification_asserted":False,"historical_change_asserted":False,
            "causality_asserted":False,"knowledge_coverage":"not_assessed"}


@app.get("/api/v1/entities/{entity_id}/dated-profile-comparison")
def dated_entity_profile_comparison(entity_id: UUID, release: UUID,
                                    as_of: str | None=Query(None,max_length=32),
                                    start: str | None=Query(None,alias="from",max_length=32),
                                    end: str | None=Query(None,alias="to",max_length=32),
                                    compare_as_of: str | None=Query(None,max_length=32),
                                    compare_from: str | None=Query(None,max_length=32),
                                    compare_to: str | None=Query(None,max_length=32),
                                    certainty: Literal["any","possible","certain"]="any",
                                    limit: int=Query(25,ge=1,le=50)):
    """Compare the first bounded pages for one entity and one public snapshot.

    Set differences describe displayed claim versions only, never historical
    emergence, disappearance, continuity, conflict or causation.
    """
    bounds=time_range(as_of,start,end,certainty)
    other=time_range(compare_as_of,compare_from,compare_to,certainty)
    if bounds is None or other is None:
        raise HTTPException(422,"two_times_required")
    if bounds==other:
        raise HTTPException(422,"distinct_time_required")
    with reader() as conn:
        rid=resolve_release(conn,release)
        left=_dated_profile_page(conn,rid,entity_id,bounds,certainty,as_of,start,end,None,limit)
        right=_dated_profile_page(conn,rid,entity_id,other,certainty,compare_as_of,compare_from,compare_to,None,limit)
    a={r["version_id"] for r in left["records"]}
    b={r["version_id"] for r in right["records"]}
    return {"release_id":str(rid),"entity_id":str(entity_id),"left":left,"right":right,
            "shared_observed_version_ids":sorted(a&b),
            "left_only_observed_version_ids":sorted(a-b),
            "right_only_observed_version_ids":sorted(b-a),
            "limit_per_side":limit,"complete":left["complete"] and right["complete"],
            "comparison_semantics":"observed_dated_claim_versions_only",
            "identity_classification_asserted":False,"historical_change_asserted":False,
            "continuity_asserted":False,"causality_asserted":False,"knowledge_coverage":"not_assessed"}


@app.get("/api/v1/relations")
def relations(entity_id: UUID, direction: Literal["in","out","both"]="both", predicate: str | None=Query(None,max_length=64),
              release: UUID | None=None, after: UUID | None=None, limit: int=Query(50,ge=1,le=200),
              as_of: str | None=Query(None,max_length=32), start: str | None=Query(None,alias="from",max_length=32),
              end: str | None=Query(None,alias="to",max_length=32), certainty: Literal["any","possible","certain"]="any",
              max_depth: int=Query(1,ge=1,le=1)):
    bounds=time_range(as_of,start,end,certainty)
    with reader() as conn:
        rid,rows,cursor=query_claims(conn,release,after,limit,bounds,certainty,entity_id,direction,predicate)
    return {"release_id":str(rid),"claims":[decode_payload(r["raw"]) for r in rows],"next_after":cursor}


@app.get("/api/v1/map/features")
def map_features(bbox: str=Query(...,max_length=120), release: UUID | None=None, after: UUID | None=None,
                 limit: int=Query(50,ge=1,le=200), as_of: str | None=Query(None,max_length=32),
                 start: str | None=Query(None,alias="from",max_length=32),end: str | None=Query(None,alias="to",max_length=32),
                 certainty: Literal["any","possible","certain"]="any",
                 lens: Literal["location","sovereignty","administration","influence","claim","trade","distribution"] | None=None):
    bounds=time_range(as_of,start,end,certainty)
    with reader() as conn:
        rid,rows,cursor=query_claims(conn,release,after,limit,bounds,certainty,bbox=bbox,lens=lens)
    features=[]
    for row in rows:
        p=decode_payload(row["raw"])
        for g in row["matched"]:
            features.append({"type":"Feature","geometry":g["geometry"],"properties":{
                "claim_id":p["claim_id"],"version_id":p["version_id"],"subject_id":p["subject_id"],
                "predicate":p["predicate"],**({"object_id":p["object_id"]} if "object_id" in p else {"name":p["object_text"]}),"role":g["role"],
                "precision":g["precision"],**({"uncertainty_m":g["uncertainty_m"]} if "uncertainty_m" in g else {})}})
    return {"type":"FeatureCollection","release_id":str(rid),"features":features,"next_after":cursor}


@app.get("/api/v1/entities/{entity_id}/canonical")
def canonical_identity(entity_id: UUID, release: UUID):
    """Resolve only an explicitly published, currently visible identity pair."""
    with reader() as conn:
        rid=resolve_release(conn,release)
        row=conn.execute("""
            SELECT payload::text AS raw FROM public_read.release_claims
            WHERE release_id=%s AND payload->>'predicate'='CANONICAL_IDENTITY'
              AND (payload->>'subject_id'=%s OR payload->>'object_id'=%s)
        """,(rid,str(entity_id),str(entity_id))).fetchone()
        if row is None:
            if not conn.execute("SELECT 1 FROM public_read.entity_names WHERE release_id=%s AND entity_id=%s LIMIT 1",(rid,entity_id)).fetchone():
                raise HTTPException(404,"entity_not_found")
            return {"release_id":str(rid),"entity_id":str(entity_id),"canonical_id":str(entity_id),"link":None}
        link=decode_payload(row["raw"])
        return {"release_id":str(rid),"entity_id":str(entity_id),"canonical_id":link["object_id"],"link":link}


@app.get("/api/v1/entities/{entity_id}")
def entity_detail(entity_id: UUID, release: UUID | None=None, include_text_excerpts: bool=False, include_text_readings: bool=False):
    with reader() as conn:
        rid=resolve_release(conn,release)
        rows=conn.execute("""SELECT claim_id,version_id,name,lang,kind FROM public_read.entity_names
            WHERE release_id=%s AND entity_id=%s ORDER BY CASE lang WHEN 'ar' THEN 0 ELSE 1 END,version_id LIMIT 200""",(rid,entity_id)).fetchall()
        excerpts = []
        if include_text_excerpts and rows and rows[0]["kind"] in ("Work","Artifact","Manuscript"):
            excerpts = [decode_payload(r["raw"]) for r in conn.execute("""SELECT payload::text AS raw
                FROM public_read.release_claims WHERE release_id=%s
                AND payload->>'subject_id'=%s AND payload->>'predicate'='TEXT_EXCERPT'
                ORDER BY version_id LIMIT 11""", (rid,str(entity_id))).fetchall()]
        readings = []
        if include_text_readings and rows and rows[0]["kind"] == "Work":
            readings = [decode_payload(r["raw"]) for r in conn.execute("""SELECT payload::text AS raw
                FROM public_read.release_claims WHERE release_id=%s
                AND payload->>'subject_id'=%s AND payload->>'predicate'='TEXT_READING'
                ORDER BY version_id LIMIT 4""", (rid,str(entity_id))).fetchall()]
    if not rows:
        raise HTTPException(404,"entity_not_found")
    result={"release_id":str(rid),"entity_id":str(entity_id),"kind":rows[0]["kind"],
            "names":[{k:v for k,v in r.items() if k!="kind"} for r in rows]}
    if include_text_excerpts:
        result["text_excerpts"] = excerpts[:10]
        result["text_excerpts_truncated"] = len(excerpts)>10
    if include_text_readings:
        result["text_readings"] = readings[:3]
        result["text_readings_truncated"] = len(readings)>3
    return result


@app.get("/api/v1/search")
def search(q: str=Query(...,min_length=1,max_length=120),lang: Literal["ar","en","any"]="any",
           kind: str | None=Query(None,alias="type",max_length=40),release: UUID | None=None,
           after: UUID | None=None,limit: int=Query(50,ge=1,le=200),
           as_of: str | None=Query(None,max_length=32),start: str | None=Query(None,alias="from",max_length=32),
           end: str | None=Query(None,alias="to",max_length=32),certainty: Literal["any","possible","certain"]="any"):
    bounds=time_range(as_of,start,end,certainty)
    if after is not None and release is None:
        raise HTTPException(422,"pagination_requires_release")
    with reader() as conn:
        key=conn.execute("SELECT public_read.search_key(%s) AS key",(q,)).fetchone()["key"]
        if not key:
            raise HTTPException(422,"empty_search")
        rid=resolve_release(conn,release)
        filters=["release_id=%s","strpos(public_read.search_key(name),%s)>0"]
        args=[rid,key]
        if lang!="any":
            filters.append("lang=%s");args.append(lang)
        if kind is not None:
            filters.append("kind=%s");args.append(kind)
        if after is not None:
            filters.append("version_id>%s");args.append(after)
        if bounds is not None:
            filters.append("public_read.temporal_match(temporal,%s,%s)=ANY(%s::text[])")
            args.extend([*bounds,["possible","certain"] if certainty=="any" else [certainty]])
        rows=conn.execute("SELECT entity_id,claim_id,version_id,name,lang,kind FROM public_read.entity_names WHERE "+" AND ".join(filters)+" ORDER BY version_id LIMIT %s",[*args,limit+1]).fetchall()
    page=rows[:limit]
    return {"release_id":str(rid),"results":page,"next_after":str(page[-1]["version_id"]) if len(rows)>limit else None}


@app.get("/api/v1/articles")
def articles(release: UUID | None=None,q: str | None=Query(None,max_length=120),
             era: Literal["all","deep","ancient","islamic","states","modern"]="all",
             after: str | None=Query(None,max_length=120),limit: int | None=Query(None,ge=1,le=500),
             include_timeline: bool=False,include_periods: bool=False):
    if after is not None and release is None:
        raise HTTPException(422,"pagination_requires_release")
    effective_limit=500 if limit is None else limit
    with reader() as conn:
        rid=resolve_release(conn,release)
        filters=["release_id=%s"];args=[rid]
        if era!="all":
            filters.append("article->'eras' ? %s");args.append(era)
        if after is not None:
            filters.append("article->>'id'>%s");args.append(after)
        if q is not None:
            key=conn.execute("SELECT public_read.search_key(%s) AS key",(q,)).fetchone()["key"]
            if not key: raise HTTPException(422,"empty_search")
            filters.append("strpos(public_read.search_key(concat_ws(' ',article->>'title',article->>'subtitle',article->>'summary',article->>'keywords',article->>'sections')),%s)>0");args.append(key)
        rows=conn.execute("SELECT article FROM public_read.articles WHERE "+" AND ".join(filters)+" ORDER BY article->>'id' LIMIT %s",[*args,effective_limit+1]).fetchall()
    page=rows[:effective_limit]
    truncated=len(rows)>effective_limit
    next_after=page[-1]["article"]["id"] if truncated else None
    keys=("id","title","subtitle","category","art","eras","location","summary","short_name","heritage_status")
    result={"release_id":str(rid),"articles":[{k:r["article"][k] for k in keys if k in r["article"]} for r in page]}
    if limit is not None or after is not None or truncated:
        result["next_after"]=next_after
        result["truncated"]=truncated
    if include_timeline:
        from apps.api.article_timeline import article_milestones
        result["timeline"]=article_milestones([r["article"] for r in page])
    if include_periods:
        from apps.api.article_periods import article_periods
        result["periods"]=article_periods([r["article"] for r in page])
    return result


@app.get("/api/v1/h3/point")
def h3_point(lon: float=Query(...,ge=-180,le=180),lat: float=Query(...,ge=-90,le=90),
             resolution: int=Query(...,ge=0,le=15)):
    try:
        from pipelines.h3_foundation import point_cell, load_spec
        load_spec()
        return {"grid_version":"satac-h3-v1","cell_id":point_cell([lon,lat],resolution),
                "resolution":resolution}
    except (ImportError,OSError):
        raise HTTPException(503,"grid_unavailable") from None
    except ValueError:
        raise HTTPException(422,"invalid_point") from None


@app.get("/api/v1/h3/cells/{cell}/articles")
def h3_cell_articles(cell: str,release: UUID=Query(...),
                     era: Literal["all","deep","ancient","islamic","states","modern"]="all"):
    try:
        from pipelines.h3_foundation import valid_cell,cell_info,point_cell,load_spec
        load_spec()
        info=cell_info(valid_cell(cell),0)
    except (ImportError,OSError):
        raise HTTPException(503,"grid_unavailable") from None
    except ValueError:
        raise HTTPException(422,"invalid_h3_cell") from None
    with reader() as conn:
        rid=resolve_release(conn,release)
        filters=["release_id=%s"];args=[rid]
        if era!="all":
            filters.append("article->'eras' ? %s");args.append(era)
        rows=conn.execute("SELECT article FROM public_read.articles WHERE "+" AND ".join(filters)
                          +" ORDER BY article->>'id' LIMIT 501",args).fetchall()
        # Independent, release-scoped reference layers. Never infer dates from points.
        directory_rows=conn.execute("""SELECT entity_id,directory FROM public_read.directory
            WHERE release_id=%s ORDER BY entity_id LIMIT 2001""",(rid,)).fetchall()
        geology_rows=conn.execute("""SELECT geology FROM public_read.geology
            WHERE release_id=%s AND geology->>'type'='volcano'
            ORDER BY version_id LIMIT 501""",(rid,)).fetchall()
        geosite_rows=conn.execute("""SELECT topic FROM public_read.extended_topics
            WHERE release_id=%s AND topic->>'type'='geosite'
            ORDER BY version_id LIMIT 501""",(rid,)).fetchall()
    reference_points=[]
    def add_point(kind, ident, record):
        try:
            point=[record["lon"],record["lat"]]
            if point_cell(point,info["resolution"])!=cell:
                return
        except (KeyError,ValueError,TypeError):
            return
        name=record.get("name") or record.get("title")
        if not isinstance(name,str) or not name.strip():
            return
        reference_points.append({"kind":kind,"id":str(ident),"name":name,
                                 "location":point,"role":"reference_point_only"})
    for item in directory_rows[:2000]:
        d=item["directory"]
        add_point(d["collection"]+"_directory",item["entity_id"],d["record"])
    for item in geology_rows[:500]:
        d=item["geology"]["record"]
        add_point("volcano",d["id"],d)
    for item in geosite_rows[:500]:
        d=item["topic"]
        add_point("geosite",d["id"],d["record"])
    keys=("id","title","subtitle","category","art","eras","location","summary","short_name","heritage_status")
    articles=[]
    for r in rows[:500]:
        a=r["article"]
        try:
            match=point_cell(a.get("location"),info["resolution"])==cell
        except ValueError:
            match=False
        if match:
            articles.append({k:a[k] for k in keys if k in a})
    return {"release_id":str(rid),"grid_version":"satac-h3-v1","cell_id":cell,
            "resolution":info["resolution"],"area_km2":info["area_km2"],
            "area_model":info["area_model"],"center_lonlat":info["center_lonlat"],
            "articles":articles,"article_role":"reference_anchor_only",
            "reference_points":reference_points,"reference_points_role":"reference_point_only",
            "reference_points_truncated":len(directory_rows)>2000 or len(geology_rows)>500 or len(geosite_rows)>500,
            "truncated":len(rows)>500,"local_presence_asserted":False,
            "temporal_extent_asserted":False,"spatial_domain":"unclassified"}


@app.get("/api/v1/h3/cells/{cell}/neighborhood")
def h3_neighborhood(cell: str, release: UUID=Query(...),
                    era: Literal["all","deep","ancient","islamic","states","modern"]="all",
                    include_reference: bool=False):
    """Bounded one-ring plus direct center re-indexing at adjacent scales.
    Counts, when requested, describe only released article anchors, not coverage.
    """
    try:
        from pipelines.h3_foundation import valid_cell,cell_info,point_cell,load_spec
        load_spec()
        info=cell_info(valid_cell(cell),1)
    except (ImportError,OSError):
        raise HTTPException(503,"grid_unavailable") from None
    except ValueError:
        raise HTTPException(422,"invalid_h3_cell") from None
    if not H3_SLOTS.acquire(blocking=False):
        raise HTTPException(503,"grid_busy")
    try:
        resolution=info["resolution"]
        def summary(ident,kind):
            row=info if ident==cell else cell_info(ident,0)
            return {"cell_id":ident,"resolution":row["resolution"],"center_lonlat":row["center_lonlat"],
                    "area_km2":row["area_km2"],"pentagon":row["pentagon"],"relation":kind}
        cells=[summary(cell,"selected")]+[summary(n,"neighbor") for n in info["neighbor_ids"]]
        scales=[summary(point_cell(info["center_lonlat"],r),kind)
                for r,kind in ((resolution-1,"coarser_center"),(resolution+1,"finer_center")) if 0<=r<=15]
        with reader() as conn:
            rid=resolve_release(conn,release)
            rows=[]
            if include_reference:
                conditions=["release_id=%s"];args=[rid]
                if era!="all":
                    conditions.append("article->'eras' ? %s");args.append(era)
                rows=conn.execute("SELECT article FROM public_read.articles WHERE "+" AND ".join(conditions)
                    +" ORDER BY article->>'id' LIMIT 501",args).fetchall()
        if include_reference:
            by_cell={r["cell_id"]:{} for r in cells}
            for row in rows[:500]:
                article=row["article"]
                try:
                    ident=point_cell(article.get("location"),resolution)
                except ValueError:
                    continue
                if ident in by_cell:
                    category=article["category"]
                    counts=by_cell[ident]
                    counts[category]=counts.get(category,0)+1
            for row in cells:
                row["anchor_counts_by_category"]=by_cell[row["cell_id"]]
        return {"release_id":str(rid),"grid_version":"satac-h3-v1","cell_id":cell,
                "resolution":resolution,"era":era,"cells":cells,"scale_options":scales,
                "reference_included":include_reference,"scanned_articles":min(len(rows),500) if include_reference else None,
                "reference_truncated":len(rows)>500 if include_reference else None,
                "reference_role":"reference_anchor_only","scale_semantics":"direct_center_reindex_not_containment",
                "knowledge_coverage":"not_assessed","local_presence_asserted":False,"temporal_extent_asserted":False}
    finally:
        H3_SLOTS.release()


def _dated_point_page(conn, cell, info, release, after, limit, bounds, certainty, as_of, start, end):
    from pipelines.h3_foundation import point_cell,point_prefilter_bounds
    bbox=",".join(map(str,point_prefilter_bounds(info)))
    rid,rows,cursor=query_claims(conn,release,after,limit,bounds,certainty,bbox=bbox,lens="location")
    records=[]
    for row in rows:
        points=[]
        for g in row["matched"]:
            if g["geometry"]["type"]!="Point":
                continue
            point=g["geometry"]["coordinates"]
            try:
                match=point_cell(point,info["resolution"])==cell
            except ValueError:
                match=False
            if match:
                points.append({k:g[k] for k in ("geometry","role","precision","uncertainty_m") if k in g})
        if not points:
            continue
        p=decode_payload(row["raw"])
        record={k:p[k] for k in ("claim_id","version_id","subject_id","predicate","object_id",
            "object_text","scientific_note","temporal","references") if k in p}
        record["points"]=points
        records.append(record)
    return {"release_id":str(rid),"cell_id":cell,"resolution":info["resolution"],
            "as_of":as_of,"from":start,"to":end,"certainty":certainty,
            "role":"dated_claim_location_point","records":records,
            "scanned_candidates":len(rows),"next_after":cursor,"complete":cursor is None,
            "local_presence_asserted":False,"coverage":"location_points_only"}


@app.get("/api/v1/h3/cells/{cell}/dated-points")
def h3_dated_points(cell: str, release: UUID=Query(...), after: UUID | None=None,
                    limit: int=Query(50,ge=1,le=100),
                    as_of: str | None=Query(None,max_length=32),
                    start: str | None=Query(None,alias="from",max_length=32),
                    end: str | None=Query(None,alias="to",max_length=32),
                    certainty: Literal["any","possible","certain"]="any"):
    """Dated public claim versions with a location point assigned directly to H3.
    No inference from article anchors, entity name, logical hierarchy or nearby cells.
    The cursor pages spatial candidates; an empty page can have a continuation.
    """
    bounds=time_range(as_of,start,end,certainty)
    if bounds is None:
        raise HTTPException(422,"time_required")
    try:
        from pipelines.h3_foundation import valid_cell,cell_info,load_spec
        load_spec()
        info=cell_info(valid_cell(cell),0)
    except (ImportError,OSError):
        raise HTTPException(503,"grid_unavailable") from None
    except ValueError:
        raise HTTPException(422,"invalid_h3_cell") from None
    if not H3_SLOTS.acquire(blocking=False):
        raise HTTPException(503,"grid_busy")
    try:
        with reader() as conn:
            return _dated_point_page(conn,cell,info,release,after,limit,bounds,certainty,as_of,start,end)
    finally:
        H3_SLOTS.release()


@app.get("/api/v1/h3/cells/{cell}/dated-comparison")
def h3_dated_comparison(cell: str, release: UUID=Query(...),
                         compare_cell: str | None=Query(None,max_length=15),
                         compare_as_of: str | None=Query(None,max_length=32),
                         compare_from: str | None=Query(None,max_length=32),
                         compare_to: str | None=Query(None,max_length=32),
                         as_of: str | None=Query(None,max_length=32),
                         start: str | None=Query(None,alias="from",max_length=32),
                         end: str | None=Query(None,alias="to",max_length=32),
                         certainty: Literal["any","possible","certain"]="any",
                         limit: int=Query(25,ge=1,le=50),
                         compare_kind: Literal["points","extents"]="points"):
    """Compare bounded evidence pages, not historical presence or change.
    Both sides are read under the same repeatable-read public transaction.
    Exactly one comparison dimension changes.
    """
    bounds=time_range(as_of,start,end,certainty)
    if bounds is None:
        raise HTTPException(422,"time_required")
    alternate_time=any(v is not None for v in (compare_as_of,compare_from,compare_to))
    if (compare_cell is not None)==alternate_time:
        raise HTTPException(422,"one_comparison_dimension_required")
    if alternate_time:
        other=time_range(compare_as_of,compare_from,compare_to,certainty)
        if other is None or other==bounds:
            raise HTTPException(422,"distinct_time_required")
        target=cell
        second=(compare_as_of,compare_from,compare_to)
        mode="time"
    else:
        target=compare_cell
        if target==cell:
            raise HTTPException(422,"distinct_cell_required")
        other=bounds
        second=(as_of,start,end)
        mode="place"
    try:
        from pipelines.h3_foundation import valid_cell,cell_info,load_spec
        load_spec()
        left_info=cell_info(valid_cell(cell),0)
        right_info=cell_info(valid_cell(target),0)
    except (ImportError,OSError):
        raise HTTPException(503,"grid_unavailable") from None
    except ValueError:
        raise HTTPException(422,"invalid_h3_cell") from None
    if left_info["resolution"]!=right_info["resolution"]:
        raise HTTPException(422,"same_resolution_required")
    if not H3_SLOTS.acquire(blocking=False):
        raise HTTPException(503,"grid_busy")
    try:
        with reader() as conn:
            rid=resolve_release(conn,release)
            if compare_kind=="extents":
                from apps.api.h3_extents import regional_cell_polygon
                if regional_cell_polygon(left_info) is None or regional_cell_polygon(right_info) is None:
                    raise HTTPException(422,"extent_model_unsupported_cell")
            page=_dated_extent_page if compare_kind=="extents" else _dated_point_page
            left=page(conn,cell,left_info,rid,None,limit,bounds,certainty,as_of,start,end)
            right=page(conn,target,right_info,rid,None,limit,other,certainty,*second)
        shared=sorted({r["version_id"] for r in left["records"]}&{r["version_id"] for r in right["records"]})
        return {"release_id":str(rid),"mode":mode,"left":left,"right":right,
                "shared_observed_version_ids":shared,"candidate_limit_per_side":limit,
                "complete":left["complete"] and right["complete"],
                "comparison_semantics":"observed_extent_claim_versions_only" if compare_kind=="extents" else "observed_point_claim_versions_only",
                "evidence_kind":compare_kind,
                "historical_change_asserted":False,"local_presence_asserted":False}
    finally:
        H3_SLOTS.release()


def _dated_extent_page(conn, cell, info, release, after, limit, bounds, certainty, as_of, start, end):
    from apps.api.h3_extents import MODEL,regional_cell_polygon,match_extents
    polygon=regional_cell_polygon(info)
    rid=resolve_release(conn,release)
    if polygon is None:
        raise HTTPException(422,"extent_model_unsupported_cell")
    # No planar bbox prefilter: it could miss a great-circle edge.
    # Page dated public claim versions (not just matches) with bounded work.
    rid,rows,cursor=query_claims(conn,rid,after,limit,bounds,certainty,exclude_observations=True)
    payloads=[decode_payload(row["raw"]) for row in rows]
    owners=[];geometries=[]
    for i,p in enumerate(payloads):
        for g in p.get("geometries",[]) or []:
            owners.append(i);geometries.append(g)
    try:
        indices,skipped=match_extents(conn,polygon,geometries)
    except ValueError:
        raise HTTPException(503,"extent_page_budget_exceeded") from None
    records={}
    for i in indices:
        owner=owners[i];p=payloads[owner];g=geometries[i]
        if owner not in records:
            records[owner]={k:p[k] for k in ("claim_id","version_id","subject_id","predicate",
                "object_id","object_text","scientific_note","temporal","references") if k in p}
            records[owner]["extents"]=[]
        extent={k:g[k] for k in ("role","precision","uncertainty_m") if k in g}
        extent["geometry_type"]=g["geometry"]["type"]
        extent["spatial_match"]="intersects_including_boundary"
        records[owner]["extents"].append(extent)
    return {"release_id":str(rid),"cell_id":cell,"resolution":info["resolution"],
            "as_of":as_of,"from":start,"to":end,"certainty":certainty,
            "role":"dated_claim_reference_extent","geometry_model":MODEL,
            "records":list(records.values()),"scanned_candidates":len(rows),
            "unsupported_extents":skipped,"next_after":cursor,"complete":cursor is None,
            "local_presence_asserted":False,"coverage":"supported_regional_lines_and_areas_only"}


@app.get("/api/v1/h3/cells/{cell}/dated-extents")
def h3_dated_extents(cell: str, release: UUID=Query(...), after: UUID | None=None,
                     limit: int=Query(25,ge=1,le=50),
                     as_of: str | None=Query(None,max_length=32),
                     start: str | None=Query(None,alias="from",max_length=32),
                     end: str | None=Query(None,alias="to",max_length=32),
                     certainty: Literal["any","possible","certain"]="any"):
    """Optional regional spherical interpretation of dated public lines/areas."""
    bounds=time_range(as_of,start,end,certainty)
    if bounds is None:
        raise HTTPException(422,"time_required")
    try:
        from pipelines.h3_foundation import valid_cell,cell_info,load_spec
        load_spec()
        info=cell_info(valid_cell(cell),0)
    except (ImportError,OSError):
        raise HTTPException(503,"grid_unavailable") from None
    except ValueError:
        raise HTTPException(422,"invalid_h3_cell") from None
    if not H3_SLOTS.acquire(blocking=False):
        raise HTTPException(503,"grid_busy")
    try:
        with reader() as conn:
            return _dated_extent_page(conn,cell,info,release,after,limit,bounds,certainty,as_of,start,end)
    finally:
        H3_SLOTS.release()


@app.get("/api/v1/h3/cells/{cell}/natural-features")
def h3_natural_features(cell: str, release: UUID=Query(...),
                        limit: int=Query(100,ge=1,le=200),
                        after: UUID | None=None):
    """Release-visible GeoNames points only; direct H3 point assignment, no dates."""
    try:
        from pipelines.h3_foundation import valid_cell, cell_info, point_cell, load_spec, point_prefilter_bounds
        load_spec()
        info=cell_info(valid_cell(cell),0)
        west,south,east,north=point_prefilter_bounds(info)
    except (ImportError,OSError):
        raise HTTPException(503,"grid_unavailable") from None
    except ValueError:
        raise HTTPException(422,"invalid_h3_cell") from None
    # Only published, non-withheld references and geometry, never private source tables.
    # Scan bounded spatial candidates; direct point_cell remains authoritative.
    scan_limit=5000
    if not H3_SLOTS.acquire(blocking=False):
        raise HTTPException(503,"grid_busy")
    try:
        with reader() as conn:
            rid=resolve_release(conn,release)
            rows=conn.execute("""SELECT c.version_id,c.payload->>'subject_id' AS entity_id,
                c.payload->>'object_text' AS name,c.payload->>'language' AS language,
                c.payload->>'scientific_note' AS note,g->'geometry'->'coordinates' AS point,
                ref->>'locator' AS locator
                FROM public_read.release_claims c
                CROSS JOIN LATERAL (SELECT x AS g FROM jsonb_array_elements(coalesce(c.payload->'geometries','[]'::jsonb)) x
                    WHERE x->>'role'='location' AND x->'geometry'->>'type'='Point' LIMIT 1) geom
                CROSS JOIN LATERAL (SELECT x AS ref FROM jsonb_array_elements(coalesce(c.payload->'references','[]'::jsonb)) x
                    WHERE x->>'title' LIKE 'GeoNames — %%'
                    AND x->>'locator' ~ '^https://www[.]geonames[.]org/[0-9]+ [|]' LIMIT 1) source
                WHERE c.release_id=%s AND c.payload->>'predicate'='NAME'
                  AND (%s::uuid IS NULL OR c.version_id>%s::uuid)
                  AND (g->'geometry'->'coordinates'->>0)::double precision BETWEEN %s AND %s
                  AND (g->'geometry'->'coordinates'->>1)::double precision BETWEEN %s AND %s
                ORDER BY c.version_id LIMIT %s""",(rid,after,after,west,east,south,north,scan_limit+1)).fetchall()
        points=[]
        scanned=0
        cursor=None
        for row in rows[:scan_limit]:
            scanned+=1
            cursor=str(row["version_id"])
            try:
                match=point_cell(row["point"],info["resolution"])==cell
            except ValueError:
                match=False
            if not match:
                continue
            points.append({"version_id":cursor,"entity_id":row["entity_id"],"name":row["name"],
                "language":row["language"],"scientific_note":row["note"],"location":row["point"],
                "source_url":row["locator"].split(" | ",1)[0],"role":"reference_point_only"})
            if len(points)>=limit:
                break
        more=scanned<len(rows)
        return {"release_id":str(rid),"cell_id":cell,"resolution":info["resolution"],
                "points":points,"scanned_source_points":scanned,"next_after":cursor if more else None,
                "candidate_prefilter":"conservative_spherical_cap_bbox",
                "complete":not more,"role":"reference_point_only","temporal_extent_asserted":False}
    finally:
        H3_SLOTS.release()


# Bounded editorial associations from recorded D14 and D15 NAME claims and exact sections.
# These are navigation references, not knowledge claims or a publication prerequisite.
# The hashes are checked against the recorded research in the disposable D14 regression.
_ARTICLE_ENTITY_CONTEXTS = {
    "sheybarah_stromatolites": (
        ("sheybarah-vahrenkamp-2024-field-observation", "Concept", "6cf4621b3db874527af36840587516267be08921f0e203a69d98ceda2c5f9cc7", "السياق", "521252de9e32a84d57e9714d6dffd17350021e4fdc77e1f409d9d67e6f2cc641"),
        ("sheybarah-landing-bowser-2025-fabric-comment", "Concept", "40fe081b8b94a05e6c91b44453eb47d847723c0ce9034d22a5427eaa1270b09c", "البنية", "05f985a0631e0946458e7941827fe345ec3d9b53777bad70ef68cc1923a52962"),
        ("sheybarah-paul-2021-regional-precedent", "Concept", "598d61ca4b22d0734ad3e7212b0761d9f332ba79f2a69f86c2b4a2ef1e01faaf", "الدلالة", "e2f8d42c7e36f284be217b28416c880fca9a93d120dc6e9e97cce1d35bccbc42"),
    ),
    "raised_coral_terraces": (
        ("coral-age-manaa-2016-pooled", "Concept", "b69120e95c713bc47da2e4cab682899339837df68f4f881ab47760130acefb76", "التأريخ", "fca5d148b0f432cbc60276423d42f755e87380fc75fa3bf03c80a1f07a3602e6"),
        ("coral-age-pangaea-871477-haql-02", "Concept", "1b8c15dfefc08c3523773e4fa61a37b3ab214418275b64364ce8f4f5ae19b8da", "التأريخ", "fca5d148b0f432cbc60276423d42f755e87380fc75fa3bf03c80a1f07a3602e6"),
        ("coral-age-pangaea-871477-duba-03", "Concept", "718dc6499e38deecb0b93b829ce2f85f33bf1ccbd5da247043905a2d420f2e76", "التأريخ", "fca5d148b0f432cbc60276423d42f755e87380fc75fa3bf03c80a1f07a3602e6"),
    ),
    "al_wajh_carbonate_lagoon": (
        ("sampling-pangaea-940746-al-wajh-1", "Event", "8db8d0ad0b7168615d11a5c99f0bec97d19a2d35a8f06309c70b75baaf6db118", "المنهج", "f02864149b6b85e2d2f73426a8dede5ba73816c5ef7db7efb55963b639c5f282"),
        ("sampling-pangaea-940746-al-wajh-2", "Event", "051b717b56af57e7fe3c7a540b2d488efd919c884aaaf1bcdf2b2c30f200c603", "المنهج", "f02864149b6b85e2d2f73426a8dede5ba73816c5ef7db7efb55963b639c5f282"),
        ("sampling-pangaea-940746-al-wajh-3", "Event", "e67523b3d8655515d8c82cbf2b81d65e00ae2078ef675f178b41caba1b07c368", "المنهج", "f02864149b6b85e2d2f73426a8dede5ba73816c5ef7db7efb55963b639c5f282"),
    ),
    "hajr_yamama": (
        ("asha-maymun", "Person", "ed75996b20dad799ed75ef6b0c6d7c4312ec0c4b8078422b49745ac93e169551", "الأعشى ومعلقة ودّع هريرة", "6bbbb2be2dcdf5d1592caf6d4c4c3d4d2119c97df5893cbcb0e28801c07779f7"),
        ("asha-waddi-hurayra", "Work", "b0efd88ade02e27047dd1c5eaa6525f77788b57478215cc4814f1c7c62a6b747", "الأعشى ومعلقة ودّع هريرة", "6bbbb2be2dcdf5d1592caf6d4c4c3d4d2119c97df5893cbcb0e28801c07779f7"),
    ),
    "region_najran": (
        ("abraha", "Person", "6365d88fe6d45fc1dbdd8c6755b527ec2e8910affb1f1289c038e9c143878da8", "أبرهة وشاهد مريغان Ry 506", "db75364d3fd36ee0dad805d1f65015c4a3406c73300fc4a2d5f02f2462e5e5dc"),
        ("murayghan-ry506", "Artifact", "9ea26d4ea7e7a8eb062c518172ff86dcc514d06a177de597e2f7eb9b53f49bb8", "تمييز الشواهد النقشية", "2d242d0f8c5f05cb4ce15ba38d424f953ab42f739819c825b7c526bf07174764"),
    ),
    "early_arabic_writing": (
        ("jazm-script", "Concept", "c69ddd6fd003cd91b9ea332d0360d8a233754b738f4679a671e7cd68b436da0b", "خط الجزم والتصنيف النقشي", "3b3b799d974a6f1e8cbaa840cde8b473369a2ff219a21b430b78ae8b069f6fc0"),
    ),
    "qasim_formation_ordinal": (
        ("skolithos-ichnofacies", "Concept", "caee16705f1859d16c6ff767acb731dcdb9f3502a1dcd148ef9f85635d36cee7", "آثار الكائنات وتفسير بيئات الترسيب", "c5b9a59b0937b8242a36599cc723c79566f969caa794c2459d51ecbb1485d499"),
        ("cruziana-ichnofacies", "Concept", "f8156cb12e887bb30b9f29d8faab1b278328e617b51f04cf946f649cf016b51f", "آثار الكائنات وتفسير بيئات الترسيب", "c5b9a59b0937b8242a36599cc723c79566f969caa794c2459d51ecbb1485d499"),
        ("zoophycos-ichnofacies", "Concept", "83b8d0d3b377801c1033083963c4e13745fa336ea324979f126ccc77f6469336", "آثار الكائنات وتفسير بيئات الترسيب", "c5b9a59b0937b8242a36599cc723c79566f969caa794c2459d51ecbb1485d499"),
        ("rock-unit-qasim", "RockUnit", "2b98a80a8cf85bb0ff4dc050a1cad64cd78ffeab572c00bc4fd53189e3e9c643", "آثار الكائنات وتفسير بيئات الترسيب", "c5b9a59b0937b8242a36599cc723c79566f969caa794c2459d51ecbb1485d499"),
        ("geologic-age-middle-upper-ordovician", "Concept", "6d49eba4632a0f71f4295ffbc28e9cb954fe0d69a9a7bbad4f562cbc2b177396", "آثار الكائنات وتفسير بيئات الترسيب", "c5b9a59b0937b8242a36599cc723c79566f969caa794c2459d51ecbb1485d499"),
    ),
    "al_falah_schools": (
        ("al-falah-schools", "Institution", "6958f71ad246b604622e79de4e50862545abb3d00cd5051a6d920e2ccea31355", "التأسيس واستمرار المؤسسة الوقفية", "e0fd5b3f1d28b0ef4806edc9db323e3bc5f1940a2765ac02cb62bd436c85f6a9"),
    ),
    "falconry_heritage": (
        ("saudi-falcons-club", "Institution", "4e374e69f192637ec4c735418ddf7da9d30cb0de11ad2d52b8977e97090ae361", "المؤسسات وانتقال الخبرة بين الأجيال", "90c09356047241c2dc488127892407353b14a8017d5c845b36b27dd6dfab64ac"),
    ),
    "hejaz_waqf_libraries": (
        ("mahmudiyah-library", "Institution", "29d180cb688cb8e8a5f6355685b507e2a9393e7302f05aa90caef596dfe7bf94", "المكتبة المحمودية وانتقال المؤلفات", "5b599f31e92d9fa67aebde6a5f6fbf1ecba88b13401db78f769a1a658fee12c1"),
        ("al-bakri-andalusi", "Person", "4d8b5e76e1c7e8e03d7fc3395a86263fb9d9fb5f0c86fc4cbe91824e283f4dce", "المكتبة المحمودية وانتقال المؤلفات", "5b599f31e92d9fa67aebde6a5f6fbf1ecba88b13401db78f769a1a658fee12c1"),
        ("bakri-mujam-mastajam", "Work", "bb87d43c1b7bc9cba2f1fc371ad195da572e61da24d5468be09cd0e773e8a74e", "المكتبة المحمودية وانتقال المؤلفات", "5b599f31e92d9fa67aebde6a5f6fbf1ecba88b13401db78f769a1a658fee12c1"),
        ("bakri-mujam-mahmudiyah-669ah", "Manuscript", "042da39e5e272483bbae1f81f212960c1c020e6e2f4a7ba89d0c54b8495b6c44", "المكتبة المحمودية وانتقال المؤلفات", "5b599f31e92d9fa67aebde6a5f6fbf1ecba88b13401db78f769a1a658fee12c1"),
        ("al-firuzabadi", "Person", "35471e6c713630f3d5b785958bc9b512c94207d3182dd1460a194beffcb83fe6", "المكتبة المحمودية وانتقال المؤلفات", "5b599f31e92d9fa67aebde6a5f6fbf1ecba88b13401db78f769a1a658fee12c1"),
        ("firuzabadi-qamus", "Work", "e502b164d2078b688ed9b36cf64670b6ab284c4a0b8b0bbad71eac1b30e0df6b", "المكتبة المحمودية وانتقال المؤلفات", "5b599f31e92d9fa67aebde6a5f6fbf1ecba88b13401db78f769a1a658fee12c1"),
        ("qamus-mahmudiyah-1016ah", "Manuscript", "c558ff1b1110719f6cf640a497d16f931ade7ce9f0eeba1b8c20bba4b455ecb6", "المكتبة المحمودية وانتقال المؤلفات", "5b599f31e92d9fa67aebde6a5f6fbf1ecba88b13401db78f769a1a658fee12c1"),
    ),
    "farasan_biosphere": (
        ("seagrass-meadows", "Concept", "fd30f5277df9a4790a346296d1526bfa1327310c20fccfb0e9ac83d7b4225c43", "تكامل الموائل الساحلية والبرية", "0a7e4ab111d9647e7643bec0d8effaac25956a56048bcb5eee8313dcb5a03e8a"),
        ("mangrove-habitats", "Concept", "1ad389622e5d62b59e84804ff07a8e5f25e004f452875422e4c472839488735c", "تكامل الموائل الساحلية والبرية", "0a7e4ab111d9647e7643bec0d8effaac25956a56048bcb5eee8313dcb5a03e8a"),
        ("coral-reef-habitats", "Concept", "d2eb675380e46b28340d75fe41608f5705ad5f105552bd89d9ae42ff68eefdc5", "تكامل الموائل الساحلية والبرية", "0a7e4ab111d9647e7643bec0d8effaac25956a56048bcb5eee8313dcb5a03e8a"),
        ("wetland-international-designation", "Concept", "5f00ca98d890d9bcee3feebe2b1337e24bb783660a2b5fecd520f5ec7a7482d9", "فرسان واتفاقية الأراضي الرطبة", "1e3bf5793a235951f3d8160a7d8ab9e238031a652593fd29399f384b023f8c02"),
    ),
    "arabian_wolf_genetics": (
        ("mitochondrial-genetic-markers", "Concept", "4008f6d1ef559aa79fa015943c75ed06f8b48581c3c310ba15be5f532561fa99", "التنوع الوراثي وحدود الاستدلال", "8d7cc8644f0e791a690f62d90f0752a112974dbb5c324c370e799a3a404c9518"),
        ("field-wildlife-monitoring", "Concept", "43b91c86105ac028dbd704016fd00662fc14d4f2f1e7067fbc9ab080cbb7340e", "الرصد الميداني وأولويات الحفظ", "67a43328fdc6a9240a97e51e9ac57ceb3d9d3b4f4cbe831fb226d51d08540abb"),
        ("taxon-canis-lupus-arabs", "Taxon", "9848bdb5e2fcea7be325eab2ff853b3e9343e361d3b1a99095462a34e6541c93", "الرصد الميداني وأولويات الحفظ", "67a43328fdc6a9240a97e51e9ac57ceb3d9d3b4f4cbe831fb226d51d08540abb"),
        ("taxon-canis-lupus", "Taxon", "8df88773002d12dabdf02f15ec84f639e5115e2671abfb03e338adee8b9e3893", "التنوع الوراثي وحدود الاستدلال", "8d7cc8644f0e791a690f62d90f0752a112974dbb5c324c370e799a3a404c9518"),
    ),
    "arabian_oryx": (
        ("taxon-oryx-leucoryx", "Taxon", "efa5a81eabc16f8a80c135e0529a81e9d2a5174f700b1d07929d35aaa814136a", "العودة إلى الموطن", "7b676efc375fa93430fab1d79cd5a41526b42bf2b4b5aa6748db72761c3bd5ac"),
    ),
    "marine_turtles": (
        ("taxon-chelonia-mydas", "Taxon", "2e49512e2a25ee4d97ff5886146c4270630b52fd139a7fe81b272818e59b5683", "المسح العلمي", "bf9c4b9bc703bedcfb1ced2cfb27e95e68f5a2107bec9357bb2c87159f740806"),
    ),
    "juniper_dieback": (
        ("taxon-juniperus-procera", "Taxon", "21ad9806714e78b40362299c53f8fabe545393f4e61493a2ffd12a857b100ced", "التفاوت بين مواقع الرصد", "32cdfbccf69e0eb74eff11fb55126a029e8f445efaf107d313b52c5a98391878"),
    ),
    "hanadir_microfossils": (
        ("organic-walled-microfossils", "Concept", "aa04bb93ecead6c1fea9090deb9dd985d6ba50a8372220528606db729d8cde2c", "المنهج", "ad417e764380ac1873258c3172749ceef0bbfe0463ffd69b7918bb1b8856785a"),
        ("acritarchs", "Concept", "b39b53c54135ab3f9b0772fcd26a20436ce58efbbfc3b5e63ffb0dd3f98cd22a", "المنهج", "ad417e764380ac1873258c3172749ceef0bbfe0463ffd69b7918bb1b8856785a"),
        ("chitinozoans", "Concept", "a95cc92d88836aeb38ffed5438ce9974b3210abee1efe812639a076dd513a892", "المنهج", "ad417e764380ac1873258c3172749ceef0bbfe0463ffd69b7918bb1b8856785a"),
        ("rock-unit-saq", "RockUnit", "887cbdbaa042830de8bc8067ed8ce75d4dcac9167da6eb83e86c7837936a8788", "المنهج", "ad417e764380ac1873258c3172749ceef0bbfe0463ffd69b7918bb1b8856785a"),
        ("rock-unit-hanadir-member", "RockUnit", "1d379ec425bc49028a9364c6c40340ba9f35ec9d5b857389ee2f08e021224842", "المنهج", "ad417e764380ac1873258c3172749ceef0bbfe0463ffd69b7918bb1b8856785a"),
        ("geologic-age-darriwilian", "Concept", "a7aa7b67b2c42d8d0d9fde6704f715f82ac0075a76333d991cec57799d946dc7", "المنهج", "ad417e764380ac1873258c3172749ceef0bbfe0463ffd69b7918bb1b8856785a"),
    ),
    "jurassic_tuwaiq_fossils": (
        ("marine-lagoon-paleoenvironment", "Concept", "37c9b9e8c54fe944bd59cc3c5952def00b2df7c88867a5a06e8e1d2aeb75aae9", "تعاقب البيئات البحرية في الصخور", "4249867cdf5572be4ef6f53e9b94d683bb3da05cca181948483a1a7333a3b4d4"),
        ("open-marine-shelf-paleoenvironment", "Concept", "de1b0e08031a32eb783bb843e2888de699306a146efa71b5885c50f3fae1c895", "تعاقب البيئات البحرية في الصخور", "4249867cdf5572be4ef6f53e9b94d683bb3da05cca181948483a1a7333a3b4d4"),
        ("rock-unit-tuwaiq-limestone", "RockUnit", "2d3b2840c0b852218194b480da07148ac6a36c4f868834befa48f604c64885d0", "تعاقب البيئات البحرية في الصخور", "4249867cdf5572be4ef6f53e9b94d683bb3da05cca181948483a1a7333a3b4d4"),
        ("geologic-age-callovian", "Concept", "ce5f3e3e64b04252556b22d826be3d9e13052fa8656a0d597eb9716eb6782750", "تعاقب البيئات البحرية في الصخور", "4249867cdf5572be4ef6f53e9b94d683bb3da05cca181948483a1a7333a3b4d4"),
    ),
    "un": (
        ("san-francisco-conference-1945", "Event", "8e2d2deffd2347dbdb1c09789cedf8706310919d966e38d6513f02a802d892b6", "دبلوماسية عابرة للقارات", "75e9a993dd0862e40d31c0bb2136a93e94d7e588b181e0953cdfc355edbc2108"),
        ("saudi-delegation-san-francisco-1945", "Community", "f36072f530d0fd6b4cfaba59362484e1263801d0046926193b0e54a4edf9df6f", "دبلوماسية عابرة للقارات", "75e9a993dd0862e40d31c0bb2136a93e94d7e588b181e0953cdfc355edbc2108"),
        ("un-charter-1945", "Work", "faf8675cca7cc2cb2556f16fcb9ba91bc3fbe6639fd30f107cd3220165660f44", "دبلوماسية عابرة للقارات", "75e9a993dd0862e40d31c0bb2136a93e94d7e588b181e0953cdfc355edbc2108"),
        ("frus-yalta-draft-469", "Work", "46ec1bcb7687f0bcbba57aa5dc6ce0766093d3606774b57c27502bef5f31e531", "دبلوماسية عابرة للقارات", "75e9a993dd0862e40d31c0bb2136a93e94d7e588b181e0953cdfc355edbc2108"),
    ),
    "zub": (
        ("darb-zubaydah-historical-route", "Route", "86caa3b8b61575158f496437d21c81b8d2285203511390424c2f248f52763faf", "طريق عابر للأقاليم", "2996925320859ed6523a5cb43b9ddbce330e9b4d760d08f605a420f1dc7689b7"),
        ("darb-zubaydah-saudi-tentative-file-2022", "Work", "9646f3ea24d7ceaa52c19e595c9bf2b0e0a657ed0ebb1a178d077c5118a0006c", "الطريق بوصفه تراثًا", "e9160d5a99b61b8c05bb0aca2bb3f7cf818c83446d0064ad7122c16f0257cb02"),
        ("darb-zubaydah-iraqi-tentative-file-2022", "Work", "27b1e55cd35897d4fdb7b3e42cddcab3d68dfd25b34f2dbdd39762890936c54b", "الطريق بوصفه تراثًا", "e9160d5a99b61b8c05bb0aca2bb3f7cf818c83446d0064ad7122c16f0257cb02"),
        ("pilgrimage-intermediate-stations", "Concept", "837b66cdacab3b32fc7b2977918660d7846d1ce930ab958ed96e27c60352b3cb", "الطريق بوصفه تراثًا", "e9160d5a99b61b8c05bb0aca2bb3f7cf818c83446d0064ad7122c16f0257cb02"),
        ("pilgrimage-road-markers", "Concept", "b566e1bb8318fb6b114ba0628ee7a88f71242d8bda7155963d3182b0c590743b", "الطريق بوصفه تراثًا", "e9160d5a99b61b8c05bb0aca2bb3f7cf818c83446d0064ad7122c16f0257cb02"),
    ),
    "rabadhah_station": (
        ("rabadhah-domestic-water-storage", "Concept", "5da7c1b629e64ad88d817266fcaeb64291cb1083c2f1a63e647765de72568964", "العمران", "496588f0d56941327ce1c685b587461c8fe43a933be503ac5acfd97d689a98fe"),
        ("rabadhah-fortified-residential-quarters", "Concept", "a9adf617d2ca0a3c30f0ba0e8cb1f5d2f8ab4a15dfce512974a0412d223017b6", "العمران", "496588f0d56941327ce1c685b587461c8fe43a933be503ac5acfd97d689a98fe"),
    ),
    "fayd_station": (
        ("fayd-return-provision-storage", "Concept", "1716c1830e12a2eece09332e9e067a3bb2f8a8e2ee6fde19643c3757ab618078", "المحطة والمدينة", "a59acbc5a1242a8c9fd0f36e770f627bc4c0d5035c5979cb493868ffd38aa491"),
    ),
    "naqira_station": (
        ("naqira-copper-extraction", "Concept", "15c89352ba5510cc4c596556c17ed632c4f296a6a767dd5bcd5415e2b2307e28", "المعدن", "9b65a269377d61cd7844ae75e64293e3daa02b61fbf1f67885193759758ec4c9"),
    ),
    "jeddah": (
        ("jeddah-roshan-tower-houses", "Concept", "9e479e6d3c18409652a30b019d2b667e902a5859a8af3892124da78e2b954445", "الروشان والبحر", "188272a9b26888530d3b1f35076188ed40a06d4951f7a0dad478a1020e83c846"),
        ("jeddah-pilgrim-wakala-lodging", "Concept", "1a049d10b7d854fd3e021c36a93f1647cb13e9b58499ed9013a3e00ad80b2a3b", "ميناء الحجاج", "1c8bc8f951a96114933a3bc452fab3aea7ceb74e5269c106e7742129e30028db"),
        ("jeddah-zemzem-steamship-1935", "Artifact", "1d6ca257c814ce823c43cba9be411bb05829fe24704e5b981e6425f10204a536", "ميناء الحجاج", "1c8bc8f951a96114933a3bc452fab3aea7ceb74e5269c106e7742129e30028db"),
        ("jeddah-kawsar-steamship-1935", "Artifact", "ba6fa0e2228f290026661fcd3392d88550edaf1d07f2994e25c202f2286a8494", "ميناء الحجاج", "1c8bc8f951a96114933a3bc452fab3aea7ceb74e5269c106e7742129e30028db"),
    ),
    "africa": (
        ("jeddah-african-asian-pilgrim-commerce", "Concept", "9703005ff497bb3df1209ef89f46704e77af5f471a40bfb10da4a4150d4502c9", "التجارة المصاحبة للحج", "4648cc2adc3db8ed5072ef73e05b41247c8bb76b4b599468ba880552cda671e6"),
    ),
    "ocean": (
        ("jeddah-steam-navigation-suez", "Concept", "402da01d19d4157bf16bb151d26a32a11e309bef2327a4511d3ebeb49d9e073f", "من القرن التاسع عشر", "cac16d41ec5719523272a0742c03421e252716197ad685bb6efca2fd9fa9a98e"),
        ("red-sea-suez-jeddah-chart-1836", "Work", "e47fb16d4aa842c08492f9840c84299a4d106aa82abf086c3e332f29cfca17dd", "من القرن التاسع عشر", "cac16d41ec5719523272a0742c03421e252716197ad685bb6efca2fd9fa9a98e"),
        ("umluj-merchant-wreck-2015", "Artifact", "48d1e113f2270f0e59fb2784fe3a655ccb30df73511e6018ffa050703837d193", "تبادل في الاتجاهين", "dd0a6e968c94148802e5888481b48b5657bd0b5ecb293383cde843ef5f4761d2"),
        ("umluj-hull-structural-elements", "Concept", "d594f8abd7c993f3966706c39c98c49d665f0d0de20649e8ff897cce780564e2", "تبادل في الاتجاهين", "dd0a6e968c94148802e5888481b48b5657bd0b5ecb293383cde843ef5f4761d2"),
        ("umluj-chinese-porcelain-cargo", "Concept", "55b1eda7655f2c18fb17c57da7aa669ff59faa29ad6c551eddfd0d541d2b7bb3", "تبادل في الاتجاهين", "dd0a6e968c94148802e5888481b48b5657bd0b5ecb293383cde843ef5f4761d2"),
        ("hijaz-roman-amphora-wreck-survey-2012", "Artifact", "4ccdbdc25d6e578314d1266a052efd34275e42660c1158b0eb89a1a6adad71f3", "تبادل في الاتجاهين", "dd0a6e968c94148802e5888481b48b5657bd0b5ecb293383cde843ef5f4761d2"),
    ),
    "java": (
        ("jeddah-java-india-scholarly-exchange", "Concept", "9925f9d6cbf791649a0e08a9efe14a5920bd14a6122732716ed34402555a38c9", "اللقاء في جدة", "4a0114a3e763f3650b967914b9db1e20e5fb44dac4124a4b0f6ff72e233264fe"),
    ),
    "ibn_majid_navigation": (
        ("ibn-majid-bab-jeddah-coastal-poem", "Work", "fde018edc3a5c3e656200ac87acc62b15a39fdcb795a2ceec4e7f40caddff272", "المصدر", "af7ef8f6e2ec8dd9f2814970eb2506237be1104b6043107445ef1fe2d57450e3"),
        ("bodleian-selden-superius-24", "Manuscript", "7b3acdff87d52b0bbf5828afb14210c60ca28d490a245d392c6c8a905c669b69", "المصدر", "af7ef8f6e2ec8dd9f2814970eb2506237be1104b6043107445ef1fe2d57450e3"),
    ),
    "aynuna_leuke_kome": (
        ("aynuna-lower-commercial-complex", "Place", "2a89f826dd366a1115643e6f0bfbd56a9ec2f5779c350a4d024eeda0572724a2", "القرائن", "a847c00260cf09b0897ab46653edb0d3fe2a79ce55e7703b0c992af35c830180"),
        ("aynuna-upper-settlement", "Place", "5ce36a21601e86cbad8a32fd5a84e91829bfdb777f6149069adf2c4f5a4c0210", "القرائن", "a847c00260cf09b0897ab46653edb0d3fe2a79ce55e7703b0c992af35c830180"),
    ),
    "jeddah_market_streets": (
        ("jeddah-yemeni-coffee-distribution", "Concept", "599c17ee0ab8e4ba08c58ff8faab0c2680d84926efc3938140dd6f5c1ab1502d", "الوظيفة", "780af0db8b78ad19031ce86376b4fb79555e7384fba2ec6b2908f1bf148e61a4"),
        ("jeddah-mocha-indian-goods-redistribution", "Concept", "58ecbcff0b3304beb175f47313be73b31f31dfaff3e10e8d8084c4a6913df603", "الوظيفة", "780af0db8b78ad19031ce86376b4fb79555e7384fba2ec6b2908f1bf148e61a4"),
    ),
    "gulf_pearling": (
        ("qatif-pearls-export-handbook-1917", "Concept", "83fad4c57d743f93699d7631146ea3211f98a72edf4011f66bdc9368f79c0363", "السوق", "619baaa2082b10e41fcf4c51e53972cde5a016064ea7527266d1eaa4aa78384f"),
    ),
    "faw_intercultural_landscape": (
        ("faw-limestone-censer-24-f-10", "Artifact", "3e171770e79087f1b808199f5fe60f2490462f2aa93ccee1fd3f482bac66774b", "التبادل", "f4d3bbde902fb3be813d271c5d767e428a82e1ff02462d08c89a7084a0901b4a"),
    ),
    "sirrayn_harbour": (
        ("sirrayn-northern-song-jar-fragment-2025", "Artifact", "7cd388d05706d29827bb1b45aed3f9aec7a40763353659c9b293ca16d0c56809", "الميناء والداخل", "b312eb7aa2baf402ae346b4bc766dd4b03cd7ef5809e9862db0b880f6a8975e0"),
    ),
    "darin_port": (
        ("darin-harbour-dues-1882", "Concept", "34e1bfdfdfe7bbdb4046e1d1513c562b3252017f3b0a050396b1cec1c679d3ca", "السلع والأسواق", "4c290b73876f8660030b1710005d26e304015e6c3e15052db31e48859abf8f38"),
        ("qatif-export-date-tax-dispute", "Concept", "560c1c20cda4014d1d8b0540ef5ed171c47edce8af23dc2faaf412142ef7cd4a", "السلع والأسواق", "4c290b73876f8660030b1710005d26e304015e6c3e15052db31e48859abf8f38"),
    ),
    "jeddah_chamber_history": (
        ("jeddah-chamber-commerce", "Institution", "9367a20e060b134a2a5097a34fc8172b0727a5515e340335ae19973726c89367", "الوظيفة", "b788821cbb0b914b4a9d71a9095a7850af671d8496c5134c35d5ba56fca83f29"),
        ("jeddah-chamber-al-tijara-periodical", "Work", "dd87a3075030b991917f6a2d93f56c2a791f9053ac9683db4e008b9c9166a89d", "السياق", "b73b89ac2ec7eb64281f42afad0362c25c7a95a48a2229a1057b5bcf13351f99"),
    ),
    "saudi_currency": (
        ("sama-pilgrim-receipt-ten-riyals-1372", "Concept", "c4b5b0bd4d78e9ed61b97e180e1530ca89fc37514c6b9c0bc633b30b299762d7", "إيصالات الحجاج", "c3f4534abd59c74b5163a0182b8a5825494e6a7fdeac9589ddf452993cd8c162"),
    ),
    "ahsa": (
        ("ahsa-qaysariyah-kabank-shop-design", "Concept", "209674843ede8d85ca14651bc2125b11fd626b6d2b955eb0b6a66f0bb212fed9", "الهفوف والتجارة", "975b70c27b51e4c606bd13bf867f04ee88e843ec59e831031fefc08adeee10aa"),
        ("ahsa-weekly-market-distribution", "Concept", "490c833714c10d417d8538cf84a9ae5b15129f78501210f50e13e78fd2ec13ad", "الهفوف والتجارة", "975b70c27b51e4c606bd13bf867f04ee88e843ec59e831031fefc08adeee10aa"),
    ),
    "alula_old_town": (
        ("alula-oasis-qanat-irrigation", "Concept", "179d1cfce1ceea295c0172fc66d5e75822ea9d7ea1c36ba45d2646fd0f5bb015", "الواحة والمدينة", "2f1d79afa8683fd8acecb506adbea7b36da84fcec8f635e792d182e6edeca7be"),
        ("alula-tantora-water-allocation", "Concept", "feda0fe5fdcf96d2f90b7e0b1d7068c59217e7f961c111634173f7e8bfed170e", "الواحة والمدينة", "2f1d79afa8683fd8acecb506adbea7b36da84fcec8f635e792d182e6edeca7be"),
    ),
    "baljurashi_local": (
        ("baljurashi-saturday-market-regional-exchange", "Concept", "d8d4e546e21bf3ff45175ae0890ea209236adef3485ef6ed4299affa4c53665a", "السوق", "2feb2805dcc7613f6e07892656220a44cdc613212c36618c5fa7c786f71d6f61"),
    ),
    "dam_bint": (
        ("bint-dam-field-water-channels", "Concept", "1045401a3554df11d5ed7dfe09fb37661dc4ee92ee132ae30ba9df31c73f28e2", "الري", "0a318f18a3466d3c63c25bbd094fb497a14af04bc97871d893c425e2cdc23dc8"),
    ),
    "dam_hasid": (
        ("hasid-twin-dam-retention-system", "Concept", "843ec0d0074be304669d10d968b0915b0e6f33a2f24026d3716b08f093234c30", "استمرارية الهندسة", "a0e0596ce5799fffc99517367ca3cc9ac63608fd8f5f3992b5c3d0cf1c5b4c07"),
    ),
    "dam_aqrab": (
        ("aqrab-dam-dry-stone-central-channel", "Concept", "da6a3d64d0654846448e619b2f359cb88fc7586172b90381862c7c38b00192c0", "تقنيات البناء", "1a3e674a72dcf5bc7ea6de943b481a9d482e8fa9b60eac29bc531e1276c3b12d"),
    ),
    "hegra_wells": (
        ("hegra-rock-cut-agricultural-wells", "Concept", "8eb5b7d7984bf0fa13a4cb8d87d6b434d4abd44cc40a77d23e1d466a9bebffaa", "المشهد", "c1cdab7d10fe0c82f18e9c6119ae54c285ef1a64fb2f0be1f0427b0b3a2dda79"),
    ),
    "sarawat_terrace_hydrology": (
        ("sarawat-maintained-terraces-rainwater-harvesting", "Concept", "1148d69abebc96eaebc5cc1cc44813047b52dae848be2c4873c47edffa6117dc", "الماء", "bb8e5c4ebea7a782e8a1586bfaf4871128ba1a3f94989a40e56cbd0624bdd5f7"),
    ),
    "rijal_almaa_local": (
        ("rijal-almaa-multistorey-local-materials", "Concept", "8396f827846b2af5fb788cc43148955cb11892ac809381e87b33d1d1e95a71b0", "العمارة", "84d19d1311d4a9f1e541c0d679ea658a7873522131806d9c26e2d39fdc06e430"),
    ),
    "sadu_weaving": (
        ("sadu-warp-faced-plain-weave", "Concept", "7102afa819eb5c779a34daabed32465e0c71d683a1f3326b8f0f5950a04489ba", "المواد والنسج", "51d5a0f9d29233c7751f95e6f96f72a63485deeb6573a533535ae571a0a3f4ae"),
    ),
    "bisht_craft": (
        ("hasawi-bisht-zari-edge-embroidery", "Concept", "572ff1efbb39581356155693064514901805f5ae4ed954115797f1c44f521d3d", "التطريز", "a12a77d537890b95344186506cc07d7e8cd1566f69b1326ab7ea5435e9cc1141"),
    ),
    "palm_weaving": (
        ("palm-frond-misalla-stitching-tool", "Concept", "7b773bd00ac16d4c3b882fa7e64d84a4fe04aefaf67a462594d3cd70881578e6", "المادة", "dea8758f503b53aa6918b65b2250ddbe7174e9f36fcbcd164974aa299c92f14b"),
    ),
    "traditional_pottery": (
        ("tarut-white-pottery-jar-inventory-1144", "Artifact", "79543523c9993a89165044bb17e006822999956fa63af937d8a950b318f43beb", "بين الأثر والحرفة", "c0a89ca66ebe1b4dc164fc8f134d8f358f90e8e031231d72c558ed78c9bbc64f"),
    ),
    "metal_engraving": (
        ("makkah-copper-star-pattern-ornament", "Concept", "41ef4f744a327f61b5720ccec7efa7fff79f66d72f1afab7f6cf40f97d160fe0", "التصميم والتنفيذ", "d26cc9ebd9492efbfab8e0b348c7da6dccccec6d2cda7b63c267f96880631a65"),
    ),
    "qallafa_shipbuilding": (
        ("eastern-qallafa-teak-and-sidr-wood", "Concept", "4e682303aa889f101872d80a207a0000fefa1f3b279b5927fe8a065688fdac4d", "الخشب والبناء", "44b424162944401ff5696c9cdcbb75acea94a499b5ad058bf04b452bd7ef11e2"),
    ),
    "mahd_gold_geology": (
        ("mahd-quartz-vein-ore-mineral-association", "Concept", "7bb7c496aa9e0b5e07492e8d4efe2fd89d36fc00a96b1b1044419a3456eafc43", "المعادن", "195f8706e27facc9b3ac114e7efdab2504a8ba1642b2e14cef2f367a9ad417cc"),
    ),
    "asham_mining": (
        ("asham-market-benches-commercial-interpretation", "Concept", "099a8df410d501504f34ab876bc46c1e38588256ec0462718a183a604f27b262", "المدينة والطرق", "b3b08a6cfd75b710e26c338792c3ab1d6f5c898b4c2e913aa4fa0fe0a572045e"),
    ),
    "jabal_sayid_sulfides": (
        ("jabal-sayid-metavolcanic-hydrothermal-alteration", "Concept", "7859ee4d4ce6d9efa6368d6d250bc36af86c9d89ad3dcd02892862b2564d8102", "البيئة", "62578d5a470b6a0568e83164f15337d8b81206d92bf251ead467cbeffd06ed18"),
    ),
    "magan_copper": (
        ("wadi-salh-oxidized-copper-ore-smelting", "Concept", "faf2bba7bce804d99280b98c821138a2f63d95e65ad6f197a59cbdb9715f27d4", "من الخام إلى المعدن", "07275f50ac5b3fed6a08e32c64944fb1027c6c0109b74e3c11675a9b2c47ab64"),
        ("salh-one-seasonal-metallurgical-production", "Concept", "299dbfa910b74d1d21bcb43afe40f3b8bbc245b7fe7bba3feb395b7c1fc57891", "من الخام إلى المعدن", "07275f50ac5b3fed6a08e32c64944fb1027c6c0109b74e3c11675a9b2c47ab64"),
    ),
    "egyptian_hajj": (
        ("muwaylih-castle-wells-pilgrim-services", "Concept", "cc3bca4453a0280dc333b2288df731e08b7d490e04506677c84a9ef3a8028ca8", "محطات الساحل", "9c4de11e6427618d2918eb4e5e2d8fa38705f7a7a4d4001576be1afd3ad9e4a1"),
    ),
    "hejaz_railway": (
        ("hejaz-railway-local-stone-bridge-construction", "Concept", "121d749583661a092f863dab8fec65d6f769f42a8f7d58d81af8ba5354e643d1", "الإنشاء", "1d3b4f4ae51afbe83173f4b71221101b19e3345305b031fdac1ce627945bd8cf"),
    ),
    "tabuk_railway_station": (
        ("tabuk-railway-accommodation-medical-quarantine", "Concept", "966521bb686a9a98e60b02bd70698fd5c8379491edb7a063112d0ddda417bd86", "المحطة", "bc0ccbd256722688118089111399c523e68c9bd955959ac3246cea4ec766d9ea"),
    ),
    "madinah_railway_museum": (
        ("madinah-railway-locomotive-workshop-museum-reuse", "Concept", "47e31ea7f15d4c7b09bc9d159d5b62658835872b303ca944a6c60f5c4bf2d92e", "المتحف", "e516370163884377bfd88f7f38a3102386bdfb0c7e7eb8291cd272a4fe609c8a"),
    ),
    "damman_riyadh_rail": (
        ("riyadh-dry-port-rail-freight-customs", "Concept", "b7f068b51168d3700d8f685bc7c3795ecc57270d429d288555e6e350577e6d66", "الشبكات اللاحقة", "0f6ad3d2aaae8da9234638e5d232530aadc4c87dc0ec10e1dee2d03421d32d14"),
    ),
    "saudi_telegraph_network": (
        ("jeddah-international-wireless-station-decision-1948", "Concept", "66e5e2492c5374546c8f25940f59d51faff88cfea3e5af4fb8431a41ad050baf", "التنظيم", "1f44ad988fcce555330dd5f622cd2b1bf866d06bb3ab9448129471756de604c4"),
    ),
    "hejaz_printing_press": (
        ("umm-al-qura-press-printing-staff-training-egypt", "Concept", "2ae150c0c024faad7e7a888debebc282ff25fbe8aa9a6f0bbb7f135b392cd9ba", "التغير", "710da952af46c4c2dd0579af0e032d5ad56292c08c17c43383ed14e1d0d6f298"),
    ),
    "saudi_postage_stamps": (
        ("hejaz-najd-commemorative-stamp-issue-1930", "Concept", "757e0ae8e99637695dc34fd8fd108c4f99a2861c495e90ec4e5b1f454f0b36bd", "القراءة", "ce902d0a06b70a2e69d73c7ffd00ca3a2cbce9b00d3274959311b764a39eb2a4"),
    ),
    "cairo_geniza_indian_ocean": (
        ("geniza-letter-ts-misc-25-103", "Work", "1fc87eb29643600025ef2a0d2804ddd9961cb089be5eb561ce01647ad0c196e9", "الوثائق", "1dffa8c0b4ba745c4fced1cf55c77f2d8f6b8c42d24608d1e97b85b0bb447ea4"),
    ),
    "ben_yiju_letters": (
        ("geniza-letter-ts-24-64", "Work", "3a4659a6e5ae763152f70ac0b9a3146b9ce2d3478faa78d0911fded4839c2b92", "العلاقات", "3abc0553d02ce2d4f9d97401cb0a88058b5a811736f7b9ee28b3851604b73686"),
    ),
    "dar_al_tawhid_school": (
        ("dar-al-tawhid-fi-mizan-al-tarikh", "Work", "d5c8559c5479061a3f0590163c89ef6fe250b85298d6d1f9bfba7cbff58e6fe8", "الأرشيف", "9d3e0b1046335631dee2404649c72133fee2c7ff66a441045522cf39147398bc"),
    ),
    "makkah_sharia_college": (
        ("makkah-sharia-postgraduate-approval-1388", "Concept", "c47ef25c7b9fcac2369448c16cf76ff55ba8390cf6d86c896be965462b6146f4", "التطور", "4a7effd5d15b6bfacaa2368c8cae701fada38af55d24f0dd60a5497207758312"),
    ),
    "king_saud_university": (
        ("ksu-history-department-arts-opening-1957-1958", "Concept", "9c0bb055811d0022f86ee5378e196077bb819488a2e13df3096835cbadb0c1c5", "البداية", "3b6d258499d3e4297e9036658a0db2deb088ea6da8facc55ad856dc7e49fbe8e"),
    ),
    "kaust_research": (
        ("kaust-core-lab-physical-characterization", "Concept", "5b9bac84200842bc6a41ab08f0dd53d1072ee3783b3fd7a3e2ed6e6b66d6cb49", "المرافق", "32c74af7e4ebec30537180bbb891b16d2352eddc3198128ad84028607a5d271f"),
    ),
    "kairouan_city": (
        ("kairouan-mudawwana-study-witness-235-ah", "Concept", "729b95c373cf672114c3bcb1cb7faf6f2810282885f4fd3faf77a29b7d2fe246", "المعرفة", "478dccd09cfe925d544ee827e854fdbfd46acca122751bcb03100b8f6ecdd212"),
    ),
    "saudi_health": (
        ("makkah-public-health-department-establishment-1925", "Concept", "454a5ff487dda0eec71da474edc10f7f5e365a65e47c88d2e52fb1de36ca83a7", "الصحة والحج", "7d18040777bbc07b11a6f282274ce3f84d20f54d069092adf5395cabcc28b04f"),
        ("early-public-health-council-supervisory-function", "Concept", "03fb915e59c75249de00b722e8b6dbba67d0240277a782549155afd692bfa6da", "الصحة والحج", "7d18040777bbc07b11a6f282274ce3f84d20f54d069092adf5395cabcc28b04f"),
        ("ksu-medical-college-establishment-1967", "Concept", "5ab43674c101c566df518326399b0a447e93719c1c14a372494bb1f121305042", "الرعاية", "f24368389ed4dd2f1b07709fe0c927c07b27f965dc0ccbc5ac003b0635cb4d0a"),
    ),
    "saudi_education": (
        ("ksu-pharmacy-four-department-curriculum-1959", "Concept", "8a08d280f92d3d002c57882f3e043205c0252a30c7c5732869cec1ecfa5d48a0", "التعليم والاقتصاد", "94d850a25003b8acd5124a0a9d3f586a2cde28741a9d0d3da58be12aeef15d81"),
    ),
    "hajj_maritime_quarantine": (
        ("kamaran-quarantine-india-hejaz-pilgrimage-governance", "Concept", "293fa0fa7bb424955cbd56edf55e0bb8b9e8a32a5138b4abfda90063328e51f4", "المحطة", "58032bacbba9cf4cc0d6ba15b75f48b93b0887d0c0c11a97c287847de5672919"),
    ),
    "islamic_astrolabe_history": (
        ("met-astrolabe-91-1-535a-h", "Artifact", "305467b0843998fbb3009a4570a6468ff89f13e1c7d7c8c8da19511316346519", "المصادر", "7d32d623627ec434f413a50de4c852e24fbb41ea43fe916608f90df8acc7469c"),
    ),
    "islamic_sundials": (
        ("zamzam-historical-sundial-timekeeping", "Concept", "035c26df643d3a44ba00e086b3cac5ca9db5982d97b01b18045bda614c24c5a9", "المبدأ", "ba72e8376e055c408839d62395b5ab962ab9a7fdddf875046c080fd572cb835a"),
        ("umm-al-qura-first-printed-calendar-1927", "Concept", "68914b661128da43cfa61caf4d64b4c93920ce818ed7862b441ec7e6cd083a7e", "المصادر", "2bdc98e9161e26fa942ef9aa0a8a59162aaec18f684ab8fb273a49b97d967f06"),
    ),
    "date_palm_culture": (
        ("saad-al-suud-seasonal-date-palm-offshoot-planting", "Concept", "1ae34720c1e72d54d8fedb7425586330796e3b25a831c50f9211dae307c96765", "الزراعة", "2eddaeb5780c1d8cb67f022a6167c6936fb64297259078a235af53458f4bc0b5"),
    ),
    "al_biruni": (
        ("biruni-tahdid-nihayat-al-amakin", "Work", "e32862c8eb46b337eff1f6597bc596ca68bacb22522e5a4e89bc1734ee0bea1a", "قياس الأرض", "e38510601332a66137946270e4c07900657f9d848e7e1e4f9d534d3c57c2838e"),
    ),
    "arabia_pilgrimage_map_19c": (
        ("qnl-map-arabia-12884", "Artifact", "27d3f94ad0adbd4e92deae15fc46d4d4a146495e14eaa7b8cbca34437d456fea", "المحتوى", "4663c49d55e9a87af56c86b905352d034480cbf9b96612f3b090c91596b423f9"),
        ("qnl-map-arabia-12895", "Artifact", "ec85bf50d722e8b4863f9564f33cb31773e5209b5be0639b50fbd1cdb46711fa", "المنهج", "d815ab277c4a168f02f6d7b1b12b443409d8791a1686eab87375059598fce8e2"),
    ),
    "wadi_recharge_process": (
        ("wadi-qidayd-recharge-mechanism-change", "Concept", "9ab5391d4587224dfd19858fe7e8e011bb7e130949238b653952a4ad66a288e5", "الاستدلال", "0483166b921a669b47e054bda61b3f3ffb6a00713b370c38a3f4453f0a7b3b09"),
    ),
    "khulais_groundwater_quality": (
        ("khulais-2021-seasonal-groundwater-sampling", "Concept", "513acd8a996e02c3d3af7541743323e63994e4ddb2c157c095d4bc095d8f9ca3", "المراقبة", "b3c49bbce8567fa4df44ccbc7bd00b5e8836289a9c5fddbb2a4739a4c0f760ad"),
    ),
    "asir_fog_harvest": (
        ("al-sooda-fog-collector-field-trial-2009-2010", "Concept", "78b430e44ae9ff55ccba63dccfd2a87e4151daf52fa12f6fb30f072dfd349c6f", "آلية الجمع", "4ad5318b1214331942542f1cf62924e4416575dafdaa8a05746af2858dbbe94e"),
    ),
    "jeddah_flash_flood_hydrology": (
        ("jeddah-2009-flood-hydrograph-reconstruction", "Concept", "a95abff4b6faaad9929b49bbdbec9a536712eef9057e2c45e6e503c295f19f88", "النمذجة", "2b91105ff047cbac6a8be19cb89e38c659c0f804e79eca3704f540aaa4b034eb"),
    ),
    "wadi_baysh_sediments": (
        ("wadi-baysh-rusle-terrset-sediment-modelling", "Concept", "31f881c49260b7685d0596a9e0aceffb18646c2e0da4bd2b33fb4d5c36e67560", "النمذجة", "eef4a4cfca7cd596be7cf99e746c1f546e63c1be580d2de7cea5de0f9aeeb57e"),
    ),
    "tarut_coastal_sediment": (
        ("tarut-surface-sediment-icp-ms-assessment-2015", "Concept", "f44cbb9071692bec8e70955bdaad25632e4193637b3894b547e2a47d3a82e34f", "الرواسب", "0351b80339acd2d7cfb2ef207f57c3accbfa02b97aa6f279c5cf3b4e6043566a"),
    ),
    "baha_vegetation_gradient": (
        ("al-baha-elevation-vegetation-plot-classification-2016", "Concept", "8b40400966879a3a7ae3170f28ddea0969d24002354d5ed4fd9d75d8d14eaedf", "التدرج", "a31be9f5f2e32b894fd449e010d696b1c8114f7f70cd32c1f7ba966deb314f9d"),
    ),
    "al_wusta": (
        ("al-wusta-bayesian-palaeoenvironmental-chronology-2018", "Concept", "553033698efba3b1e2e4762d5cb9eec44fbc8ba9f5bb5718196e3d3820689016", "الماء والحيوان", "53746c2010762a3ed8577d160ba48b082d768395be03d62695e64be58e7c6eec"),
    ),
    "harrat_rahat_volcanism": (
        ("northern-rahat-revised-late-pleistocene-eruption-age", "Concept", "07a2d5ebe4cee3b40661a755b3dad4d92967a698b405f4003c4522b33a2a32ec", "حين يصحح التأريخ الرواية", "dd4486bd2c91cff0a26fe48b84a7f74a985da2aba4503470b687c7c2e7c3f73e"),
    ),
    "mustatils_landscape": (
        ("mustatil-dated-faunal-deposits-ritual-interpretation", "Concept", "b19b5a69e006c7bfa24802da7568626ebfb4cb75c818d314ea35e93b88d351ad", "وظائف محتملة", "8645f26b04348fa282a80bd7c93838259a9eb4c962e73d5b16ae71ecd39cdaaa"),
    ),
    "khaybar_natah": (
        ("al-natah-slow-urbanism-interpretive-model", "Concept", "151dcc93788ddb73c880052622b8a808df79c32de6448e2e4addfaf6aead1aa1", "التحضر ومساراته", "7b098fd874d386eb31d79cf86b339e3bdb43a3cae1b80b2146ef74b243406b95"),
    ),
    "dadanitic_writing": (
        ("dadanitic-oasis-script-ociana-classification", "Concept", "126141295c600be7982f29133b6fb9060c2e1c4ade233947dd320edc5f8738de", "موقعها بين خطوط الجزيرة", "c690acb6cb704608b87a6145861c1ae6bb620dbb613131c952dd738f93e704d6"),
    ),
    "nabataean_kingdom": (
        ("hegra-nabataean-monumental-tombs-and-wells", "Concept", "7a1500534e04b0ac4b21a834d6551243828397281814140c3029e4834b6cbbac", "مراكز العمران", "7d1355ef47a60c3ace0d9bd79002f0583e586072b1c09236d4784fbeae702770"),
    ),
    "thaj_city": (
        ("thaj-limestone-fortified-enclosure-description", "Concept", "d88cd2c846b3bd8d9183038c61b6b081c1f7803050c8d9842fd07ec9da9febfc", "آثار المجتمع", "e7ea8872234d03bd70f8049499f1675587e43d17b437fc4af9791856fe68e51a"),
    ),
    "najran_ukhdud": (
        ("ukhdud-musnad-inscription-discovery-2023", "Concept", "6e958418d7f5506cf2bbecb603b974c27f330b39f006dc1b3210a4c8eba5fd50", "النقوش الجنوبية", "57b7cab25d93d8e86269d1f2393c057268223aacfbb94067fbcfca956b139ba9"),
    ),
    "qedar_polity": (
        ("qedar-assyrian-treaty-abiyate-saa2-10", "Concept", "75e1c0f3889b633b36b1e44a7b199c25d85afe43a0f873bf681f6ac27d90a378", "العلاقات السياسية", "6ab80e266cd9951b5cf64de8ec38afa06cf9170dea51f513fee8667154b39dfb"),
    ),
    "arabian_queens": (
        ("arabian-queens-neo-assyrian-title-source-criticism", "Concept", "4ad5b706db9781f582a6f810c58998f3055be73ef96e41bf231ca6cb2d152698", "لغة المصدر", "2852e31ddca2331a8613ddb3d23895d047113b174b796e76618f66e813611043"),
    ),
    "minaic_dedan": (
        ("minaic-inscriptions-dedan-hegra-trade-context", "Concept", "fa184e81ea8b8d1a2afef5ff2999940d33a93ac67226e8ddfeaffb8b753a2fa6", "النقوش", "03f3a17a8c8c411dc51350fd2eb767a2d0ab75b6050e13872ec1432f7dfbf021"),
    ),
    "bosra_city": (
        ("bosra-nabataean-roman-incorporation-106", "Concept", "2ac1fa11784245fa93c4a4be454d60b3f320f3d3ee541b7942974565904a8aaf", "التحول السياسي", "150c6be119468507d3ded18519a64e237adfc5bcd08ab42bb8ef76aa59d883c4"),
    ),
    "arabian_platform": (
        ("arab-formation-late-jurassic-carbonate-evaporite-cycles-1966", "Concept", "b60c9d7c9334852e777c8d9b10c93c03476e3407b11a89571d6a5394ebaa4c80", "المصائد النفطية", "2485d7d05c2af864a1ea14f75a6997506c624a504beab1ef484758cfe7f5eace"),
        ("rock-unit-arab-formation", "RockUnit", "e39b476e286c008242f102a454661ff32a91928cf01b0b38b6cc30d8cbd70286", "المصائد النفطية", "2485d7d05c2af864a1ea14f75a6997506c624a504beab1ef484758cfe7f5eace"),
        ("geologic-age-kimmeridgian-tithonian-window", "Concept", "3161c87345ba304999f04c6ae4eefba65d92d6743b32ced2b1bacbff546f6dde", "المصائد النفطية", "2485d7d05c2af864a1ea14f75a6997506c624a504beab1ef484758cfe7f5eace"),
    ),
    "red_sea_rift": (
        ("saudi-crust-receiver-function-regional-means-2023", "Concept", "e5977de651f9c4f54ec498c07398bc0801facc1dcdefa70bcd9a04350af2d107", "أثر التمدد في القشرة", "5c20839097acc0f31b270e8b8e7be6bd6972c7d75245ba721d861f767cd21db4"),
        ("earthquake-usgs-usp000gxa6", "Event", "4aba11bc4efd39c574545e5a81e94463dcb133d6ebe31ab4e7d716db90c36b07", "الحرات على الحافة العربية", "f8443d76ad6bf59287550c29229fa53c7600c1fa082e49eeace2ffdf25a912d2"),
        ("earthquake-usgs-usp00010vz", "Event", "bcf193c92894729924e830671577574ff143401ef1b82e427ea9cd4ae7b6fbc4", "من اليابسة إلى حوض بحري", "5a732f25437e9a4c3c7586465685b1977b342e25346454246f90151f3d4ad913"),
    ),
    "green_arabia": (
        ("nefud-superimposed-palaeolake-sedimentary-preservation-2021", "Concept", "8c2211b31df4853bd5f0a0e2c679719aa2d35219430725d453ee6283d81fc0d1", "قراءة رواسب البحيرات", "7283ec9b11cc1d1e2d823cbf8f7bf3bb4d8ed09199fcd2fdd4091fe4f21d9d36"),
    ),
    "dahna_geography": (
        ("dahna-arched-sand-belt-connection-description", "Concept", "3060eba19adf9d1bb4dfa6ca92be4867b6ebde111bb2c1cfa3d03c707adb6242", "الاتصال الجغرافي", "6dc492a522f9727039e8b2e6ec376841b008b7bbe969f735783f165991ea66f2"),
    ),
}
_LITERARY_NS = UUID("ec1142ca-283e-5ae9-a4df-df0d816f9244")


def _article_context_identity(key, claim_hash):
    entity = uuid5(_LITERARY_NS, "literary-entity:" + key)
    claim_id = uuid5(_LITERARY_NS, "literary-claim:" + key + ":NAME:ar")
    version = uuid5(_LITERARY_NS, "literary-version:" + str(claim_id) + ":" + claim_hash)
    return entity, claim_id, version


def _claim_article_contexts(conn, rid, payload, *, comparison_links=None):
    """Reverse the existing exact editorial NAME association, never spatial inference.

    The caller has already read this claim through the live public release view.
    Only candidate articles are queried, and the normal forward lookup rechecks
    section digests and public name versions in the same read transaction.
    Optionally collect other exact visible NAME links from the matched articles,
    so the comparison need not repeat the article and entity-name queries.
    The collector is request-local and only populated for a verified source link.
    """
    if payload.get("predicate") != "NAME":
        return []
    identity = tuple(payload.get(k) for k in ("subject_id", "claim_id", "version_id"))
    slugs = [slug for slug, descriptors in _ARTICLE_ENTITY_CONTEXTS.items()
             if any(tuple(map(str, _article_context_identity(key, claim_hash))) == identity
                    for key, _, claim_hash, _, _ in descriptors)]
    if not slugs:
        return []
    rows = conn.execute("""SELECT article FROM public_read.articles
        WHERE release_id=%s AND article->>'id'=ANY(%s::text[])
        ORDER BY article->>'id'""", (rid, slugs)).fetchall()
    result = []
    for row in rows:
        article = row["article"]
        links = _article_knowledge_entities(conn, rid, article)
        source_links = [link for link in links
                        if (link["entity_id"], link["name_version_id"]) == (identity[0], identity[2])]
        for link in source_links:
            result.append({"article_id": article["id"], "title": article["title"],
                           "section": link["section"], "entity_id": link["entity_id"],
                           "name_version_id": link["name_version_id"]})
        if source_links and comparison_links is not None:
            for link in links:
                if link["entity_id"] != identity[0]:
                    comparison_links.setdefault(link["name_version_id"], {**link,
                        "article_id": article["id"], "title": article["title"]})
    return result


def _claim_point_comparison(conn,rid,payload,links,cell,bounds,certainty,as_of,start,end):
    """Opt-in candidates from shared editorial articles and exact public NAME points.
    No article anchor, inferred local presence, or semantic equivalence. The
    actual comparison remains a separate bounded H3 query for both cells.
    """
    try:
        from pipelines.h3_foundation import valid_cell,cell_info,point_cell,load_spec
        load_spec()
        resolution=cell_info(valid_cell(cell),0)["resolution"]
    except (ImportError,OSError):
        raise HTTPException(503,"grid_unavailable") from None
    except ValueError:
        raise HTTPException(422,"invalid_h3_cell") from None
    response={"source_cell":cell,"resolution":resolution,"source_version_id":payload["version_id"],
              "as_of":as_of,"from":start,"to":end,"certainty":certainty,
              "role":"shared_editorial_context_and_dated_point_only",
              "local_presence_asserted":False,"historical_change_asserted":False,
              "complete":True,"candidate_limit":20,"targets":[]}
    if not links:
        return response
    versions=sorted(links)
    response["complete"]=len(versions)<=response["candidate_limit"]
    versions=versions[:response["candidate_limit"]]
    if not versions:
        return response
    # The source and target must match the same existing temporal predicate.
    rows=conn.execute("""SELECT payload::text AS raw FROM public_read.release_claims
        WHERE release_id=%s AND version_id=ANY(%s)
          AND payload->>'predicate'='NAME'
          AND public_read.temporal_match(payload->'temporal',%s,%s)=ANY(%s::text[])""",
        (rid,[UUID(v) for v in [payload["version_id"],*versions]],*bounds,
         ["possible","certain"] if certainty=="any" else [certainty])).fetchall()
    matched={p["version_id"]:p for p in (decode_payload(row["raw"]) for row in rows)}

    def point(p):
        # A single direct public point only; do not select arbitrarily from
        # multiple location attestations or convert other geometries to points.
        locations=[g for g in p.get("geometries",[]) if g.get("role")=="location"]
        if len(locations)!=1 or locations[0].get("geometry",{}).get("type")!="Point":
            return None
        return locations[0]["geometry"].get("coordinates")
    if not H3_SLOTS.acquire(blocking=False):
        raise HTTPException(503,"grid_busy")
    try:
        source=matched.get(payload["version_id"])
        if not source or point(source) is None or point_cell(point(source),resolution)!=cell:
            return response
        for vid in versions:
            target=matched.get(vid)
            link=links[vid]
            if not target or target["subject_id"]!=link["entity_id"] or point(target) is None:
                continue
            coords=point(target)
            other=point_cell(coords,resolution)
            if other==cell:
                continue
            response["targets"].append({**link,"cell_id":other,"coordinates":coords,
                "temporal":target["temporal"]["original_text"]})
    finally:
        H3_SLOTS.release()
    return response


def _article_knowledge_entities(conn, rid, article):
    descriptors = _ARTICLE_ENTITY_CONTEXTS.get(article.get("id"), ())
    if not descriptors:
        return []
    section_hashes = {s["title"]: hashlib.sha256(json.dumps(
        {"title": s["title"], "text": s["text"]}, ensure_ascii=False, sort_keys=True,
        separators=(",", ":")).encode("utf-8")).hexdigest()
        for s in article.get("sections", [])}
    candidates = []
    for key, kind, claim_hash, section, section_hash in descriptors:
        if section_hashes.get(section) != section_hash:
            continue
        entity, _, version = _article_context_identity(key, claim_hash)
        candidates.append((entity, kind, version, section))
    if not candidates:
        return []
    rows = conn.execute("""SELECT entity_id,kind,version_id,name FROM public_read.entity_names
        WHERE release_id=%s AND version_id=ANY(%s)""",
        (rid, [c[2] for c in candidates])).fetchall()
    visible = {str(r["version_id"]): r for r in rows}
    result = []
    for entity, kind, version, section in candidates:
        row = visible.get(str(version))
        if row and str(row["entity_id"]) == str(entity) and row["kind"] == kind:
            result.append({"entity_id": str(entity), "kind": kind, "name": row["name"],
                           "name_version_id": str(version), "section": section})
    return result


@app.get("/api/v1/articles/{slug}")
def article(slug: str,release: UUID | None=None,include_inbound: bool=False,include_related_anchors: bool=False,include_knowledge_entities: bool=False):
    if not re.fullmatch(r"[a-z0-9_]{1,80}",slug): raise HTTPException(404,"article_not_found")
    with reader() as conn:
        rid=resolve_release(conn,release)
        row=conn.execute("SELECT work_id,article FROM public_read.articles WHERE release_id=%s AND article->>'id'=%s",(rid,slug)).fetchone()
        if row is None: raise HTTPException(404,"article_not_found")
        titles={r["id"]:r["title"] for r in conn.execute("SELECT article->>'id' AS id,article->>'title' AS title FROM public_read.articles WHERE release_id=%s",(rid,))}
        inbound=conn.execute("""SELECT article->>'id' AS id,article->>'title' AS title
            FROM public_read.articles WHERE release_id=%s AND article->'related' ? %s
            ORDER BY article->>'id'""",(rid,slug)).fetchall() if include_inbound else []
        anchors=conn.execute("""SELECT article FROM public_read.articles
            WHERE release_id=%s AND article->>'id'=ANY(%s::text[])""",
            (rid,row["article"]["related"])).fetchall() if include_related_anchors and row["article"]["related"] else []
        knowledge_entities=_article_knowledge_entities(conn,rid,row["article"]) if include_knowledge_entities else []
    a=row["article"]
    a["related"]=[s for s in a["related"] if s in titles]
    result={"release_id":str(rid),"work_id":str(row["work_id"]),"article":a,"related_topics":[{"id":s,"title":titles[s]} for s in a["related"]]}
    if include_knowledge_entities:
        result["knowledge_entities"]=knowledge_entities
    if include_inbound:
        result["related_from"]=[r for r in inbound if r["id"]!=slug and r["id"] not in a["related"]]
    if include_related_anchors:
        keys=("id","title","subtitle","category","art","eras","location","summary")
        by_id={r["article"]["id"]:r["article"] for r in anchors if "location" in r["article"]}
        result["related_anchors"]=[{k:by_id[s][k] for k in keys if k in by_id[s]} for s in a["related"] if s in by_id]
    return result


@app.get("/api/v1/editorial-network")
def editorial_network(release: UUID | None=None):
    with reader() as conn:
        rid=resolve_release(conn,release)
        articles=[r["article"] for r in conn.execute("SELECT article FROM public_read.articles WHERE release_id=%s ORDER BY article->>'id'",(rid,))]
        nodes={a["id"]:{k:a[k] for k in ("id","title","location","art","eras")} for a in articles}
        for a in articles:
            nodes[a["id"]]["related"]=[key for key in a["related"] if key in nodes and key!=a["id"]]
        rows=conn.execute("SELECT kind,editorial FROM public_read.editorial_network WHERE release_id=%s ORDER BY (editorial->>'ordinal')::int,version_id",(rid,)).fetchall()
    links=[];journeys=[]
    for row in rows:
        item=row["editorial"]
        rec=item["record"]
        if row["kind"]=="EDITORIAL_LINK" and all(x in nodes for x in rec[:2]):
            links.append(item)
        elif row["kind"]=="EDITORIAL_JOURNEY" and all(x in nodes for x in rec["ids"]):
            journeys.append(item)
    return {"release_id":str(rid),"geometry_semantics":"editorial_connections_not_routes","articles":list(nodes.values()),"links":links,"journeys":journeys}


@app.get("/api/v1/directory")
def directory(release: UUID | None=None,collection: Literal["historical","modern","all"]="all",
              region: str | None=Query(None,max_length=120),q: str | None=Query(None,max_length=120)):
    with reader() as conn:
        rid=resolve_release(conn,release)
        filters=["release_id=%s"];args=[rid]
        if collection!="all":
            filters.append("directory->>'collection'=%s");args.append(collection)
        if region is not None:
            filters.append("directory->>'region_label'=%s");args.append(region)
        if q is not None:
            key=conn.execute("SELECT public_read.search_key(%s) AS key",(q,)).fetchone()["key"]
            if not key: raise HTTPException(422,"empty_search")
            filters.append("strpos(public_read.search_key(concat_ws(' ',directory->'record'->>'name',directory->'record'->>'en')),%s)>0");args.append(key)
        rows=conn.execute("SELECT entity_id,directory,source_references FROM public_read.directory WHERE "+" AND ".join(filters)+" ORDER BY directory->>'collection',directory->'record'->>'name',entity_id LIMIT 2001",args).fetchall()
    return {"release_id":str(rid),"entries":[{"entity_id":str(r["entity_id"]),**r["directory"],"references":r["source_references"]} for r in rows[:2000]],"truncated":len(rows)>2000}


from contracts.route_graph import shortest

def released_segments(conn,rid):
    return [r["segment"] for r in conn.execute("SELECT segment FROM public_read.route_segments WHERE release_id=%s ORDER BY segment->>'id'",(rid,))]

@app.get("/api/v1/routes")
def routes(release: UUID | None=None):
    with reader() as conn:
        rid=resolve_release(conn,release)
        edges=released_segments(conn,rid)
        rows=conn.execute("SELECT directory->'record' AS record FROM public_read.directory WHERE release_id=%s AND directory->>'collection'='historical'",(rid,)).fetchall()
    names={r["record"]["id"]:r["record"]["name"] for r in rows}
    uris={r["record"]["source_uri"]:r["record"]["name"] for r in rows if "source_uri" in r["record"]}
    ids=sorted({e[k] for e in edges for k in ("from_id","to_id")})
    nodes=[{"id":n,"name":uris.get(n,names.get(re.sub(r"_[A-Z]{4}$","",n),n))} for n in ids]
    return {"release_id":str(rid),"segments":edges,"nodes":nodes,"semantics":"undirected_source_weight_network"}

@app.get("/api/v1/routes/path")
def route_path(start: str=Query(...,min_length=1,max_length=120),end: str=Query(...,min_length=1,max_length=120),release: UUID | None=None):
    with reader() as conn:
        rid=resolve_release(conn,release)
        edges=released_segments(conn,rid)
    try:
        result=shortest(edges,start,end)
    except KeyError:
        raise HTTPException(404,"route_node_not_found")
    if result is None: raise HTTPException(404,"route_not_connected")
    return {"release_id":str(rid),"semantics":"undirected_source_weight_network",**result}


@app.get("/api/v1/snapshots")
def snapshots(release: UUID | None=None,as_of: str | None=Query(None,max_length=32)):
    bounds=time_range(as_of,None,None,"any")
    with reader() as conn:
        rid=resolve_release(conn,release)
        sql="SELECT snapshot FROM public_read.snapshots WHERE release_id=%s"
        args=[rid]
        if bounds is not None:
            sql+=" AND public_read.temporal_match(temporal,%s,%s) IN ('certain','possible')"
            args.extend(bounds)
        rows=conn.execute(sql+" ORDER BY (snapshot->>'year')::int,version_id",args).fetchall()
    return {"release_id":str(rid),"semantics":"approximate_source_snapshots_not_validity_intervals","snapshots":[r["snapshot"] for r in rows]}


@app.get("/api/v1/geology")
def geology(release: UUID | None=None):
    with reader() as conn:
        rid=resolve_release(conn,release)
        rows=conn.execute("SELECT geology FROM public_read.geology WHERE release_id=%s ORDER BY geology->>'type',geology->'record'->>'id',version_id",(rid,)).fetchall()
        links=conn.execute("""
          WITH records AS (SELECT geology->>'type' AS kind, geology->'record' AS r FROM public_read.geology WHERE release_id=%s),
          p AS (SELECT (r->>'id')::int AS id, public.ST_GeomFromGeoJSON(jsonb_build_object('type','Polygon','coordinates',jsonb_build_array(r->'ring'))) AS geom FROM records WHERE kind='province'),
          v AS (SELECT r->>'id' AS id,public.ST_SetSRID(public.ST_MakePoint((r->>'lon')::float8,(r->>'lat')::float8),4326) AS geom FROM records WHERE kind='volcano')
          SELECT v.id,coalesce(array_agg(p.id ORDER BY p.id) FILTER(WHERE p.id IS NOT NULL),ARRAY[]::int[]) AS ids
          FROM v LEFT JOIN p ON public.ST_Covers(p.geom,v.geom) GROUP BY v.id
        """,(rid,)).fetchall()
    return {"release_id":str(rid),"semantics":"present_reference_not_past_reconstruction","records":[r["geology"] for r in rows],"volcano_provinces":{r["id"]:r["ids"] for r in links}}


@app.get("/api/v1/cells")
def cells(release: UUID | None=None):
    with reader() as conn:
        rid=resolve_release(conn,release)
        rows=conn.execute("SELECT cell FROM public_read.cells WHERE release_id=%s ORDER BY (cell->>'c')::int,(cell->>'t')::int,version_id LIMIT 5001",(rid,)).fetchall()
        provinces=[r["record"] for r in conn.execute("SELECT geology->'record' AS record FROM public_read.geology WHERE release_id=%s AND geology->>'type'='province' ORDER BY (geology->'record'->>'id')::int",(rid,))]
    ids={p["id"] for p in provinces}
    result=[{**r["cell"],"province_ids":[i for i in r["cell"]["province_ids"] if i in ids]} for r in rows[:5000]]
    return {"release_id":str(rid),"semantics":"legacy_reference_metrics_not_resource_availability","cells":result,"provinces":[{"id":p["id"],"name":p["name"]} for p in provinces],"truncated":len(rows)>5000}


@app.get("/api/v1/extended-topics")
def extended_topics(release: UUID | None=None):
    with reader() as conn:
        rid=resolve_release(conn,release)
        rows=conn.execute("SELECT topic FROM public_read.extended_topics WHERE release_id=%s ORDER BY topic->>'type',topic->>'id',version_id",(rid,)).fetchall()
        directory={r["record"]["id"]:r for r in conn.execute("SELECT entity_id,directory->'record' AS record FROM public_read.directory WHERE release_id=%s AND directory->>'collection'='historical'",(rid,))}
    result=[]
    for row in rows:
        t=row["topic"];d=directory.get(t["id"]) if t["type"]=="story" else None
        record=t["record"] if t["type"]=="geosite" else d["record"] if d else None
        result.append({**t,"location":[record["lon"],record["lat"]] if record else None,"directory_entity_id":str(d["entity_id"]) if d else None})
    return {"release_id":str(rid),"semantics":"editorial_reference_anchors_not_historical_extents","topics":result}


@app.get("/api/v1/explore")
def explore(q: str=Query(...,min_length=1,max_length=120),release: UUID | None=None,
            after: UUID | None=None,limit: int=Query(25,ge=1,le=100),
            as_of: str | None=Query(None,max_length=32),
            start: str | None=Query(None,alias="from",max_length=32),
            end: str | None=Query(None,alias="to",max_length=32),
            certainty: Literal["any","possible","certain"]="any"):
    """One release-consistent search. Reference hits are not temporal assertions."""
    bounds=time_range(as_of,start,end,certainty)
    if after is not None and release is None:
        raise HTTPException(422,"pagination_requires_release")
    with reader() as conn:
        rid=resolve_release(conn,release)
        key=conn.execute("SELECT public_read.search_key(%s) AS key",(q,)).fetchone()["key"]
        if not key: raise HTTPException(422,"empty_search")
        filters=["release_id=%s","strpos(public_read.search_key(name),%s)>0"]
        args=[rid,key]
        if after is not None:
            filters.append("version_id>%s");args.append(after)
        if bounds is not None:
            filters.append("public_read.temporal_match(temporal,%s,%s)=ANY(%s::text[])")
            args.extend([*bounds,["possible","certain"] if certainty=="any" else [certainty]])
        names=conn.execute("SELECT entity_id,claim_id,version_id,name,lang,kind FROM public_read.entity_names WHERE "+" AND ".join(filters)+" ORDER BY version_id LIMIT %s",[*args,limit+1]).fetchall()
        refs=conn.execute("""
          WITH released AS MATERIALIZED (
            SELECT payload FROM public_read.release_claims
            WHERE release_id=%s AND payload->>'predicate' IN
              ('ARTICLE','DIRECTORY_ENTRY','GEOLOGY_RECORD','EXTENDED_TOPIC','HISTORICAL_SNAPSHOT')
          ), candidates AS (
            SELECT 'article' AS kind,article->>'id' AS id,article->>'title' AS title,
              article->>'category' AS subtitle,concat_ws(' ',article->>'subtitle',article->>'summary',article->>'keywords') AS extra,NULL::int AS year
            FROM (SELECT payload->'article' AS article FROM released
                  WHERE payload->>'predicate'='ARTICLE' AND payload ? 'article') a
            UNION ALL
            SELECT directory->>'collection',entity_id::text,directory->'record'->>'name',
              directory->>'region_label',directory->'record'->>'en',NULL::int
            FROM (SELECT (payload->>'subject_id')::uuid AS entity_id,payload->'directory' AS directory
                  FROM released WHERE payload->>'predicate'='DIRECTORY_ENTRY') d
            UNION ALL
            SELECT 'geology',(geology->>'type')||':'||(geology->'record'->>'id'),
              geology->'record'->>'name',geology->'record'->>'en',NULL,NULL::int
            FROM (SELECT payload->'geology' AS geology FROM released
                  WHERE payload->>'predicate'='GEOLOGY_RECORD') g
            UNION ALL
            SELECT 'topic',(topic->>'type')||':'||(topic->>'id'),
              coalesce(topic->'record'->>'title',topic->'record'->>'name'),
              CASE WHEN topic->>'type'='story' THEN 'المعجم التاريخي' ELSE 'التراث الجيولوجي' END,
              coalesce(topic->'record'->>'lead',topic->'record'->>'summary'),NULL::int
            FROM (SELECT payload->'topic' AS topic FROM released
                  WHERE payload->>'predicate'='EXTENDED_TOPIC') t
            UNION ALL
            SELECT 'snapshot',coalesce(snapshot->'record'->>'id','milestone:'||(snapshot->>'year')),
              coalesce(snapshot->'record'->>'name',snapshot->'record'->>'title'),
              snapshot->>'year',snapshot->'record'->>'source_name',(snapshot->>'year')::int
            FROM (SELECT payload->'snapshot' AS snapshot FROM released
                  WHERE payload->>'predicate'='HISTORICAL_SNAPSHOT') s
          ), matched AS (
            SELECT kind,id,title,subtitle,year,
              CASE WHEN public_read.search_key(title)=%s THEN 0
                   WHEN strpos(public_read.search_key(title),%s)>0 THEN 1 ELSE 2 END AS rank
            FROM candidates WHERE strpos(public_read.search_key(concat_ws(' ',title,subtitle,extra)),%s)>0
          )
          SELECT kind,id,title,subtitle,year FROM matched ORDER BY rank,kind,title,id LIMIT 101
        """, [rid,key,key,key]).fetchall()
    page=names[:limit]
    return {"release_id":str(rid),"results":page,"next_after":str(page[-1]["version_id"]) if len(names)>limit else None,
            "references":refs[:100],"references_truncated":len(refs)>100,
            "reference_semantics":"context_not_temporal_matches"}
