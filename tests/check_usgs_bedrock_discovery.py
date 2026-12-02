"""Offline schema, completeness and source-code preservation tests."""
from shapely.geometry import box, Polygon, mapping
from pipelines.discover_usgs_bedrock import inspect_batch, inventory, schema_codes


def rejects(fn):
    try: fn()
    except ValueError: return
    raise AssertionError("invalid source accepted")


def main():
    schema={"geometryType":"esriGeometryPolygon","objectIdField":"OBJECTID","typeIdField":"GLG",
            "fields":[{"name":k,"type":v} for k,v in (("OBJECTID","esriFieldTypeOID"),("GEO2BG_","esriFieldTypeInteger"),("GEO2BG_ID","esriFieldTypeInteger"),("GLG","esriFieldTypeString"))],
            "types":[{"id":"pC","name":"pC Precambrian"},{"id":"H2O","name":"Water"},{"id":"MzCzi","name":"same label"},{"id":"MzCzv","name":"same label"}]}
    codes=schema_codes(schema)
    geom=[box(40,20,41,21),box(40,20,41,21),box(70,20,71,21),Polygon([(40,20),(41,21),(40,21),(41,20),(40,20)]),box(40,20,41,21)]
    glg=["pC","H2O",None,"MzCzi","unknown"]
    features=[{"type":"Feature","properties":{"OBJECTID":i,"GEO2BG_":None,"GEO2BG_ID":i,"GLG":code},"geometry":mapping(g)} for i,(g,code) in enumerate(zip(geom,glg),1)]
    data={"type":"FeatureCollection","features":features}
    ids=inventory({"objectIdFieldName":"OBJECTID","objectIds":[5,1,2,4,3]})
    rows=inspect_batch(data,ids,codes)
    assert [r["geometry_status"] for r in rows]==["intersects_window","intersects_window","outside_window","invalid_geometry_excluded","intersects_window"]
    assert [r["code_status"] for r in rows]==["known_legend_code","water_code","unmapped_code","known_legend_code","unmapped_code"]
    assert rows[2]["glg"] is None and rows[3]["glg"]=="MzCzi"
    assert codes["MzCzi"]==codes["MzCzv"] and len(codes)==4
    rejects(lambda: inspect_batch(data,ids+[6],codes))
    rejects(lambda: inspect_batch({**data,"exceededTransferLimit":True},ids,codes))
    rejects(lambda: inventory({"objectIdFieldName":"OBJECTID","objectIds":[1,1]}))
    rejects(lambda: schema_codes({**schema,"typeIdField":"wrong"}))
    print("PASS: bedrock schema, ID completeness, invalid geometry quarantine, water code and unmapped code preservation")


if __name__=="__main__": main()
