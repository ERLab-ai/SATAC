import type {FeatureCollection,MultiLineString} from 'geojson';
import {get,GridBusyError} from './api';
export type H3Display={grid_version:string;resolution:number;candidate_count:number;drawn_count:number;complete_viewport_coverage:false;geometry_semantics:string;data:FeatureCollection<MultiLineString,{id:string;resolution:number}>};
// A wide screen at low zoom can span more than one world even when copies are hidden.
export function normalizeDisplayBounds(bounds:number[]){
 const [w,s,e,n]=bounds;
 const span=e>=w?e-w:e-w+360;
 const west=((w+180)%360+360)%360-180;
 return [span>=360?-180:west,Math.max(-90,s),span>=360?180:west+span,Math.min(90,n)];
}
export function loadH3Viewport(bounds:number[],zoom:number,signal:AbortSignal){
 return get<H3Display>('/api/v1/h3/viewport',{bbox:normalizeDisplayBounds(bounds).join(','),zoom:String(zoom)},signal);
}

export type H3ReferencePoint={kind:string;id:string;name:string;location:[number,number];role:'reference_point_only'};
export type H3Place={release_id:string;grid_version:string;cell_id:string;resolution:number;area_km2:number;area_model:string;center_lonlat:[number,number];articles:import('./api').ArticleSummary[];article_role:'reference_anchor_only';reference_points?:H3ReferencePoint[];reference_points_role?:'reference_point_only';reference_points_truncated?:boolean;truncated:boolean;spatial_domain:'unclassified'};
export function loadH3Place(cell:string,release:string,era:string,signal:AbortSignal){return get<H3Place>('/api/v1/h3/cells/'+encodeURIComponent(cell)+'/articles',{release,era},signal);}
export function locateH3Point(lon:number,lat:number,resolution:number,signal:AbortSignal){return get<{grid_version:string;cell_id:string;resolution:number}>('/api/v1/h3/point',{lon:String(((lon+180)%360+360)%360-180),lat:String(lat),resolution:String(resolution)},signal);}

export type H3NaturalPoint={version_id:string;entity_id:string;name:string;language:string;scientific_note:string|null;location:[number,number];source_url:string;role:'reference_point_only'};
export type H3NaturalPage={release_id:string;cell_id:string;resolution:number;points:H3NaturalPoint[];scanned_source_points:number;next_after:string|null;complete:boolean;role:'reference_point_only';temporal_extent_asserted:false};
export function loadH3Natural(cell:string,release:string,after:string|null,signal:AbortSignal){
 const params:Record<string,string>={release,limit:'100'};
 if(after)params.after=after;
 return get<H3NaturalPage>('/api/v1/h3/cells/'+encodeURIComponent(cell)+'/natural-features',params,signal);
}

export type H3DatedPointRecord={claim_id:string;version_id:string;subject_id:string;predicate:string;object_id?:string;object_text?:string;scientific_note?:string;temporal?:{original_text?:string;precision_label?:string;start_low?:string;start_high?:string;end_low?:string;end_high?:string};references?:import('./api').Claim['references'];points:{geometry:{type:'Point';coordinates:[number,number]};role:'location';precision:string;uncertainty_m?:number}[]};
export type H3DatedPage={release_id:string;cell_id:string;resolution:number;as_of:string|null;from:string|null;to:string|null;certainty:string;role:'dated_claim_location_point';records:H3DatedPointRecord[];scanned_candidates:number;next_after:string|null;complete:boolean;local_presence_asserted:false;coverage:'location_points_only'};
export function loadH3DatedPoints(cell:string,release:string,time:import('./api').TimeFilter,after:string|null,signal:AbortSignal){
 return get<H3DatedPage>('/api/v1/h3/cells/'+encodeURIComponent(cell)+'/dated-points',{release,...time,after:after??undefined},signal);
}

export type H3DatedExtentRecord=Omit<H3DatedPointRecord,'points'>&{extents:{geometry_type:string;role:string;precision:string;uncertainty_m?:number;spatial_match:'intersects_including_boundary'}[]};
export type H3ExtentPage=Omit<H3DatedPage,'records'|'role'|'coverage'>&{records:H3DatedExtentRecord[];role:'dated_claim_reference_extent';geometry_model:'regional_spherical_intersection_v1';coverage:'supported_regional_lines_and_areas_only';unsupported_extents:number};
export function loadH3DatedExtents(cell:string,release:string,time:import('./api').TimeFilter,after:string|null,signal:AbortSignal){
 return get<H3ExtentPage>('/api/v1/h3/cells/'+encodeURIComponent(cell)+'/dated-extents',{release,...time,after:after??undefined},signal);
}

export type H3Neighbor={cell_id:string;resolution:number;center_lonlat:[number,number];area_km2:number;pentagon:boolean;relation:'selected'|'neighbor'|'coarser_center'|'finer_center';anchor_counts_by_category?:Record<string,number>};
export type H3Neighborhood={release_id:string;grid_version:'satac-h3-v1';cell_id:string;resolution:number;era:string;cells:H3Neighbor[];scale_options:H3Neighbor[];reference_included:boolean;scanned_articles:number|null;reference_truncated:boolean|null;reference_role:'reference_anchor_only';scale_semantics:'direct_center_reindex_not_containment';knowledge_coverage:'not_assessed';local_presence_asserted:false;temporal_extent_asserted:false};
export function loadH3Neighborhood(cell:string,release:string,era:string,includeReference:boolean,signal:AbortSignal){
 return get<H3Neighborhood>('/api/v1/h3/cells/'+encodeURIComponent(cell)+'/neighborhood',{release,era,include_reference:String(includeReference)},signal);
}

export type H3ComparisonPage=H3DatedPage|H3ExtentPage;
export type H3Comparison={release_id:string;mode:'place'|'time';evidence_kind:'points'|'extents';left:H3ComparisonPage;right:H3ComparisonPage;shared_observed_version_ids:string[];candidate_limit_per_side:number;complete:boolean;comparison_semantics:'observed_point_claim_versions_only'|'observed_extent_claim_versions_only';historical_change_asserted:false;local_presence_asserted:false};
// The public grid uses a nonblocking, bounded semaphore. Retry only its
// explicit busy signal, never an invalid scope, database failure or bad payload.
// A new selection/unmount aborts both the request and any backoff.
function comparisonBackoff(ms:number,signal:AbortSignal):Promise<void>{
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(signal.reason);return;}
  const abort=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort);reject(signal.reason);};
  const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},ms);
  signal.addEventListener('abort',abort,{once:true});
 });
}
export async function loadH3Comparison(cell:string,release:string,time:import('./api').TimeFilter,target:import('./discoveryContext').ComparisonTarget,signal:AbortSignal){
 const path='/api/v1/h3/cells/'+encodeURIComponent(cell)+'/dated-comparison';
 const params={release,...time,...target};
 for(let attempt=0;;attempt++){
  if(signal.aborted)throw signal.reason;
  try{return await get<H3Comparison>(path,params,signal,true);}
  catch(e){
   if(signal.aborted||!(e instanceof GridBusyError)||attempt>=2)throw e;
   await comparisonBackoff(attempt===0?200:400,signal);
  }
 }
}
