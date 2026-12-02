export const months=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC','ANN'] as const;
export const parameters=['T2M','PRECTOTCORR'] as const;
type Param=typeof parameters[number];
type Slot={sample_count:number;sampled_area_km2:number};
type Membership=Slot&{source_id:string;sampled_fraction:number};
type Series={values:(number|null)[];missing:Record<string,Slot>};
type Native={source_id:string;lon:string;lat:string;values:Record<Param,Record<string,string>>};
export type Profile=Slot&{cell_id:string;source_memberships:Membership[];parameters:Record<Param,Series>};
export type Loaded={profile:Profile;native_centers:Record<string,Native>};
const PIN='4ec799a3e59a9ab8c8c4ce8bdd23a9da2656a68d9768025fa847081ee2638b59',SOURCE='bd86a1315c8076aa158fe6c8783b9ee00c702f3f16ce005012023853558600df',LINKS='3303c51b8282e8e8c7a1105ff36115365c02c6c31a99612e2fcd452d476c5c15';
const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0;
const area=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>0;
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const own=(v:Record<string,unknown>,k:string)=>Object.prototype.hasOwnProperty.call(v,k);
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const flags=['fine_resolution_claimed','historical_climate_asserted','complete_cell_coverage_asserted','precipitation_total_asserted'];
function decimal(v:unknown){if(typeof v!=='string'||! /^-?\d+(?:\.\d+)?$/.test(v)||!Number.isFinite(Number(v)))throw Error('invalid native value');return Number(v);}
export function supportedClimate(cell:string,res:number){return (res===4||res===5)&&new RegExp('^8'+res+'[0-9a-f]{13}$').test(cell);}
export function parseClimateShard(value:unknown,cell:string,res:number):Loaded|null{
 if(!supportedClimate(cell,res)||!object(value))throw Error('invalid request');
 const d=value;
 if(d.format!=='satac-h3-climate-shard-v1'||d.dataset_id!=='satac-h3-climate-reference-v1'||d.profile_report_sha256!==PIN||d.source_report_sha256!==SOURCE||d.links_sha256!==LINKS||d.reference_asset_only!==true||d.resolution!==res||d.prefix!==cell.slice(0,6)||d.period!=='2001-01/2025-12'||d.time_standard!=='LST'||d.attribution!=='NASA Prediction of Worldwide Energy Resources (POWER), https://power.larc.nasa.gov/; https://registry.opendata.aws/nasa-power/'||d.source_endpoint!=='https://power.larc.nasa.gov/api/temporal/climatology/regional'||!same(d.months,months)||!object(d.units)||d.units.T2M!=='C'||d.units.PRECTOTCORR!=='mm/day'||!same(d.source_grid_spacing_lonlat_degrees,[.625,.5])||!same(d.study_window_lonlat,[34,12,60,34])||d.sample_spacing_degrees!==.025||d.decimal_places!==4||d.assignment_semantics!=='nearest_native_grid_center_by_axis_midpoints; ties_east_or_north; spherical_sample_area'||d.aggregation_semantics!=='area_weighted_mean_of_native_climatology; null_if_any_contributing_center_missing; ANN_from_source; no_temporal_conversion'||flags.some(k=>d[k]!==false)||!object(d.profiles)||!object(d.native_centers))throw Error('invalid shard identity');
 if(!own(d.profiles,cell))return null;
 const row=d.profiles[cell];
 if(!object(row)||row.cell_id!==cell||!count(row.sample_count)||!area(row.sampled_area_km2)||!Array.isArray(row.source_memberships)||row.source_memberships.length<1||row.source_memberships.length>4||!object(row.parameters))throw Error('invalid profile');
 const p=row as unknown as Profile,ids=new Set<string>(),native:Record<string,Native>={};
 let mass=0,n=0;
 for(const m of p.source_memberships){
  if(!object(m)||typeof m.source_id!=='string'||ids.has(m.source_id)||!count(m.sample_count)||!area(m.sampled_area_km2)||!area(m.sampled_fraction)||m.sampled_fraction>1||Math.abs(m.sampled_fraction-m.sampled_area_km2/p.sampled_area_km2)>2e-8+1e-6/p.sampled_area_km2||!own(d.native_centers,m.source_id))throw Error('invalid membership');
  const match=/^merra2:(\d+):(\d+)$/.exec(m.source_id),v=d.native_centers[m.source_id];
  if(!match||!object(v)||v.source_id!==m.source_id||!object(v.values))throw Error('invalid native center');
  const x=Number(match[1]),y=Number(match[2]);
  if(x<2700||x>4800||x%50||y<960||y>2720||y%40||decimal(v.lon)!==x/80||decimal(v.lat)!==y/80)throw Error('native coordinate');
  for(const k of parameters){const values=v.values[k];if(!object(values)||Object.keys(values).length!==13)throw Error('native month inventory');for(const month of months){const z=decimal(values[month]);if(z!==-999&&(k==='PRECTOTCORR'?z<0:z< -100||z>70))throw Error('invalid native range');}}
  native[m.source_id]=v as unknown as Native;ids.add(m.source_id);mass+=m.sampled_area_km2;n+=m.sample_count;
 }
 if(n!==p.sample_count||Math.abs(mass-p.sampled_area_km2)>5e-6)throw Error('mass mismatch');
 for(const k of parameters){
  const s=p.parameters[k];if(!object(s)||!Array.isArray(s.values)||s.values.length!==13||!object(s.missing))throw Error('invalid series');
  const missingKeys=new Set<string>();
  for(let i=0;i<months.length;i++){
   const m=months[i],z=s.values[i];let numerator=0,missingArea=0,missingCount=0;
   for(const a of p.source_memberships){const x=decimal(native[a.source_id].values[k][m]);if(x===-999){missingArea+=a.sampled_area_km2;missingCount+=a.sample_count;}else numerator+=x*a.sampled_area_km2;}
   if(missingCount){const v=s.missing[m];if(z!==null||!object(v)||v.sample_count!==missingCount||!area(v.sampled_area_km2)||Math.abs(v.sampled_area_km2-missingArea)>1e-6)throw Error('missing coverage');missingKeys.add(m);}
   else if(!finite(z)||Math.abs(z-numerator/mass)>0.0000500001||Math.abs(z*10000-Math.round(z*10000))>1e-7)throw Error('weighted value mismatch');
  }
  if(Object.keys(s.missing).length!==missingKeys.size||Object.keys(s.missing).some(m=>!missingKeys.has(m)))throw Error('unexpected missing metadata');
 }
 return {profile:p,native_centers:native};
}
