"""D15-b: bounded editorial context for the recorded multidomain batch.

Use existing article successors and add one independently sourced library
section. No new public claims, publication action or inferred relationships.
"""
import json

from pipelines.article_catalog import iter_catalog
from pipelines.h3_domestic_discovery import MANIFESTS
from pipelines.h3_growth import digest
from pipelines.multidomain_knowledge import report as knowledge_report
from pipelines.stage_h3_domestic_enrichment import stage as stage_recorded
from pipelines.stage_h3_bukhara_enrichment import _stage_preview

LIBRARY = "hejaz_waqf_libraries"
LIBRARY_SECTION = {
    "title": "المكتبة المحمودية وانتقال المؤلفات",
    "text": "يذكر وصف سعوديبيديا للمكتبة المحمودية بالمدينة المنورة، المنشور سنة 2023، ضمن مقتنياتها نسخة من معجم ما استعجم من أسماء البلدان للبكري الأندلسي مؤرخة بالنسخ سنة 669هـ، ونسخة من القاموس المحيط للفيروز آبادي مؤرخة بالنسخ سنة 1016هـ. ويتيح المثال تتبع انتقال المؤلفات بين البيئات الثقافية عبر نسخها الخطية. لا تؤرخ سنتا النسخ تأليف العملين، ولا تثبتان مكان النسخ أو رحلة المؤلفين إلى المدينة. لم تُقابل النسختان بفهرس أصلي أو صور الأوراق في هذا السجل."
}
GROUPS = (
    ("qasim_formation_ordinal", "qassim-rock-units", "آثار الكائنات وتفسير بيئات الترسيب",
     ("skolithos-ichnofacies", "cruziana-ichnofacies", "zoophycos-ichnofacies")),
    ("al_falah_schools", "falah-education", "التأسيس واستمرار المؤسسة الوقفية",
     ("al-falah-schools",)),
    ("falconry_heritage", "falconry-living-heritage", "المؤسسات وانتقال الخبرة بين الأجيال",
     ("saudi-falcons-club",)),
    (LIBRARY, None, LIBRARY_SECTION["title"],
     ("mahmudiyah-library", "al-bakri-andalusi", "bakri-mujam-mastajam",
      "bakri-mujam-mahmudiyah-669ah", "al-firuzabadi", "firuzabadi-qamus",
      "qamus-mahmudiyah-1016ah")),
)


def association_specs():
    """Reproduce the exact release-bound descriptors used by the API."""
    record=knowledge_report()
    claims={c["subject"]:c for c in record["claims"] if c["predicate"]=="NAME"}
    kinds={e["key"]:e["kind"] for e in record["entities"]}
    runs={run["seed_id"]:run for path in MANIFESTS
          for run in json.loads(path.read_bytes())["runs"]}
    result={}
    for slug,seed,title,keys in GROUPS:
        if seed is None:
            section=LIBRARY_SECTION
            if any(run["article_id"]==slug for run in runs.values()):
                raise ValueError("library article already has recorded successor; reconcile")
        else:
            run=runs[seed]
            if run["article_id"]!=slug:
                raise ValueError("article context mismatch")
            section=next(s for s in run["sections"] if s["title"]==title)
        fingerprint=digest({"title":section["title"],"text":section["text"]})
        result[slug]=tuple((key,kinds[key],digest(claims[key]),title,fingerprint) for key in keys)
    if sum(len(rows) for rows in result.values())!=len(claims):
        raise ValueError("incomplete recorded associations")
    return result


def stage_library(conn, expected_version):
    association_specs()
    original,bibliography=next((a,d["sources"]) for _,d,rows in iter_catalog()
                               for a in rows if a["id"]==LIBRARY)
    source=next(c["source"] for c in knowledge_report()["claims"]
                if c["subject"]=="mahmudiyah-library" and c["predicate"]=="NAME")
    key="d15_mahmudiyah"
    bib={k:bibliography[k] for k in original["sources"]}
    if key in bib or any(s["title"]==LIBRARY_SECTION["title"] for s in original["sections"]):
        raise ValueError("library successor basis changed")
    if any(v[1]==source["url"] for v in bib.values()):
        raise ValueError("source already present; reconcile")
    bib[key]=[source["title"],source["url"]]
    article={**original,"sections":[*original["sections"],LIBRARY_SECTION],
             "sources":[*original["sources"],key]}
    manifest={"format":"satac-multidomain-editorial-v1","target_article":LIBRARY,
              "sections":[LIBRARY_SECTION],"sources":{"mah":source}}
    preview={"target_article":LIBRARY,"article_preview":article,
             "bibliography_preview":bib}
    return _stage_preview(conn,expected_version,preview,manifest)


def stage(conn,slug,expected_version):
    association_specs()
    for article,seed,_,_ in GROUPS:
        if article==slug:
            return stage_library(conn,expected_version) if seed is None else stage_recorded(conn,seed,expected_version)
    raise ValueError("unknown recorded editorial context")
