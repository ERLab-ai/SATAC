"""Offline structural audit. Reports gaps; does not validate historical claims or URLs."""
import argparse
from collections import Counter
import json
import math
from urllib.parse import urlsplit
from pipelines.article_catalog import iter_catalog

def report():
    by_era, by_category, urls, titles = Counter(), Counter(), Counter(), Counter()
    collections, issues, anchors = [], [], {}
    total = sections = links = references = 0
    for name, d, articles in iter_catalog():
        total += len(articles)
        refs = d["sources"]
        references += len(refs)
        collections.append({"file": name, "articles": len(articles), "references": len(refs)})
        for key, pair in refs.items():
            if not isinstance(pair, list) or len(pair) != 2 or not all(isinstance(v, str) and v.strip() for v in pair):
                issues.append({"type": "invalid_bibliography", "file": name, "id": key})
                continue
            parsed = urlsplit(pair[1])
            if parsed.scheme not in ("https", "http") or not parsed.hostname:
                issues.append({"type": "invalid_url_syntax", "file": name, "id": key})
            urls[pair[1]] += 1
        for a in articles:
            ident = a["id"]
            titles[a["title"]] += 1
            by_era.update(set(a["eras"]))
            by_category[a["category"]] += 1
            sections += len(a["sections"])
            links += len(a["related"])
            if not a["sources"]:
                issues.append({"type": "no_bibliography", "id": ident})
            loc = a.get("location")
            if loc is not None and (not isinstance(loc, list) or len(loc) != 2 or not all(isinstance(v, (int,float)) and math.isfinite(v) for v in loc) or not (-180 <= loc[0] <= 180 and -90 <= loc[1] <= 90)):
                issues.append({"type": "invalid_coordinate", "id": ident})
            anchors[ident] = loc
        if name != "encyclopedia.v0.13.json":
            for row in d["articles"]:
                anchor = row.get("anchor", "")
                if isinstance(anchor, str) and anchor.startswith("article:"):
                    target = anchor.removeprefix("article:")
                    if target not in anchors or anchors[target] != row["article"].get("location"):
                        issues.append({"type": "inherited_anchor_mismatch", "id": row["article"]["id"], "anchor": anchor})
    return {"scope": "offline structural audit; URL reachability, rights and claim-level evidence not verified",
            "articles": total, "sections": sections, "directed_links": links, "bibliography_entries": references,
            "distinct_url_strings": len(urls), "duplicate_title_strings": {k:v for k,v in titles.items() if v > 1},
            "era_memberships": dict(by_era), "categories": dict(by_category),
            "collections": collections, "issues": issues}

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output")
    args = p.parse_args()
    result = json.dumps(report(), ensure_ascii=False, indent=2, sort_keys=True)
    if args.output:
        from pathlib import Path
        path = Path(args.output)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(result + "\n", encoding="utf-8")
    else:
        print(result)

if __name__ == "__main__":
    main()
