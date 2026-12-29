"""Review-only, exact numeric observation contract (D11-d).

Measurements are not durations, local presence, or causal claims. This
module has no database, publication, geometry, or identity-resolution writes.
"""
from decimal import Decimal, localcontext
import re

from pipelines.transformation_candidate import fields, ident, text, window

FORMAT = "satac-measurement-candidate-v1"
CODE = re.compile(r"[a-z][a-z0-9_]{0,79}")
NUMBER = re.compile(r"-?(?:0|[1-9][0-9]{0,29})(?:\.[0-9]{1,12})?")


def code(value):
    if not isinstance(value,str) or not CODE.fullmatch(value):
        raise ValueError("invalid candidate identifier")
    return value


def number(value, kind):
    if not isinstance(value,str) or not NUMBER.fullmatch(value):
        raise ValueError("bounded decimal string required")
    n=Decimal(value)
    if n==0 and value.startswith("-"):
        raise ValueError("negative zero is not canonical")
    if kind=="count" and (n<0 or "." in value):
        raise ValueError("nonnegative integer count required")
    return n


def validate(record, definitions):
    """Validate a proposal against the actual KDB definition registry.

    Registry membership is thematic only, not proof of measurement validity.
    A reviewed subject UUID can be proposed but is not resolved by this module.
    """
    fields(record,("version","subject","metric","scope","stratum","time","method",
                   "value","missing_reason","uncertainty","source"))
    if record["version"]!=FORMAT:
        raise ValueError("unsupported observation contract")
    subject=record["subject"]
    fields(subject,("reference_key","entity_id","label"))
    code(subject["reference_key"]);text(subject["label"],200)
    if subject["entity_id"] is not None:
        ident(subject["entity_id"])
    metric=record["metric"]
    fields(metric,("definition_id","definition_version","quantity","unit","kind"))
    definition=code(metric["definition_id"])
    if (type(metric["definition_version"]) is not int or
        definitions.get(definition)!=metric["definition_version"] or definition not in definitions):
        raise ValueError("unknown KDB definition version")
    code(metric["quantity"]);code(metric["unit"])
    if metric["kind"] not in ("count","continuous"):
        raise ValueError("unsupported quantity kind")
    scope=record["scope"]
    fields(scope,("key","description"))
    code(scope["key"]);text(scope["description"],800)
    stratum=record["stratum"]
    fields(stratum,("key","description"))
    code(stratum["key"]);text(stratum["description"],200)
    time=record["time"]
    fields(time,("kind","from","to","original_text"))
    text(time["original_text"],200)
    if time["kind"]=="unknown":
        if time["from"] is not None or time["to"] is not None:
            raise ValueError("unknown observation time must not invent bounds")
    elif time["kind"] in ("reference_year","reference_interval"):
        lo,hi=window({"from":time["from"],"to":time["to"]})
        if time["kind"]=="reference_year" and lo!=hi:
            raise ValueError("reference year requires equal bounds")
    else:
        raise ValueError("unsupported observation time kind")
    method=record["method"]
    fields(method,("key","description"))
    code(method["key"]);text(method["description"],1200)
    kind=metric["kind"]
    value=record["value"]
    if value is None:
        text(record["missing_reason"],300)
        if record["uncertainty"] is not None:
            raise ValueError("no reported value for uncertainty interval")
    else:
        number(value,kind)
        if record["missing_reason"] is not None:
            raise ValueError("reported value and missing reason conflict")
    uncertainty=record["uncertainty"]
    if uncertainty is not None:
        fields(uncertainty,("kind","lower","upper","description"))
        if uncertainty["kind"]!="as_reported_interval":
            raise ValueError("unsupported uncertainty interval")
        lo,hi=number(uncertainty["lower"],kind),number(uncertainty["upper"],kind)
        if not lo<=number(value,kind)<=hi:
            raise ValueError("invalid reported interval")
        text(uncertainty["description"],400)
    source=record["source"]
    fields(source,("key","locator","basis"))
    code(source["key"]);text(source["locator"],1000)
    if source["basis"] not in ("primary_record","secondary_report","explicit_derived_result"):
        raise ValueError("unsupported source basis")
    return record


def compare(before,after,definitions):
    """Return exact arithmetic only for equal proposal comparison contexts.

    Matching keys/labels do not resolve canonical identity or demonstrate
    method equivalence. No conversion, interpolation, or extrapolation.
    """
    validate(before,definitions);validate(after,definitions)
    for field in ("subject","metric","scope","stratum"):
        if before[field]!=after[field]:
            raise ValueError("measurement comparison context differs: "+field)
    if before["time"]["kind"]!=after["time"]["kind"] or before["time"]["kind"]=="unknown":
        raise ValueError("incompatible observation time kinds")
    b=window({k:before["time"][k] for k in ("from","to")})
    a=window({k:after["time"][k] for k in ("from","to")})
    if b[1]>=a[0]:
        raise ValueError("ordered non-overlapping observation windows required")
    if before["value"] is None or after["value"] is None:
        raise ValueError("unreported values cannot be compared as zero")
    with localcontext() as ctx:
        ctx.prec=90
        difference=format(Decimal(after["value"])-Decimal(before["value"]),"f")
    return {"difference":difference,"unit":before["metric"]["unit"],
            "semantics":"arithmetic_between_reported_values_only",
            "method_keys_match":before["method"]["key"]==after["method"]["key"],
            "method_comparability":"not_assessed",
            "canonical_identity_resolved":False,"uncertainty_propagated":False,
            "historical_change_asserted":False,"continuity_asserted":False,
            "local_presence_asserted":False,"temporal_extent_asserted":False,
            "causality_asserted":False,"publication_decision":None,
            "public_dispatch_allowed":False}
