import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {parseClimateShard,supportedClimate} from '../apps/web/src/h3ClimateValidation.ts';
const root=join(process.argv[2],'physical/h3-climate/v1');
let checked=0,example;
for(const name of readdirSync(root).filter(n=>/^r[45]-/.test(n))){
 const s=JSON.parse(readFileSync(join(root,name),'utf8'));
 for(const [cell,p] of Object.entries(s.profiles)){
  assert.deepEqual(parseClimateShard(s,cell,s.resolution)?.profile,p);checked++;
  if(!example&&p.source_memberships.length>1)example={s,cell};
 }
}
assert.equal(checked,31463);assert.ok(example);
const {s,cell}=example;
for(const mutate of [d=>d.period='1991-01/2020-12',d=>d.precipitation_total_asserted=true,d=>d.links_sha256='wrong',d=>d.profiles[cell].sample_count++,d=>d.profiles[cell].parameters.T2M.values[0]+=1,d=>d.profiles[cell].parameters.PRECTOTCORR.values[12]=null,d=>delete d.native_centers[d.profiles[cell].source_memberships[0].source_id]]){
 const d=structuredClone(s);mutate(d);assert.throws(()=>parseClimateShard(d,cell,s.resolution));
}
const absent=structuredClone(s);delete absent.profiles[cell];assert.equal(parseClimateShard(absent,cell,s.resolution),null);
assert.equal(supportedClimate(cell,6),false);
console.log(JSON.stringify({verified_ui_profiles:checked,verified_value_slots:checked*26,rejected_invalid_cases:7,missing_profile:true,unsupported_resolution:true}));
