"""Bounded, exact numeric parsing of VRT rectangles; never round coordinates."""
from collections import Counter
from decimal import Decimal, InvalidOperation
import re

KEYS = ("xOff", "yOff", "xSize", "ySize")
NUMBER = re.compile(r"[+-]?[0-9]+(?:\.[0-9]+)?(?:[eE][+-]?[0-9]{1,3})?")


def decimal_rect(element):
    if element is None:
        raise ValueError("missing source rectangle")
    values = []
    for key in KEYS:
        raw = element.get(key, "")
        if len(raw) > 48 or not NUMBER.fullmatch(raw):
            raise ValueError("invalid source rectangle token")
        try:
            v = Decimal(raw)
        except InvalidOperation:
            raise ValueError("invalid source rectangle token") from None
        if not v.is_finite() or not 0 <= v <= 1_000_000_000:
            raise ValueError("source rectangle coordinate outside bounds")
        values.append(v)
    if min(values[2:]) <= 0:
        raise ValueError("nonpositive source rectangle size")
    return tuple(values)


def rect(element):
    values = decimal_rect(element)
    if any(v != v.to_integral_value() for v in values):
        raise ValueError("fractional source rectangle: " + repr(dict(element.attrib))[:240])
    return tuple(int(v) for v in values)


def rectangle_evidence(root, windows):
    """Count every rectangle, retaining bounded evidence of fractional geometry."""
    counts = {tag: Counter() for tag in ("SrcRect", "DstRect")}
    examples = []
    selected_fractional = Counter()
    for source in root.iter("ComplexSource"):
        name = (source.findtext("SourceFilename") or "")[:160]
        parsed = {}
        for tag, counter in counts.items():
            e = source.find(tag)
            attrs = {k: (e.get(k) or "")[:48] for k in KEYS} if e is not None else {}
            try:
                values = decimal_rect(e)
                parsed[tag] = values
                kind = ("fractional" if any(v != v.to_integral_value() for v in values)
                        else "integer_literal" if all(re.fullmatch(r"[0-9]+", attrs[k]) for k in KEYS)
                        else "integral_decimal")
            except ValueError:
                kind = "invalid"
            counter[kind] += 1
            if kind != "integer_literal" and len(examples) < 12:
                examples.append({"source": name, "tag": tag, "kind": kind, "attributes": attrs})
        if len(parsed) == 2 and any(v != v.to_integral_value() for values in parsed.values() for v in values):
            x, y, w, h = parsed["DstRect"]
            for key, (a, b, c, d) in windows.items():
                if max(x, a) < min(x+w, a+c) and max(y, b) < min(y+h, b+d):
                    selected_fractional[key] += 1
    return {"counts": {tag: dict(c) for tag, c in counts.items()}, "examples": examples,
            "fractional_sources_intersecting_windows": dict(selected_fractional)}


def scoped_rectangles(source, windows, size):
    """Validate geometry globally; exclude non-native mappings only far outside pilot.

    No rounding or VRT execution. A one-pixel guard around each pilot window
    also rejects non-native mappings that touch or approach its edges.
    """
    from fractions import Fraction
    src = decimal_rect(source.find("SrcRect"))
    dst = decimal_rect(source.find("DstRect"))
    x, y, w, h = map(Fraction, dst)
    if x+w > size[0] or y+h > size[1]:
        raise ValueError("destination outside global extent")
    fractional = any(v != v.to_integral_value() for v in src+dst)
    resized = src[2:] != dst[2:]
    if not fractional and not resized:
        return tuple(map(int, src)), tuple(map(int, dst))
    for key, (a, b, c, d) in windows.items():
        if x <= a+c+1 and x+w >= a-1 and y <= b+d+1 and y+h >= b-1:
            raise ValueError("non-native source mapping near pilot: " + key)
    return None
