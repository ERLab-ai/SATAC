"""Exact VRT rectangle parsing and bounded diagnostic evidence."""
from xml.etree import ElementTree as ET
from pipelines.soilgrids_vrt_rect import rect, rectangle_evidence


def element(x="0", y="1", w="2", h="3"):
    return ET.Element("SrcRect", dict(xOff=x, yOff=y, xSize=w, ySize=h))


def main():
    for e in (element(), element("0.0", "1.000", "2.00", "3.0"), element("0e0", "1e0", "20e-1", "3E+0")):
        assert rect(e) == (0, 1, 2, 3)
    for e in (None, element("0.0000000000001"), element(w="2.00000000000001"),
              element("-1"), element(h="0"), element("nan"), element("inf"),
              element("1e999"), element("0x10"), element("1_000"), element("1"*49),
              ET.Element("SrcRect", {"xOff": "1"})):
        try:
            rect(e)
        except ValueError:
            pass
        else:
            raise AssertionError("invalid or fractional rectangle accepted")
    root = ET.Element("VRTDataset")
    for x in ("0", "1.0", "2.25", "100.5", "nan"):
        source = ET.SubElement(root, "ComplexSource")
        ET.SubElement(source, "SourceFilename").text = "fixture.tif"
        source.append(element())
        dst = element(x=x)
        dst.tag = "DstRect"
        source.append(dst)
    result = rectangle_evidence(root, {"interior": (0, 0, 10, 10)})
    assert result["counts"] == {"SrcRect": {"integer_literal": 5}, "DstRect": {"integer_literal": 1, "integral_decimal": 1, "fractional": 2, "invalid": 1}}
    assert result["fractional_sources_intersecting_windows"] == {"interior": 1}
    assert len(result["examples"]) == 4
    print("PASS: exact integral VRT decimals, 12 invalid/fractional inputs rejected, fractional intersection diagnostics")


if __name__ == "__main__":
    main()
