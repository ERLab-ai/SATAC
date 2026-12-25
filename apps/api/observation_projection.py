"""D11-f candidate read projection. No FastAPI route or publication authority.

Only the narrow D11-e population/count literal is supported. Explicit reference
years are measurement labels, not assertions of persistence throughout a year.
"""
import re
from uuid import UUID
from fastapi import HTTPException
from apps.api.main import decode_payload, reader, resolve_release, time_range

KEY=re.compile(r"[a-z][a-z0-9_]{0,79}")
COUNT=re.compile(r"0|[1-9][0-9]{0,29}")
YEAR=re.compile(r"-?(0|[1-9][0-9]{0,30})")
FIELDS={"definition_id","definition_version","quantity","unit","scope","stratum","method","value"}


def project(row,entity):
    p=decode_payload(row["raw"])
    o=p.get("observation")
    t=p.get("temporal")
    if (p.get("predicate")!="OBSERVATION" or p.get("subject_id")!=str(entity)
        or p.get("version_id")!=str(row["version_id"]) or "object_id" in p
        or not isinstance(o,dict) or set(o)!=FIELDS
        or o["definition_id"]!="population" or type(o["definition_version"]) is not int
        or o["definition_version"]!=1 or o["quantity"]!="reported_population_count"
        or o["unit"]!="persons" or not isinstance(o["value"],str) or not COUNT.fullmatch(o["value"])
        or any(not isinstance(o[k],str) or not KEY.fullmatch(o[k]) for k in ("scope","stratum","method"))
        or not isinstance(t,dict) or t.get("start_kind")!="bounded" or t.get("end_kind")!="bounded"
        or t.get("precision_label")!="year"):
        raise HTTPException(503,"observation_projection_unsupported")
    year=t.get("start_low")
    if (not isinstance(year,str) or not YEAR.fullmatch(year) or abs(int(year))>10**30
        or any(t.get(k)!=year for k in ("start_high","end_low","end_high"))
        or not isinstance(t.get("original_text"),str) or not t["original_text"].strip()):
        raise HTTPException(503,"observation_projection_unsupported")
    result={k:p[k] for k in ("claim_id","version_id","subject_id","predicate")}
    result["observation"]=o
    result["reference_year"]=year
    result["original_time_text"]=t["original_text"]
    result["references"]=[{k:r[k] for k in ("source_version_id","title","locator","stance") if k in r}
                          for r in p.get("references",[])]
    if "conflict_group_id" in p:
        result["conflict_group_id"]=p["conflict_group_id"]
    return result


def _context(conn,release,entity):
    if not isinstance(release,UUID) or not isinstance(entity,UUID):
        raise HTTPException(422,"explicit_release_and_entity_required")
    return resolve_release(conn,release)


def page(conn,release,entity,*,as_of=None,start=None,end=None,after=None,limit=25):
    """Keyset page; caller supplies one authorized read transaction."""
    if type(limit) is not int or not 1<=limit<=50 or (after is not None and not isinstance(after,UUID)):
        raise HTTPException(422,"invalid_observation_page")
    bounds=time_range(as_of,start,end,"any")
    if bounds is None:
        raise HTTPException(422,"time_required")
    rid=_context(conn,release,entity)
    where=["release_id=%s","payload->>'predicate'='OBSERVATION'","payload->>'subject_id'=%s",
           "public_read.temporal_match(payload->'temporal',%s,%s)=ANY(%s::text[])"]
    args=[rid,str(entity),*bounds,["possible","certain"]]
    if after is not None:
        where.append("version_id>%s");args.append(after)
    rows=conn.execute("SELECT version_id,payload::text AS raw FROM public_read.release_claims WHERE "+
                      " AND ".join(where)+" ORDER BY version_id LIMIT %s",[*args,limit+1]).fetchall()
    records=[project(r,entity) for r in rows[:limit]]
    cursor=str(rows[limit-1]["version_id"]) if len(rows)>limit else None
    return {"release_id":str(rid),"entity_id":str(entity),"as_of":as_of,"from":start,"to":end,
            "records":records,"next_after":cursor,"complete":cursor is None,
            "semantics":"reported_reference_year_observations_only","knowledge_coverage":"not_assessed",
            "temporal_extent_asserted":False,"local_presence_asserted":False,"causality_asserted":False,
            "public_dispatch_allowed":False}


def pair(conn,release,entity,before,after):
    """Compare two explicitly selected visible versions, not automatic trends."""
    if not isinstance(before,UUID) or not isinstance(after,UUID) or before==after:
        raise HTTPException(422,"distinct_observation_versions_required")
    rid=_context(conn,release,entity)
    rows=conn.execute("""SELECT version_id,payload::text AS raw FROM public_read.release_claims
        WHERE release_id=%s AND payload->>'predicate'='OBSERVATION'
          AND payload->>'subject_id'=%s AND version_id=ANY(%s::uuid[])""",
        (rid,str(entity),[before,after])).fetchall()
    found={r["version_id"]:r for r in rows}
    if set(found)!={before,after}:
        raise HTTPException(404,"observation_pair_unavailable")
    b,a=project(found[before],entity),project(found[after],entity)
    if int(b["reference_year"])>=int(a["reference_year"]):
        raise HTTPException(422,"ordered_observation_years_required")
    bo,ao=b["observation"],a["observation"]
    if any(bo[k]!=ao[k] for k in ("definition_id","definition_version","quantity","unit","scope","stratum")):
        raise HTTPException(422,"observation_context_differs")
    return {"release_id":str(rid),"entity_id":str(entity),"before":b,"after":a,
            "difference":str(int(ao["value"])-int(bo["value"])),"unit":bo["unit"],
            "semantics":"arithmetic_between_reported_values_only",
            "method_keys_match":bo["method"]==ao["method"],"method_comparability":"not_assessed",
            "historical_change_asserted":False,"continuity_asserted":False,"causality_asserted":False,
            "temporal_extent_asserted":False,"local_presence_asserted":False,"public_dispatch_allowed":False}


def read_page(release,entity,**params):
    with reader() as conn:
        return page(conn,release,entity,**params)


def read_pair(release,entity,before,after):
    with reader() as conn:
        return pair(conn,release,entity,before,after)
