"""Bounded, sampled H3 viewport preview; not exhaustive polygon coverage."""
import argparse
import itertools
import json
import math

MERCATOR_LIMIT = 85.05112878
SAMPLE_AXIS = 12
MAX_SAMPLES = SAMPLE_AXIS**2 + 1
MAX_CELLS = 1024
# Rounded mean hexagon areas, km2, for planning only; not hard area bounds.
MEAN_AREAS = (4357449,609788,86802,12393,1770.35,252.9,36.129,5.1613,
              .737328,.105333,.015048,.00215,.000307092,.00004387,.000006267,.000000895)


def normalize_bounds(bounds):
    if not isinstance(bounds,(tuple,list)) or len(bounds)!=4 or not all(
        type(v) in (float,int) and math.isfinite(v) for v in bounds):
        raise ValueError('expected finite west,south,east,north')
    w,s,e,n = bounds
    if not (-540<=w<=540 and -540<=e<=540 and -90<=s<n<=90):
        raise ValueError('invalid viewport extent')
    span = e-w
    if span<0 and -180<=w<=180 and -180<=e<=180:
        span += 360
    if not 0<span<=360:
        raise ValueError('invalid longitude span')
    west = (w+180)%360-180
    south,north=max(s,-MERCATOR_LIMIT),min(n,MERCATOR_LIMIT)
    if south>=north:
        raise ValueError('viewport outside Mercator limits')
    return [west,south,west+span,north]


def plan_viewport(bounds,zoom):
    if type(zoom) not in (float,int) or not math.isfinite(zoom) or not 0<=zoom<=24:
        raise ValueError('zoom must be finite and between 0 and 24')
    w,s,e,n=normalize_bounds(bounds)
    requested=min(15,max(0,math.floor((zoom+1.6)/1.4)))
    area=6371.00718**2*math.radians(e-w)*(math.sin(math.radians(n))-math.sin(math.radians(s)))
    effective=requested
    while effective>0 and area/MEAN_AREAS[effective]>144:
        effective-=1
    # Midpoints of a regular lon/lat lattice plus viewport center; not equal-area sampling.
    def wrap(lon):
        return (lon+180)%360-180
    points=[[wrap(w+(e-w)*(i+.5)/SAMPLE_AXIS),s+(n-s)*(j+.5)/SAMPLE_AXIS]
            for i in range(SAMPLE_AXIS) for j in range(SAMPLE_AXIS)]
    points.append([wrap((w+e)/2),(s+n)/2])
    return {'bounds_unwrapped':[w,s,e,n],'zoom':zoom,'requested_resolution':requested,
            'effective_resolution':effective,'estimated_mean_cell_count':area/MEAN_AREAS[effective],
            'sampling_points':points,'sampling_count':len(points),'max_cells':MAX_CELLS,
            'latitude_clipped':s!=bounds[1] or n!=bounds[3],
            'coverage':'sampled_not_exhaustive','crosses_antimeridian':e>180,
            'geometry_semantics':'raw_H3_vertices_not_render_ready_GeoJSON'}


def preview(bounds,zoom,point_cell,grid_disk,cell_data):
    """Injected H3 adapters. One-ring only; bounded even when zoom and extent disagree."""
    plan=plan_viewport(bounds,zoom)
    res=plan['effective_resolution']
    seeds={point_cell(p,res) for p in plan['sampling_points']}
    ids=set(seeds)
    for seed in sorted(seeds):
        disk=list(itertools.islice(grid_disk(seed,1),8))
        if len(disk)>7 or seed not in disk:
            raise ValueError('unexpected H3 one-ring result')
        ids.update(disk)
        if len(ids)>MAX_CELLS:
            raise ValueError('cell budget exceeded')
    rows=[]
    for cell in sorted(ids):
        row=cell_data(cell)
        if row['cell_id']!=cell or row['resolution']!=res:
            raise ValueError('adapter returned a different cell or resolution')
        rows.append({'cell_id':cell,'resolution':res,'center_lonlat':row['center_lonlat'],
                     'boundary_lonlat':row['boundary_lonlat'],'area_km2':row['area_km2'],
                     'crosses_antimeridian':row['crosses_antimeridian'],
                     'role':'sample_hit' if cell in seeds else 'neighbor_halo',
                     'spatial_domain':'unclassified','knowledge_coverage':'not_assessed'})
    return {'grid_version':'satac-h3-v1','plan':plan,'seed_cells':len(seeds),
            'cell_count':len(rows),'cells':rows,'complete_coverage':False,
            'render_ready':False,'local_presence_asserted':False}


def h3_preview(bounds,zoom):
    import h3
    from pipelines.h3_foundation import load_spec,point_cell,cell_info
    load_spec()
    return preview(bounds,zoom,point_cell,h3.grid_disk,lambda c:cell_info(c,0))


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--bounds',nargs=4,type=float,required=True,metavar=('W','S','E','N'))
    p.add_argument('--zoom',type=float,required=True)
    p.add_argument('--plan-only',action='store_true')
    args=p.parse_args()
    result=plan_viewport(args.bounds,args.zoom) if args.plan_only else h3_preview(args.bounds,args.zoom)
    print(json.dumps(result,ensure_ascii=False,indent=2,sort_keys=True))


if __name__=='__main__':
    main()
