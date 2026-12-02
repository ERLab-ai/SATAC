import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {parseGeologyShard,supportedGeology} from '../apps/web/src/h3GeologyProfileValidation.ts';
const root=join(process.argv[2],'physical/h3-geologic-provinces/v1');
let checked=0,example;
for(const name of readdirSync(root).filter(n=>/^r[45]-/.test(n))){
 const s=JSON.parse(readFileSync(join(root,name),'utf8'));
 for(const [cell,p] of Object.entries(s.profiles)){
   assert.deepEqual(parseGeologyShard(s,cell,s.resolution)?.profile,p);checked++;
   if(!example&&p.province_memberships.length)example={s,cell};
 }
}
assert.equal(checked,31463);
const {s,cell}=example;
for(const mutate of [d=>d.source_report_sha256='wrong',d=>d.historical_extent_asserted=true,d=>d.profiles[cell].sample_count++,d=>d.profiles[cell].province_memberships[0].sampled_fraction=2,d=>delete d.provinces[String(d.profiles[cell].province_memberships[0].source_object_id)]]){
 const d=structuredClone(s);mutate(d);assert.throws(()=>parseGeologyShard(d,cell,s.resolution));
}
const absent=structuredClone(s);delete absent.profiles[cell];assert.equal(parseGeologyShard(absent,cell,s.resolution),null);
assert.equal(supportedGeology(cell,6),false);
assert.equal(supportedGeology(cell,5===s.resolution?4:5),false);
console.log(JSON.stringify({verified_ui_profiles:checked,rejected_invalid_cases:5,missing_profile:true,unsupported_resolution:true}));
