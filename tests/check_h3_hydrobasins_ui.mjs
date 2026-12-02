import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {parseHydroBASINSShard,supportedHydroBASINS} from '../apps/web/src/h3HydroBASINSValidation.ts';
const cell='842c801ffffffff',id='1050000000';
const sample={format:'satac-h3-hydrobasins-shard-v1',dataset_id:'satac-hydrobasins-reference-v1',source_report_sha256:'3252345db85fcb23eca26cad2f0848b613966fc6e23dccbaef74196b6af43e39',prefix:cell.slice(0,6),resolution:4,reference_asset_only:true,complete_cell_coverage_asserted:false,water_presence_asserted:false,historical_extent_asserted:false,profiles:{[cell]:{cell_id:cell,sample_count:4,sampled_area_km2:20,assigned_samples:2,unassigned_samples:1,ambiguous_samples:1,unassigned_area_km2:5,ambiguous_area_km2:5,basin_memberships:[{basin_id:id,sample_count:2,sampled_area_km2:10,sampled_fraction:.5}]}},basins:{[id]:{basin_id:id,source_region:'af',pfaf_id:'12345',next_down:'0',endo_code:2,source_sub_area_km2:100}}};
assert.deepEqual(parseHydroBASINSShard(sample,cell,4),{profile:sample.profiles[cell],basins:sample.basins});
const changes=[d=>d.source_report_sha256='wrong',d=>d.water_presence_asserted=true,d=>d.resolution=5,d=>d.profiles=[],d=>d.basins=[],d=>d.profiles[cell].sample_count++,d=>d.profiles[cell].unassigned_area_km2=0,d=>d.profiles[cell].ambiguous_samples=0,d=>d.profiles[cell].basin_memberships[0].sampled_fraction=.6,d=>d.profiles[cell].basin_memberships.push(d.profiles[cell].basin_memberships[0]),d=>delete d.basins[id],d=>d.basins[id].endo_code=3,d=>d.basins[id].source_region='unknown',d=>d.basins[id].next_down='bad',d=>d.basins[id].source_sub_area_km2=-1,d=>d.profiles[cell].sampled_area_km2=Infinity,d=>d.profiles[cell].basin_memberships[0].sample_count=1,d=>d.profiles[cell].basin_memberships[0].sampled_area_km2=11,d=>d.profiles[cell]=null];
for(const change of changes){const d=structuredClone(sample);change(d);assert.throws(()=>parseHydroBASINSShard(d,cell,4));}
const missing=structuredClone(sample);delete missing.profiles[cell];assert.equal(parseHydroBASINSShard(missing,cell,4),null);
for(const res of [0,3,5,6]){assert.equal(supportedHydroBASINS(cell,res),false);assert.throws(()=>parseHydroBASINSShard(sample,cell,res));}
assert.throws(()=>parseHydroBASINSShard(null,cell,4));
assert.throws(()=>parseHydroBASINSShard([],cell,4));
const empty=structuredClone(sample);Object.assign(empty.profiles[cell],{assigned_samples:0,unassigned_samples:4,ambiguous_samples:0,unassigned_area_km2:20,ambiguous_area_km2:0,basin_memberships:[]});empty.basins={};assert.deepEqual(parseHydroBASINSShard(empty,cell,4),{profile:empty.profiles[cell],basins:{}});
console.log(JSON.stringify({synthetic_parser:'passed',rejected_mutations:changes.length,unsupported_resolutions:4,missing_profile:true,unassigned_profile:true,synthetic_ambiguous_samples:true}));
if(process.argv[2]){
 const root=join(process.argv[2],'physical/h3-hydrobasins/v1');let profiles=0,shards=0,links=0,unassigned=0;const ids=new Set();
 for(const name of readdirSync(root).filter(n=>/^r[45]-[0-9a-f]{6}\.json$/.test(n))){
  const s=JSON.parse(readFileSync(join(root,name),'utf8'));shards++;
  for(const [c,p] of Object.entries(s.profiles)){
   const got=parseHydroBASINSShard(s,c,s.resolution);
   assert.deepEqual(got?.profile,p);assert.ok(!ids.has(c));ids.add(c);
   assert.deepEqual(got.basins,Object.fromEntries(p.basin_memberships.map(m=>[m.basin_id,s.basins[m.basin_id]])));
   profiles++;links+=p.basin_memberships.length;unassigned+=p.assigned_samples===0;
  }
 }
 assert.equal(shards,1228);assert.equal(profiles,31463);assert.equal(links,30888);
 console.log(JSON.stringify({verified_profiles:profiles,verified_shards:shards,verified_memberships:links,unassigned_profiles:unassigned,runtime_cryptographic_verification:false,publication_decision:null}));
}
