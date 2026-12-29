"""D11 review-only transformation bundle, grounded in a live public release.

No publication, schema changes, source verification or automatic causal verdict.
Authored statements are proposals, not facts inferred from version differences.
"""
from uuid import UUID
import re

FORMAT = "satac-transformation-candidate-v1"
PREDICATES = frozenset(("NAME","LOCATED_IN","BORN_IN","LIVED_IN","TRAVELED_TO",
    "TRADED_WITH","GOVERNED_BY","FOUNDED","AUTHORED","STUDIED_UNDER",
    "PARTICIPATED_IN","CONNECTED_TO","INFLUENCED","ATTESTED_BY"))
ROLES = {"context_relation", "attributed_influence", "attestation"}
KINDS = {"change_description", "attributed_interpretation", "hypothesis"}


def fields(row, required):
    if not isinstance(row,dict) or set(row)!=set(required):
        raise ValueError("unexpected or missing candidate fields")


def ident(value):
    if not isinstance(value,str):
        raise ValueError("UUID string required")
    try:
        if str(UUID(value))==value:
            return value
    except ValueError:
        pass
    raise ValueError("canonical UUID required")


def text(value, limit=2000):
    if not isinstance(value,str) or not value.strip() or len(value)>limit:
        raise ValueError("nonempty bounded authored text required")
    return value


def window(row):
    fields(row,("from","to"))
    def year(v):
        if (not isinstance(v,str) or not re.fullmatch(r"-?(0|[1-9][0-9]{0,30})",v)
            or v=="-0" or abs(int(v))>10**30):
            raise ValueError("canonical astronomical year required")
        return int(v)
    lo,hi=year(row["from"]),year(row["to"])
    if lo>hi:
        raise ValueError("inverted window")
    return lo,hi


def seq(value,maximum,minimum=0):
    if not isinstance(value,list) or not minimum<=len(value)<=maximum:
        raise ValueError("invalid bounded candidate list")
    return value


def version_ids(values):
    ids=[ident(v) for v in seq(values,12,1)]
    if len(set(ids))!=len(ids):
        raise ValueError("duplicate state witness")
    return ids


