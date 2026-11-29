"""Offline, sparse H3 knowledge growth planning; never executes searches or publishes."""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path

from pipelines.article_catalog import ROOT, iter_catalog
from pipelines.h3_foundation import load_spec, cell_info, point_cell, direct_levels, valid_cell, build_sparse, VERSION
from pipelines.spatial_knowledge_index import load_registry, review_state

PLAN_VERSION = "h3-growth-v1"
MAX_TASKS = 24


def digest(value):
    return hashlib.sha256(json.dumps(value,ensure_ascii=False,sort_keys=True,
        separators=(",",":")).encode("utf-8")).hexdigest()


def build(root=ROOT):
    load_spec()
    registry=load_registry()
    rows={}
    by_cell=defaultdict(list)
    for name,data,articles in iter_catalog(root):
        for a in articles:
            roots=registry["category_roots"][a["category"]]
            ident=a["id"]
            if ident in rows:
                raise ValueError("duplicate article identity")
            anchor=a.get("location")
            cells=direct_levels(anchor) if anchor is not None else []
            rows[ident]={"article_id":ident,"collection":name,"title":a["title"],
                         "domain_ids":sorted(roots),"thematic_eras":sorted(a["eras"]),
                         "anchor":anchor,"direct_level_cells":cells,
                         "article_fingerprint":digest(a),
                         "source_fingerprint":digest([data["sources"][k] for k in a["sources"]]),
                         "role":"reference_anchor_only","local_presence_asserted":False,
                         "temporal_extent_asserted":False}
            for cell in cells:
                by_cell[cell].append(ident)
    return {"registry":registry,"rows":rows,
            "by_cell":{k:sorted(v) for k,v in sorted(by_cell.items())},
            "catalog_fingerprint":digest(rows),"registry_fingerprint":digest(registry)}


def context(index,cell):
    info=cell_info(valid_cell(cell),1)
    def summary(k,relation):
        ids=index["by_cell"].get(k,[])
        rows=[index["rows"][a] for a in ids]
        return {"cell_id":k,"relation":relation,"reference_article_ids":ids,
                "domain_memberships":dict(sorted(Counter(d for r in rows for d in r["domain_ids"]).items())),
                "thematic_era_memberships":dict(sorted(Counter(e for r in rows for e in r["thematic_eras"]).items())),
                "role":"reference_anchor_only","coverage":review_state("not_explored"),
                "local_presence_asserted":False,"temporal_extent_asserted":False}
    local=summary(cell,"selected")
    horizontal=[summary(k,"same_resolution_neighbor") for k in info["neighbor_ids"]]
    vertical=[]
    if info["logical_parent_id"]:
        vertical.append(summary(info["logical_parent_id"],"logical_parent"))
    vertical.extend(summary(k,"logical_child") for k in info["logical_child_ids"])
    return {"grid_version":VERSION,"cell_id":cell,"resolution":info["resolution"],
            "center_lonlat":info["center_lonlat"],"local":local,"horizontal":horizontal,
            "vertical":vertical,"hierarchy_semantics":"logical_not_exact_geometric_containment",
            "reference_assignment":"direct_point_lookup_at_each_resolution",
            "spatial_domain":"unclassified"}


def ancestors(defs,ident):
    parents=defs[ident]["parents"]
    return {ident} if not parents else set().union(*(ancestors(defs,p) for p in parents))


def task(index,cell,definition_id,spatial_scope="cell",temporal_scope="all",place_terms=()):
    info=cell_info(valid_cell(cell),1)
    defs={d["id"]:d for d in index["registry"]["definitions"]}
    if definition_id not in defs:
        raise ValueError("unknown definition")
    d=defs[definition_id]
    if spatial_scope not in d["spatial_scopes"]:
        raise ValueError("invalid spatial scope")
    if temporal_scope not in ("all","deep","historical") or (
        d["temporal_scope"]!="all" and temporal_scope not in ("all",d["temporal_scope"])):
        raise ValueError("incompatible temporal scope")
    ids=[cell] if spatial_scope=="cell" else info["neighbor_ids"] if spatial_scope=="neighbor" else []
    refs=sorted({a for k in ids for a in index["by_cell"].get(k,[])})
    roots=ancestors(defs,definition_id)
    hints=[a for a in refs if roots.intersection(index["rows"][a]["domain_ids"])]
    # Domain membership is a discovery hint, not proof of a child definition or period.
    terms=list(dict.fromkeys(t.strip() for t in place_terms if isinstance(t,str) and t.strip()))
    scope={"plan_version":PLAN_VERSION,"grid_version":VERSION,
           "registry_version":index["registry"]["version"],"definition_id":definition_id,
           "definition_version":d["version"],"cell_id":cell,"resolution":info["resolution"],
           "spatial_scope":spatial_scope,"temporal_scope":temporal_scope,
           "target_cell_ids":ids,"place_terms":terms,
           "terms":{lang:list(dict.fromkeys([d["labels"][lang],*d["aliases"][lang]])) for lang in ("ar","en")},
           "source_hints":d["source_hints"]}
    siblings=sorted(k for k,v in defs.items() if k!=definition_id and set(v["parents"]) & set(d["parents"]))
    return {**scope,"task_id":digest(scope),"catalog_fingerprint":index["catalog_fingerprint"],
            "registry_fingerprint":index["registry_fingerprint"],
            "domain_hint_article_ids":hints,"parent_definition_ids":d["parents"],
            "child_definition_ids":sorted(k for k,v in defs.items() if definition_id in v["parents"]),
            "sibling_definition_ids":siblings,
            "coverage":review_state("not_explored"),"state":"planned","executed":False,
            "publication_decision":None,"local_presence_asserted":False,
            "temporal_extent_asserted":False,
            "needs_grounded_place_terms":not terms,"external_target_required":spatial_scope in ("regional","external")}


