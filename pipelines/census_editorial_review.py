"""D12-a review-only editorial paths from the recorded census article.

Reuse explicit catalog references, not inferred historical or causal relations.
No network, database, release membership, or research dispatch.
"""
import json

from pipelines.article_catalog import ROOT, iter_catalog
from pipelines.census_measurement_candidate import candidate_report
from pipelines.scope_revisions import git_blob

ANCHOR="saudi_census_1974"
COLLECTIONS={
    "foundation_knowledge.v1.json":"47585ed331182a4368818eacc96c673ac4adaea8",
    "contemporary_saudi.v1.json":"47811f556cb7edf186bff7ca3507a0429eded70a",
}
# Curated questions, not factual assertions. Ordering is explicit and reviewable.
LINKS=(
    ("saudi_census","كيف تختلف قراءة التعداد عن التقدير السكاني؟","متابعة موضوع القياس السكاني وتعريفاته","التعريف"),
    ("riyadh_urban","كيف نقرأ تحولات العاصمة في ضوء شواهد العمران؟","انتقال من القياس الوطني إلى موضوع عمراني محلي، لا توزيع للأعداد الوطنية","النسيج"),
    ("saudi_development_plans","كيف نقيس نتائج خطط التنمية؟","متابعة منهجية حول المؤشرات وقياس الأثر","القياس"),
    ("women_education","كيف ندرس تغير فرص التعليم؟","متابعة موضوعية حول مؤشرات المجتمع والتعليم","المجتمع"),
)


def editorial_review():
    measurement=candidate_report()
    catalog={}
    for name,data,articles in iter_catalog():
        if name not in COLLECTIONS:
            continue
        if git_blob(ROOT/name)!=COLLECTIONS[name]:
            raise ValueError("editorial collection differs from pinned review basis")
        for article in articles:
            catalog[article["id"]]=(name,article,data["sources"])
    _,anchor,_=catalog[ANCHOR]
    if measurement["origin"]["article_id"]!=ANCHOR:
        raise ValueError("measurement anchor mismatch")
    if anchor["related"]!=[row[0] for row in LINKS]:
        raise ValueError("editorial references changed")
    paths=[]
    for target,question,reason,section in LINKS:
        name,article,sources=catalog[target]
        matches=[s for s in article["sections"] if s["title"]==section]
        if len(matches)!=1:
            raise ValueError("editorial excerpt unavailable")
        paths.append({
            "target":target,"question":question,"reason":reason,
            "basis":{"kind":"catalog_related_reference","from":ANCHOR,"to":target,
                     "collection":name,"git_blob":COLLECTIONS[name]},
            "title":article["title"],"summary":article["summary"],"excerpt":matches[0],
            "references":[{"title":sources[key][0],"url":sources[key][1]} for key in article["sources"]],
            "historical_relation_asserted":False,"causality_asserted":False,
            "local_presence_asserted":False,
        })
    return {"version":"satac-census-editorial-review-v1","measurement":measurement,
            "anchor":ANCHOR,"ranking_rule":"curated_catalog_order_v1","paths":paths,
            "release_id":None,"public_dispatch_allowed":False,"publication_decision":None}


if __name__=="__main__":
    print(json.dumps(editorial_review(),ensure_ascii=False,indent=2,sort_keys=True))
