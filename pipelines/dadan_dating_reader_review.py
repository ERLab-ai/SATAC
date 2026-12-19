"""D24-d isolated reader dossier, never a public release."""
import json
from pipelines.dadan_dating_candidate import report as dating_report
from pipelines.h3_domestic_discovery import MANIFEST, replay


def report():
    dating = dating_report()
    row, = replay(path=MANIFEST.with_name("h3-domestic-dadan-palm.v1.json"))["results"]
    a = row["article_preview"]
    if (row["seed_id"], a["id"], row["new_source_count"]) != (
            "dadan-palm-archaeobotany", dating["article"], 1):
        raise ValueError("reader article basis drift")
    titles = ("حملة تل السليمية والسياق الأثري النباتي", "البقايا النباتية والتأريخ المعاير")
    sections = a["sections"][-2:]
    if tuple(x["title"] for x in sections) != titles or row["publication_decision"] is not None:
        raise ValueError("reader section basis drift")
    return {"format":"satac-dadan-reader-review-v1", "dating":dating,
            "article":{"id":a["id"],"title":a["title"],"sections":sections,
                       "bibliography":row["bibliography_preview"]},
            "publication_decision":None,"public_dispatch_allowed":False}


if __name__ == "__main__":
    print(json.dumps(report(), ensure_ascii=False))
