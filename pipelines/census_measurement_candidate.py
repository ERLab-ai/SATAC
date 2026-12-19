"""Adapt the pinned census dossier to the D11-d observation contract.

No canonical IDs are invented, and no duplicated values are maintained here.
"""
import json
from pathlib import Path
from pipelines.census_transformation_review import review
from pipelines.measurement_candidate import FORMAT, validate, compare

REGISTRY=Path(__file__).resolve().parents[1]/"ontology/knowledge_definitions.v1.json"
GROUPS={"total":"إجمالي السكان وفق الجدول","saudi":"السعوديون وفق تصنيف الجدول",
        "non_saudi":"غير السعوديين وفق تصنيف الجدول"}


def candidate_report():
    dossier=review()
    registry=json.loads(REGISTRY.read_bytes())
    definitions={r["id"]:r["version"] for r in registry["definitions"]}
    records=[]
    for row in dossier["observations"]:
        for group,label in GROUPS.items():
            record={"version":FORMAT,
                    "subject":{"reference_key":"saudi_census_reporting_population",
                               "entity_id":None,"label":"السكان في النطاق المرجعي للتعداد السعودي"},
                    "metric":{"definition_id":"population","definition_version":1,
                              "quantity":"reported_population_count","unit":"persons","kind":"count"},
                    "scope":{"key":"national_census_reporting_scope",
                             "description":"النطاق الوطني وفق قواعد الإسناد السكاني للتعداد؛ لا هندسة أو توزيع محلي مفترض"},
                    "stratum":{"key":group,"description":label},
                    "time":{"kind":"reference_year","from":row["year"],"to":row["year"],
                            "original_text":row["year"]},
                    "method":{"key":"census_method_details_"+row["year"],
                              "description":"عدد منقول عن التعداد؛ منهج العد مذكور إجمالًا في ملحق المصدر، وتكافؤ تفاصيل الدورتين غير متحقق"},
                    "value":str(row[group]),"missing_reason":None,"uncertainty":None,
                    "source":{"key":"glmm","locator":"Table: "+row["year"]+" / "+group+" / total; Annexed Note 1",
                              "basis":"secondary_report"}}
            records.append(validate(record,definitions))
    differences={}
    for group in GROUPS:
        pair=[r for r in records if r["stratum"]["key"]==group]
        differences[group]=compare(*pair,definitions)
        if differences[group]["difference"]!=str(dossier["difference_persons"][group]):
            raise ValueError("dossier comparison differs")
    return {"version":"satac-census-measurement-candidate-report-v1",
            "origin":dossier["origin"],"source":dossier["source"],"limitations":dossier["limitations"],
            "observations":records,"comparisons":differences,"canonical_claim_versions":None,
            "transformation_candidate_created":False,"canonical_writes":0,
            "publication_decision":None,"public_dispatch_allowed":False}


if __name__=="__main__":
    print(json.dumps(candidate_report(),ensure_ascii=False,indent=2,sort_keys=True))
