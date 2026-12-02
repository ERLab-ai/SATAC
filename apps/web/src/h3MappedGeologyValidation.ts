export type CodeMembership={glg:string;sample_count:number;sampled_area_km2:number;sampled_fraction:number};
export type Profile={cell_id:string;sample_count:number;sampled_area_km2:number;rock_samples:number;water_code_samples:number;unmapped_samples:number;ambiguous_samples:number;unassigned_samples:number;water_code_area_km2:number;unmapped_area_km2:number;ambiguous_area_km2:number;unassigned_area_km2:number;same_code_overlap_samples:number;code_memberships:CodeMembership[]};
export type Loaded={profile:Profile;legend:Record<string,string>};
const PIN='24960c8169891e3d2e5fb8ea8b12356970791c1ebd2269a3307c01505371b965';
const SOURCE='bae8d5fdca79ead2918126cbe54db85cb6486eafaf3ee9cee18f9ad5c2902a0b';
const ATTRIBUTION='U.S. Geological Survey, Pollastro, Karshbaum and Viger (1999), Open-File Report 97-470-B, https://doi.org/10.3133/ofr97470B; geo2bg, https://doi.org/10.5066/P9GI9NS4';
const FLAGS=['complete_cell_coverage_asserted','age_normalization_performed','present_water_presence_asserted','resource_quantity_asserted','historical_extent_asserted','geometry_repair_performed'];
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const area=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
export function supportedMappedGeology(cell:string,resolution:number){return (resolution===4||resolution===5)&&new RegExp('^8'+resolution+'[0-9a-f]{13}$').test(cell);}
export function parseMappedGeologyShard(value:unknown,cell:string,resolution:number):Loaded|null{
 if(!supportedMappedGeology(cell,resolution)||!object(value))throw Error('invalid request or shard');
 const d=value;
 if(d.format!=='satac-h3-mapped-geology-shard-v1'||d.dataset_id!=='satac-mapped-geology-reference-v1'||d.source_report_sha256!==PIN||d.source_discovery_sha256!==SOURCE||d.attribution!==ATTRIBUTION||d.resolution!==resolution||d.prefix!==cell.slice(0,6)||d.reference_asset_only!==true||FLAGS.some(k=>d[k]!==false)||!object(d.profiles)||!object(d.legend))throw Error('invalid shard contract');
 if(!Object.prototype.hasOwnProperty.call(d.profiles,cell))return null;
 const v=d.profiles[cell];
 if(!object(v)||v.cell_id!==cell||!count(v.sample_count)||v.sample_count===0||!area(v.sampled_area_km2)||v.sampled_area_km2===0||!Array.isArray(v.code_memberships))throw Error('invalid profile');
 const p=v as unknown as Profile;
 const counts=[p.rock_samples,p.water_code_samples,p.unmapped_samples,p.ambiguous_samples,p.unassigned_samples];
 const other=[p.water_code_area_km2,p.unmapped_area_km2,p.ambiguous_area_km2,p.unassigned_area_km2];
 if(!counts.every(count)||counts.reduce((a,b)=>a+b,0)!==p.sample_count||!other.every(area)||other.some((a,i)=>(a===0)!==(counts[i+1]===0))||!count(p.same_code_overlap_samples)||p.same_code_overlap_samples>p.sample_count-p.unassigned_samples-p.ambiguous_samples)throw Error('invalid sample mass');
 const seen=new Set<string>();let assigned=0,total=other.reduce((a,b)=>a+b,0);
 for(const m of p.code_memberships){
  if(!object(m)||typeof m.glg!=='string'||!m.glg||m.glg==='H2O'||seen.has(m.glg)||!Object.prototype.hasOwnProperty.call(d.legend,m.glg)||typeof d.legend[m.glg]!=='string'||!(d.legend[m.glg] as string).trim()||!count(m.sample_count)||m.sample_count===0||!area(m.sampled_area_km2)||m.sampled_area_km2===0||!area(m.sampled_fraction)||m.sampled_fraction===0||m.sampled_fraction>1||Math.abs(m.sampled_fraction-m.sampled_area_km2/p.sampled_area_km2)>2e-8+1e-6/p.sampled_area_km2)throw Error('invalid membership');
  seen.add(m.glg);assigned+=m.sample_count;total+=m.sampled_area_km2;
 }
 if(assigned!==p.rock_samples||Math.abs(total-p.sampled_area_km2)>(seen.size+5)*1e-6)throw Error('mass mismatch');
 return {profile:p,legend:d.legend as Record<string,string>};
}
