"""Resource-isolated H3 polygon-overlap candidates, not render-ready viewport geometry."""
import argparse
import json
import subprocess
import sys

from pipelines.h3_viewport import MAX_CELLS, plan_viewport

MEMORY_BYTES = 512 * 1024 * 1024
CPU_SECONDS = 3
TIMEOUT_SECONDS = 5
MAX_ATTEMPTS = 4


def polygons(bounds):
    """Split unwrapped bounds at <=60 degree intervals and the dateline.

    Polygon semantics belong to H3, not a geodesic or projected viewport.
    Input/output ordering: bounds lon/lat, H3 polygon vertices lat/lon.
    """
    w,s,e,n = bounds
    def cuts(a,b,meridians=()):
        out=[a]+sorted(x for x in meridians if a<x<b)+[b]
        result=[a]
        for end in out[1:]:
            while end-result[-1]>60:
                result.append(result[-1]+60)
            result.append(end)
        return result
    xs=cuts(w,e,(180,)); ys=cuts(s,n)
    result=[]
    for left,right in zip(xs,xs[1:]):
        shift=360 if left>=180 else 0
        left,right=left-shift,right-shift
        for bottom,top in zip(ys,ys[1:]):
            result.append([[bottom,left],[bottom,right],[top,right],[top,left]])
    return result


def worker(request):
    """Only runs in the isolated subprocess; failure never emits partial success."""
    import resource
    resource.setrlimit(resource.RLIMIT_AS,(MEMORY_BYTES,MEMORY_BYTES))
    resource.setrlimit(resource.RLIMIT_CPU,(CPU_SECONDS,CPU_SECONDS))
    import h3
    from pipelines.h3_foundation import load_spec,resolution
    load_spec()
    res=resolution(request['resolution'])
    # Level zero is a bounded global fallback (122 cells); no polygon coverage claim.
    if res==0:
        return {'status':'ok','ids':sorted(h3.get_res0_cells()),'mode':'global_base_cells'}
    ids=set()
    for ring in request['polygons']:
        shape=h3.LatLngPoly(*[ring])
        part=h3.h3shape_to_cells_experimental(shape,res,contain='bbox_overlap')
        ids.update(part)
        if len(ids)>MAX_CELLS:
            return {'status':'over_budget'}
    return {'status':'ok','ids':sorted(ids),'mode':'h3_bbox_overlap_candidates'}


def isolated_call(request):
    try:
        p=subprocess.run([sys.executable,'-m','pipelines.h3_coverage','--worker'],
                         input=json.dumps(request),text=True,capture_output=True,
                         timeout=TIMEOUT_SECONDS,check=False)
    except subprocess.TimeoutExpired:
        return {'status':'worker_timeout'}
    if p.returncode!=0:
        return {'status':'worker_failed','exit_code':p.returncode}
    try:
        value=json.loads(p.stdout)
    except (ValueError,TypeError):
        return {'status':'invalid_worker_response'}
    return value if isinstance(value,dict) else {'status':'invalid_worker_response'}


def coverage(bounds,zoom,run=isolated_call):
    plan=plan_viewport(bounds,zoom)
    # At most 4 attempts; final attempt is bounded global resolution zero.
    r=plan['effective_resolution']
    levels=list(dict.fromkeys([max(0,r-i) for i in range(MAX_ATTEMPTS-1)]+[0]))
    rings=polygons(plan['bounds_unwrapped'])
    attempts=[]
    for res in levels:
        answer=run({'resolution':res,'polygons':rings})
        status=answer.get('status')
        attempts.append({'resolution':res,'status':status})
        if status=='over_budget':
            continue
        if status!='ok':
            break  # unavailable dependency, timeout, or malformed worker is not success
        ids=answer.get('ids'); mode=answer.get('mode')
        expected='global_base_cells' if res==0 else 'h3_bbox_overlap_candidates'
        if (mode!=expected or not isinstance(ids,list) or not ids or len(ids)>MAX_CELLS
            or not all(isinstance(x,str) and x for x in ids) or len(set(ids))!=len(ids)
            or (res==0 and len(ids)!=122)):
            attempts[-1]['status']='invalid_worker_response'
            break
        return {'status':'candidate_set','grid_version':'satac-h3-v1','resolution':res,
                'cell_ids':sorted(ids),'cell_count':len(ids),'mode':mode,'attempts':attempts,
                'complete_viewport_coverage':False,'render_ready':False,
                'spatial_domain':'unclassified','knowledge_coverage':'not_assessed'}
    return {'status':'unavailable','grid_version':'satac-h3-v1','cell_ids':[],
            'attempts':attempts,'complete_viewport_coverage':False,'render_ready':False}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--worker',action='store_true')
    p.add_argument('--bounds',nargs=4,type=float)
    p.add_argument('--zoom',type=float)
    args=p.parse_args()
    if args.worker:
        result=worker(json.load(sys.stdin))
    else:
        if args.bounds is None or args.zoom is None:
            p.error('--bounds and --zoom required')
        result=coverage(args.bounds,args.zoom)
    print(json.dumps(result,ensure_ascii=False,sort_keys=True))
    if result['status']=='unavailable':
        raise SystemExit(1)


if __name__=='__main__':
    main()
