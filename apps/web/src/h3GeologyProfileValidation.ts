export type ProvinceMembership={source_object_id:number;sample_count:number;sampled_area_km2:number;sampled_fraction:number};
export type Province={source_object_id:number;name:string;pnum:number|null;code:number|null;prv2bg_id:number|null;status:'retained'};
export type Profile={cell_id:string;sample_count:number;sampled_area_km2:number;assigned_samples:number;unassigned_samples:number;ambiguous_samples:number;unassigned_area_km2:number;ambiguous_area_km2:number;province_memberships:ProvinceMembership[]};
export type Loaded={profile:Profile;provinces:Record<string,Province>};
export const PIN='80c9f2de3053eaf748680112e9b185c0817302dff9df31cfd54a998544212645';
const SOURCE='bcdb41047b9fd3f2a84cbf143bc5a916017f74feac9fcd9898cd091ecc50f3d1';
const ATTRIBUTION='U.S. Geological Survey, Pollastro, Karshbaum and Viger (1999), Open-File Report 97-470-B, https://doi.org/10.3133/ofr97470B';
const count=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
const area=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
export function supportedGeology(cell:string,resolution:number){return (resolution===4||resolution===5)&&new RegExp('^8'+resolution+'[0-9a-f]{13}$').test(cell);}
export function parseGeologyShard(value:unknown,cell:string,resolution:number):Loaded|null{
 if(!supportedGeology(cell,resolution)||!object(value))throw Error('invalid request or shard');
 const d=value;
 if(d.format!=='satac-h3-geologic-provinces-shard-v1'||d.dataset_id!=='satac-geologic-provinces-reference-v1'||d.source_report_sha256!==PIN||d.source_geojson_sha256!==SOURCE||d.attribution!==ATTRIBUTION||d.resolution!==resolution||d.prefix!==cell.slice(0,6)||d.reference_asset_only!==true||d.complete_cell_coverage_asserted!==false||d.historical_extent_asserted!==false||d.bedrock_type_asserted!==false||d.resource_quantity_asserted!==false||!object(d.profiles)||!object(d.provinces))throw Error('invalid shard contract');
 if(!Object.prototype.hasOwnProperty.call(d.profiles,cell))return null;
 const v=d.profiles[cell];
 if(!object(v)||v.cell_id!==cell||!count(v.sample_count)||v.sample_count===0||!area(v.sampled_area_km2)||v.sampled_area_km2===0||!Array.isArray(v.province_memberships))throw Error('invalid profile');
 const p=v as unknown as Profile;
 if(![p.assigned_samples,p.unassigned_samples,p.ambiguous_samples].every(count)||p.assigned_samples+p.unassigned_samples+p.ambiguous_samples!==p.sample_count||![p.unassigned_area_km2,p.ambiguous_area_km2].every(area)||(p.unassigned_samples===0)!==(p.unassigned_area_km2===0)||(p.ambiguous_samples===0)!==(p.ambiguous_area_km2===0))throw Error('invalid sample mass');
 const seen=new Set<number>();let assigned=0,total=p.unassigned_area_km2+p.ambiguous_area_km2;
 for(const m of p.province_memberships){
   if(!object(m)||!count(m.source_object_id)||m.source_object_id===0||seen.has(m.source_object_id)||!count(m.sample_count)||m.sample_count===0||!area(m.sampled_area_km2)||m.sampled_area_km2===0||!area(m.sampled_fraction)||m.sampled_fraction===0||m.sampled_fraction>1||Math.abs(m.sampled_fraction-m.sampled_area_km2/p.sampled_area_km2)>2e-8+1e-6/p.sampled_area_km2)throw Error('invalid membership');
   const q=d.provinces[String(m.source_object_id)];
   if(!object(q)||q.source_object_id!==m.source_object_id||q.status!=='retained'||typeof q.name!=='string'||!q.name.trim()||![q.pnum,q.code,q.prv2bg_id].every(x=>x===null||(typeof x==='number'&&Number.isSafeInteger(x))))throw Error('invalid province');
   seen.add(m.source_object_id);assigned+=m.sample_count;total+=m.sampled_area_km2;
 }
 if(assigned!==p.assigned_samples||Math.abs(total-p.sampled_area_km2)>(seen.size+3)*1e-6)throw Error('mass mismatch');
 return {profile:p,provinces:d.provinces as Record<string,Province>};
}
