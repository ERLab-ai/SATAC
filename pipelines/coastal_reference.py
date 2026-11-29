"""Audit the supplied v0.13 archive; center samples are not polygon coverage."""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
import math
from pathlib import Path
from zipfile import ZipFile

PREFIX = 'SATAC_Geology/'
PINNED = {
    'data/worldtiles.json': '4c8e268ba75045b73be09b4f2bcabffd955479493b5a6a7bbee4fc21b212b0ed',
    'data/cell_metrics.json': 'a9330962f405beaea3786a1bb5626c2e2a4db9555bd2a8a64bd4c6126141491f',
    'prepare_world.py': 'ecd9ec87c9f34180628e6c27d1fae392bea69e0fc154da5bdfaddb932618c7eb',
    'prepare_cells.py': 'fc9334c309702a76a29e15827bd0ba8381e3b89fd1971d6c643cdda6be9d254d',
}
RADIUS = .72


def neighbors(c, t):
    return {(c, t-1), (c, t+1)} | {
        (c+dc, t+dt) for dc in (-1, 1) for dt in (c % 2-1, c % 2)}


def center(c, t):
    return [c*1.5*RADIUS*.36-180, 90-(t+(c % 2)*.5)*math.sqrt(3)*RADIUS*.36]


def read_archive(path):
    with ZipFile(path) as z:
        data = {}
        for name, digest in PINNED.items():
            raw = z.read(PREFIX+name)
            if hashlib.sha256(raw).hexdigest() != digest:
                raise ValueError('pinned archive member mismatch: '+name)
            if name.endswith('.json'):
                data[name] = json.loads(raw)
    return data['data/worldtiles.json'], data['data/cell_metrics.json']


def samples(world, metrics):
    if world['radius'] != RADIUS or metrics['radius'] != RADIUS or world['bbox'] != [510,95,765,290]:
        raise ValueError('unexpected legacy grid')
    dy = math.sqrt(3)*RADIUS
    land = set()
    for x,y,_ in world['land']:
        c = round(x/(1.5*RADIUS))
        t = round(y/dy-(c % 2)*.5)
        if abs(x-c*1.5*RADIUS) > .00051 or abs(y-(t+(c % 2)*.5)*dy) > .00051:
            raise ValueError('legacy center does not match grid')
        land.add((c,t))
    full = {(c,t) for c in range(math.floor(510/(1.5*RADIUS)), math.ceil(765/(1.5*RADIUS)))
            for t in range(math.floor(95/dy),math.ceil(290/dy))}
    if len(full) != world['count'] or len(land) != len(world['land']) or len(land) != world['landCount'] or not land <= full:
        raise ValueError('legacy visual inventory mismatch')
    region = {k for k in full if 34<=center(*k)[0]<=60 and 12<=center(*k)[1]<=34}
    known = {(r[0],r[1]) for r in metrics['rows']}
    if len(known) != len(metrics['rows']) or region & land != known:
        raise ValueError('metric land-center set differs from archive')
    result = []
    for k in sorted(region):
        ns = neighbors(*k)
        if not ns <= full:
            raise ValueError('sample neighborhood outside original visual grid')
        is_land = k in land
        mixed = bool(ns-land) if is_land else bool(ns & land)
        result.append({'legacy_grid_version':'cells-v0.13','sample_id':f'{k[0]},{k[1]}',
                       'center_lonlat':center(*k),'mask_center':'land' if is_land else 'nonland',
                       'opposite_class_neighbor':mixed,'has_metric_record':k in known,
                       'role':'inherited_center_sample_only'})
    return result


def summary(rows):
    c = Counter((r['mask_center'],r['opposite_class_neighbor']) for r in rows)
    return {'sample_count':len(rows),'land_centers':c['land',True]+c['land',False],
            'nonland_centers':c['nonland',True]+c['nonland',False],
            'land_centers_with_opposite_neighbor':c['land',True],
            'nonland_centers_with_opposite_neighbor':c['nonland',True],
            'land_centers_without_opposite_neighbor':c['land',False],
            'nonland_centers_without_opposite_neighbor':c['nonland',False],
            'metric_records_matched':sum(r['has_metric_record'] for r in rows),
            'scope':'34–60 E; 12–34 N; inherited modern center mask; nonland includes inland water/other nonland',
            'classification':'center_samples_not_land_sea_polygon_classification',
            'source_sha256':PINNED}


def aggregate_h3(rows, resolution, point_cell):
    """Inject H3 point lookup; group samples, never infer an area fraction."""
    if type(resolution) is not int or not 0<=resolution<=15:
        raise ValueError('invalid resolution')
    groups = defaultdict(Counter)
    for r in rows:
        groups[point_cell(r['center_lonlat'],resolution)][r['mask_center']] += 1
    return [{'cell_id':k,'resolution':resolution,'land_center_samples':v['land'],
             'nonland_center_samples':v['nonland'],'sample_mix':bool(v['land'] and v['nonland']),
             'spatial_domain':'unclassified','area_fraction':None,
             'role':'inherited_center_samples_only'} for k,v in sorted(groups.items())]


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--archive',type=Path,required=True)
    p.add_argument('--resolution',type=int,choices=range(16))
    p.add_argument('--include-samples',action='store_true')
    p.add_argument('--output',type=Path)
    args=p.parse_args()
    rows=samples(*read_archive(args.archive))
    out=summary(rows)
    if args.include_samples:
        out['samples']=rows
    if args.resolution is not None:
        from pipelines.h3_foundation import load_spec,point_cell
        load_spec()
        out['h3_sample_groups']=aggregate_h3(rows,args.resolution,point_cell)
    raw=json.dumps(out,ensure_ascii=False,indent=2,sort_keys=True)+'\n'
    if args.output:
        args.output.write_text(raw,encoding='utf-8')
    else:
        print(raw,end='')


if __name__=='__main__':
    main()
