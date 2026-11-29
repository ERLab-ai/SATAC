import type {FeatureCollection,MultiLineString} from 'geojson';
import {get} from './api';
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