def queue(index,res=4,limit=6,root=ROOT):
    if type(limit) is not int or not 1<=limit<=MAX_TASKS:
        raise ValueError("limit must be 1..24")
    sparse=build_sparse(res,root)
    centers={r["cell_id"] for r in sparse["legacy_center_links"]}
    occupied={k for r in index["rows"].values() for k in r["direct_level_cells"][res:res+1]}
    pool=sorted(centers|occupied)
    empty=sorted(centers-occupied)
    # Explicit deterministic alternation. Not a measured value/cost ranking.
    represented=sorted(occupied,key=lambda k:(len(index["by_cell"][k]),k))
    buckets=[empty,represented]
    chosen=[]
    while len(chosen)<min(limit,len(pool)):
        progressed=False
        for b in buckets:
            if b and len(chosen)<limit:
                chosen.append(b.pop(0))
                progressed=True
        if not progressed:
            break
    leaves=sorted((d for d in index["registry"]["definitions"] if d["parents"]),key=lambda d:d["id"])
    tasks=[]
    for i,cell in enumerate(chosen):
        definition=leaves[i%len(leaves)]
        tasks.append(task(index,cell,definition["id"],"cell",definition["temporal_scope"]))
    return {"plan_version":PLAN_VERSION,"resolution":res,"catalog_fingerprint":index["catalog_fingerprint"],
            "selection_pool_cells":len(pool),"pool_with_reference_anchors":len(occupied),
            "pool_without_reference_anchors":len(centers-occupied),
            "selection_rule":"alternate_no_anchor_and_low_anchor_count_then_cell_id",
            "tasks":tasks,"executed_searches":0,"completed_reviews":0,"new_knowledge":0}


def report(index):
    return {"plan_version":PLAN_VERSION,"grid_version":VERSION,"registry_version":index["registry"]["version"],
            "catalog_fingerprint":index["catalog_fingerprint"],"registry_fingerprint":index["registry_fingerprint"],
            "articles":len(index["rows"]),"definitions":len(index["registry"]["definitions"]),
            "levels":[{"resolution":r,"reference_anchor_cells":len({a["direct_level_cells"][r] for a in index["rows"].values() if a["direct_level_cells"]})}
                      for r in range(16)],
            "direct_level_reference_links":sum(len(a["direct_level_cells"]) for a in index["rows"].values()),
            "executed_searches":0,"completed_reviews":0,"new_knowledge":0,
            "materialized_global_grid":False}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--resolution",type=int,default=4,choices=range(16))
    p.add_argument("--limit",type=int,default=6)
    p.add_argument("--cell")
    p.add_argument("--definition")
    p.add_argument("--spatial-scope",choices=("cell","neighbor","regional","external"),default="cell")
    p.add_argument("--temporal-scope",choices=("all","deep","historical"),default="all")
    p.add_argument("--place-term",action="append",default=[])
    p.add_argument("--output",type=Path)
    a=p.parse_args()
    if a.definition and not a.cell:
        p.error("--definition requires --cell")
    index=build()
    data=report(index)
    if a.cell:
        data["context"]=context(index,a.cell)
        if a.definition:
            data["task"]=task(index,a.cell,a.definition,a.spatial_scope,a.temporal_scope,a.place_term)
    else:
        data["queue"]=queue(index,a.resolution,a.limit)
    raw=json.dumps(data,ensure_ascii=False,indent=2,sort_keys=True)+"\n"
    if a.output:
        a.output.parent.mkdir(parents=True,exist_ok=True)
        a.output.write_text(raw,encoding="utf-8")
    else:
        print(raw,end="")


if __name__=="__main__":
    main()
