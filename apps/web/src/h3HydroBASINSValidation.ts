export type Membership={basin_id:string;sample_count:number;sampled_area_km2:number;sampled_fraction:number};
export type Profile={cell_id:string;sample_count:number;sampled_area_km2:number;assigned_samples:number;unassigned_samples:number;ambiguous_samples:number;unassigned_area_km2:number;ambiguous_area_km2:number;basin_memberships:Membership[]};
export type Basin={basin_id:string;source_region:string;pfaf_id:string;next_down:string;endo_code:number;source_sub_area_km2:number};
export type Loaded={profile:Profile;basins:Record<string,Basin>};
const PIN='3252345db85fcb23eca26cad2f0848b613966fc6e23dccbaef74196b6af43e39';
const obj=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const own=(v:Record<string,unknown>,k:string)=>Object.prototype.hasOwnProperty.call(v,k);
const area=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const id=(v:unknown):v is string=>typeof v==='string'&&/^[0-9]{10}$/.test(v);
export function supportedHydroBASINS(cell:string,res:number){return (res===4||res===5)&&new RegExp('^8'+res+'[0-9a-f]{13}$').test(cell);}
export function parseHydroBASINSShard(value:unknown,cell:string,res:number):Loaded|null{
 if(!supportedHydroBASINS(cell,res)||!obj(value))throw Error('invalid request');
 const d=value;
 if(d.format!=='satac-h3-hydrobasins-shard-v1'||d.dataset_id!=='satac-hydrobasins-reference-v1'||d.source_report_sha256!==PIN||d.prefix!==cell.slice(0,6)||d.resolution!==res||d.reference_asset_only!==true||d.complete_cell_coverage_asserted!==false||d.water_presence_asserted!==false||d.historical_extent_asserted!==false||!obj(d.profiles)||!obj(d.basins))throw Error('invalid shard');
 if(!own(d.profiles,cell))return null;
 const p=d.profiles[cell];
 if(!obj(p)||p.cell_id!==cell||!Array.isArray(p.basin_memberships)||!count(p.sample_count)||p.sample_count===0||!area(p.sampled_area_km2)||p.sampled_area_km2===0)throw Error('invalid profile');
 if(!count(p.assigned_samples)||!count(p.unassigned_samples)||!count(p.ambiguous_samples)||p.assigned_samples+p.unassigned_samples+p.ambiguous_samples!==p.sample_count||!area(p.unassigned_area_km2)||!area(p.ambiguous_area_km2)||(p.unassigned_samples===0)!==(p.unassigned_area_km2===0)||(p.ambiguous_samples===0)!==(p.ambiguous_area_km2===0))throw Error('invalid sample mass');
 let assigned=0,total=p.unassigned_area_km2+p.ambiguous_area_km2;
 const basins:Record<string,Basin>={};
 for(const m of p.basin_memberships){
  if(!obj(m)||!id(m.basin_id)||own(basins,m.basin_id)||!count(m.sample_count)||m.sample_count===0||!area(m.sampled_area_km2)||m.sampled_area_km2===0||!area(m.sampled_fraction)||m.sampled_fraction===0||m.sampled_fraction>1||Math.abs(m.sampled_fraction-m.sampled_area_km2/p.sampled_area_km2)>2e-8+1e-6/p.sampled_area_km2||!own(d.basins,m.basin_id))throw Error('invalid membership');
  const b=d.basins[m.basin_id];
  if(!obj(b)||b.basin_id!==m.basin_id||typeof b.source_region!=='string'||!['af','as','eu'].includes(b.source_region)||typeof b.pfaf_id!=='string'||!/^\d+$/.test(b.pfaf_id)||(b.next_down!=='0'&&!id(b.next_down))||!count(b.endo_code)||b.endo_code>2||!area(b.source_sub_area_km2))throw Error('invalid basin metadata');
  basins[m.basin_id]=b as unknown as Basin;assigned+=m.sample_count;total+=m.sampled_area_km2;
 }
 if(assigned!==p.assigned_samples||Math.abs(total-p.sampled_area_km2)>(Object.keys(basins).length+3)*1e-6)throw Error('invalid area conservation');
 return {profile:p as unknown as Profile,basins};
}