def review(candidate, lookup):
    """lookup(release, versions, lo, hi) returns live masked rows with temporal_match.

    The caller must obtain all lookups in one read-only transaction. The result
    is an internal structural review; it never establishes historical truth.
    """
    fields(candidate,("version","release_id","entity_id","before","after","factors","statements"))
    if candidate["version"]!=FORMAT:
        raise ValueError("unsupported candidate version")
    release,entity=ident(candidate["release_id"]),ident(candidate["entity_id"])
    states=[]
    for key in ("before","after"):
        state=candidate[key]
        fields(state,("window","version_ids"))
        states.append((window(state["window"]),version_ids(state["version_ids"])))
    if states[0][0][1]>=states[1][0][0]:
        raise ValueError("ordered non-overlapping state windows required")
    factor_specs=[]
    for factor in seq(candidate["factors"],12):
        fields(factor,("version_id","role","window"))
        vid=ident(factor["version_id"])
        if factor["role"] not in ROLES:
            raise ValueError("unsupported factor role")
        bounds=window(factor["window"])
        if bounds[0]<states[0][0][0] or bounds[1]>states[1][0][1]:
            raise ValueError("factor window outside candidate span")
        factor_specs.append((vid,factor["role"],bounds))
    if len({v for v,_,_ in factor_specs})!=len(factor_specs):
        raise ValueError("duplicate factor witness")
    if len(set(states[0][1]+states[1][1]+[v for v,_,_ in factor_specs]))>36:
        raise ValueError("candidate witness budget exceeded")

    selected={}
    def resolve(ids,bounds):
        found=lookup(release,ids,*bounds)
        if set(found)!=set(ids):
            raise ValueError("witness unavailable in selected public release")
        result=[]
        for vid in ids:
            p=found[vid]
            if (p.get("version_id")!=vid or p.get("predicate") not in PREDICATES
                or entity not in (p.get("subject_id"),p.get("object_id"))
                or p.get("temporal_match") not in ("possible","certain")):
                raise ValueError("witness not related or temporally matched")
            selected[vid]=p
            result.append({"version_id":vid,"claim_id":p["claim_id"],"predicate":p["predicate"],
                "temporal_match":p["temporal_match"],"direction":"self" if p.get("subject_id")==p.get("object_id")==entity
                else "out" if p.get("subject_id")==entity else "in",
                "explicit_conflict_group":p.get("conflict_group_id")})
        return result
    before=resolve(states[0][1],states[0][0])
    after=resolve(states[1][1],states[1][0])
    factors=[]
    for vid,role,bounds in factor_specs:
        witness=resolve([vid],bounds)[0]
        pred=witness["predicate"]
        allowed=("attributed_influence" if pred=="INFLUENCED" else
                 "attestation" if pred=="ATTESTED_BY" else
                 "context_relation" if pred!="NAME" else None)
        if role!=allowed:
            raise ValueError("factor role conflicts with explicit predicate")
        factors.append({**witness,"role":role,"window":{"from":str(bounds[0]),"to":str(bounds[1])}})

    statements=[]
    for statement in seq(candidate["statements"],8,1):
        fields(statement,("kind","text","attribution","basis_version_ids","citations"))
        kind=statement["kind"]
        if kind not in KINDS:
            raise ValueError("unsupported authored statement kind")
        basis=version_ids(statement["basis_version_ids"])
        if not set(basis)<=set(selected):
            raise ValueError("statement basis not selected")
        if kind=="change_description" and (not set(basis)&set(states[0][1]) or not set(basis)&set(states[1][1])):
            raise ValueError("change description must reference both states")
        citations=[]
        for citation in seq(statement["citations"],12):
            fields(citation,("version_id","source_version_id","locator","stance"))
            vid=ident(citation["version_id"])
            sid=ident(citation["source_version_id"])
            if vid not in basis:
                raise ValueError("citation outside statement basis")
            matches=[r for r in selected[vid].get("references",[]) if
                     r.get("source_version_id")==sid and r.get("locator")==citation["locator"]
                     and r.get("stance")==citation["stance"]]
            if len(matches)!=1:
                raise ValueError("citation unavailable or ambiguous in public witness")
            citations.append(dict(citation))
        if kind=="attributed_interpretation" and not citations:
            raise ValueError("attributed interpretation requires explicit visible citation")
        statements.append({"kind":kind,"text":text(statement["text"]),"attribution":text(statement["attribution"],400),
                           "basis_version_ids":basis,"citations":citations,
                           "semantic_support_assessed":False})
    return {"version":"satac-transformation-review-v1","release_id":release,"entity_id":entity,
        "before":before,"after":after,"factors":factors,"statements":statements,
        "structural_status":"references_resolved_for_review",
        "historical_change_asserted":False,"continuity_asserted":False,"causality_asserted":False,
        "publication_decision":None,"public_dispatch_allowed":False}


def review_public(candidate):
    """Use the same restricted reader and live withdrawal masks as public API."""
    from apps.api.main import reader, resolve_release, decode_payload
    with reader() as conn:
        def lookup(release,ids,lo,hi):
            rid=resolve_release(conn,UUID(release))
            rows=conn.execute("""SELECT version_id,payload::text AS raw,
                public_read.temporal_match(payload->'temporal',%s,%s) AS temporal_match
                FROM public_read.release_claims WHERE release_id=%s AND version_id=ANY(%s::uuid[])""",
                (lo,hi,rid,[UUID(v) for v in ids])).fetchall()
            return {str(r["version_id"]):{**decode_payload(r["raw"]),"temporal_match":r["temporal_match"]} for r in rows}
        return review(candidate,lookup)
