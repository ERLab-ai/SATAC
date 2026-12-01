"""Compare each packaged cell byte-derived value with the actual source profile."""
import hashlib
import json
from pathlib import Path
import sys
import h3

def main(root,expected_file):
    root=Path(root)/"physical/h3-profiles/v1"
    manifest=json.loads((root/"index.json").read_text())
    expected=json.loads(Path(expected_file).read_text())
    found={"4":{},"5":{}}
    for item in manifest["files"]:
        raw=(root/item["path"]).read_bytes()
        assert len(raw)==item["bytes"] and hashlib.sha256(raw).hexdigest()==item["sha256"]
        d=json.loads(raw)
        assert d["dataset_id"]==manifest["dataset_id"] and d["reference_asset_only"]
        r=str(d["resolution"])
        for cell,p in d["profiles"].items():
            assert h3.is_valid_cell(cell) and h3.get_resolution(cell)==int(r)
            assert cell.startswith(d["prefix"]) and cell not in found[r]
            found[r][cell]=p
    for r,rows in found.items():
        assert rows=={p["cell_id"]:p for p in expected["levels"][r]["profiles"]}
    samples=[]
    for label,lat,lon in (("Jeddah",21.5433,39.1728),("Riyadh",24.7136,46.6753),("Rub al Khali",19.,50.),("Red Sea",21.,38.),("Abha",18.2164,42.5053)):
        cell=h3.latlng_to_cell(lat,lon,4)
        row=found["4"][cell]
        samples.append({"label":label,"reference_coordinate":[lon,lat],**row})
    print(json.dumps({"verified_profiles":sum(map(len,found.values())),"sample_cells":samples},ensure_ascii=False))
if __name__=="__main__":
    main(*sys.argv[1:])
