import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {parseMappedGeologyShard,supportedMappedGeology} from '../apps/web/src/h3MappedGeologyValidation.ts';
const root=join(process.argv[2],'physical/h3-mapped-geology/v1');
let checked=0,example,water=0,empty=0;
for(const name of readdirSync(root).filter(n=>/^r[45]-/.test(n))){
 const s=JSON.parse(readFileSync(join(root,name),'utf8'));
 for(const [cell,p] of Object.entries(s.profiles)){
  assert.deepEqual(parseMappedGeologyShard(s,cell,s.resolution)?.profile,p);checked++;
  if(!example&&p.code_memberships.length)example={s,cell};
  water+=Number(p.water_code_samples>0);empty+=Number(p.rock_samples===0);
 }
}
assert.equal(checked,31463);assert.equal(water,112);assert.equal(empty,15233);
const {s,cell}=example;
for(const mutate of [d=>d.source_report_sha256='wrong',d=>d.present_water_presence_asserted=true,d=>d.profiles[cell].sample_count++,d=>d.profiles[cell].code_memberships[0].sampled_fraction=2,d=>delete d.legend[d.profiles[cell].code_memberships[0].glg],d=>{d.profiles[cell].code_memberships[0].glg='H2O';d.legend.H2O='Water';},d=>d.profiles[cell].same_code_overlap_samples=d.profiles[cell].sample_count+1]){
 const d=structuredClone(s);mutate(d);assert.throws(()=>parseMappedGeologyShard(d,cell,s.resolution));
}
const absent=structuredClone(s);delete absent.profiles[cell];assert.equal(parseMappedGeologyShard(absent,cell,s.resolution),null);
assert.equal(supportedMappedGeology(cell,6),false);assert.equal(supportedMappedGeology(cell,5===s.resolution?4:5),false);
console.log(JSON.stringify({verified_ui_profiles:checked,water_code_cells:water,no_rock_cells:empty,rejected_invalid_cases:7,missing_profile:true,unsupported_resolution:true}));
