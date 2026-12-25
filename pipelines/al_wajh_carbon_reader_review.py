"""D23-d: generate a local reader dossier, never a public release."""
import json
from pipelines.al_wajh_spatial_measurement_candidate import candidate_report
from pipelines.article_catalog import iter_catalog


def report():
    base = candidate_report(8)
    samples = [{k: v for k, v in x.items() if k != "cell_id"} for x in base["samples"]]
    levels = {}
    for level in range(16):
        d = base if level == 8 else candidate_report(level)
        if ([{k: v for k, v in x.items() if k != "cell_id"} for x in d["samples"]] != samples
                or d["source"] != base["source"] or d["public_dispatch_allowed"] is not False):
            raise ValueError("cross-resolution source drift")
        levels[str(level)] = d["cell_index"]
    article, = [a for _, _, rows in iter_catalog() for a in rows if a["id"] == base["article"]]
    section, = [x for x in article["sections"] if x["title"] == "المنهج"]
    return {
        "format": "satac-carbon-reader-review-v1", "source": base["source"],
        "article": {"id": article["id"], "title": article["title"], "section": section},
        "samples": samples, "levels": levels,
        "outside_reported_range": base["outside_reported_range"],
        "range_reconciled": False, "counts_reconciled": False,
        "publication_decision": None, "public_dispatch_allowed": False,
        "cell_statistic_asserted": False, "canonical_writes": 0,
    }


if __name__ == "__main__":
    print(json.dumps(report(), ensure_ascii=False))
