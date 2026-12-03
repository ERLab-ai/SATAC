// Synthetic fixtures by default; real verified shards when HYDROBASINS_REFERENCE_DIR is set.
// No source redistribution; fixture HTTP responses do not verify the production gateway.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFileSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {parseHydroBASINSShard} from '../src/h3HydroBASINSValidation.ts';

const assets=process.env.HYDROBASINS_REFERENCE_DIR;
const shards=new Map(),samples=[];
const nameFor=(cell,res)=>'r'+res+'-'+cell.slice(0,6)+'.json';
function synthetic(){
 const basin=(id,endo)=>({basin_id:id,source_region:'as',pfaf_id:'12345',next_down:'0',endo_code:endo,source_sub_area_km2:100});
 const a=basin('1000000001',0),b=basin('1000000002',2);
 for(const [cell,res,n,unassigned,ambiguous,parts] of [
  ['842c801ffffffff',4,10,1,2,[[b,2],[a,5]]],
  ['852c8003fffffff',5,4,0,0,[[b,4]]],
  ['842c803ffffffff',4,5,5,0,[]],
 ]){
  const filename=nameFor(cell,res);
  if(!shards.has(filename))shards.set(filename,{format:'satac-h3-hydrobasins-shard-v1',dataset_id:'satac-hydrobasins-reference-v1',source_report_sha256:'3252345db85fcb23eca26cad2f0848b613966fc6e23dccbaef74196b6af43e39',prefix:cell.slice(0,6),resolution:res,reference_asset_only:true,complete_cell_coverage_asserted:false,water_presence_asserted:false,historical_extent_asserted:false,profiles:{},basins:{}});
  const shard=shards.get(filename);
  shard.profiles[cell]={cell_id:cell,sample_count:n,sampled_area_km2:n*10,assigned_samples:n-unassigned-ambiguous,unassigned_samples:unassigned,ambiguous_samples:ambiguous,unassigned_area_km2:unassigned*10,ambiguous_area_km2:ambiguous*10,basin_memberships:parts.map(([b,c])=>({basin_id:b.basin_id,sample_count:c,sampled_area_km2:c*10,sampled_fraction:c/n}))};
  for(const [b] of parts)shard.basins[b.basin_id]=b;
 }
}
if(assets){
 const root=join(resolve(assets),'physical/h3-hydrobasins/v1');
 for(const filename of readdirSync(root).filter(n=>/^r[45]-[0-9a-f]{6}\.json$/.test(n)).sort())shards.set(filename,JSON.parse(readFileSync(join(root,filename),'utf8')));
}else synthetic();
for(const [filename,shard] of shards)for(const [cell,profile] of Object.entries(shard.profiles)){
 assert.equal(filename,nameFor(cell,shard.resolution));
 assert.deepEqual(parseHydroBASINSShard(shard,cell,shard.resolution)?.profile,profile);
 samples.push({filename,shard,cell,profile});
}
assert.equal(samples.length,assets?31463:3);
const first=samples.find(s=>s.shard.resolution===4&&s.profile.basin_memberships.length>1);
const second=samples.find(s=>s.shard.resolution===5&&s.profile.basin_memberships.length===1);
const empty=samples.find(s=>s.profile.assigned_samples===0);
assert.ok(first&&second&&empty);
if(!assets)assert.equal(first.profile.ambiguous_samples,2);
const byCell=new Map(samples.map(s=>[s.cell,s]));
assert.equal(byCell.size,samples.length);
const num=(n,d=2)=>n.toLocaleString('ar',{maximumFractionDigits:d});
console.log(JSON.stringify({hydrobasins_fixture_validation:'passed',real_shards:!!assets,profiles:samples.length,shards:shards.size}));

async function browserCheck(){
 const {chromium,expect}=await import('@playwright/test');
 const base='http://127.0.0.1:5173';
 const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5173','--strictPort'],{stdio:'inherit'});
 let browser,hold;
 try{
  let ready=false;
  for(let i=0;i<100;i++){
   assert.equal(server.exitCode,null,'Vite exited prematurely');
   try{if((await fetch(base+'/tests/fixtures/geology-card.html')).ok){ready=true;break;}}catch{}
   await new Promise(r=>setTimeout(r,200));
  }
  assert.ok(ready,'Vite failed to start');
  browser=await chromium.launch({headless:true});
  const page=await browser.newPage();
  const errors=[],otherRequests=[];page.on('pageerror',e=>errors.push(e.message));
  let mode='ready',requests=0;
  function prepareHold(){let release;const promise=new Promise(r=>{release=r;});hold={seen:false,done:false,promise,release};return hold;}
  await page.route(/\/physical\/(?!h3-hydrobasins\/v1\/)/,async route=>{otherRequests.push(route.request().url());await route.fulfill({status:404,body:''});});
  await page.route('**/api/v1/h3/cells/*/articles?*',async route=>{
   const url=new URL(route.request().url()),cell=url.pathname.split('/')[5],release=url.searchParams.get('release'),s=byCell.get(cell);
   assert.ok(s&&release);
   await route.fulfill({json:{cell_id:cell,release_id:release,resolution:s.shard.resolution,area_km2:s.profile.sampled_area_km2,article_role:'reference_anchor_only',articles:[],truncated:false,reference_points:[],reference_points_role:'reference_point_only'}});
  });
  await page.route('**/physical/h3-hydrobasins/v1/*.json',async route=>{
   requests++;assert.equal(route.request().method(),'GET');
   const name=new URL(route.request().url()).pathname.split('/').pop();
   assert.ok(shards.has(name),'unexpected shard request');
   const s=structuredClone(shards.get(name)),selected=mode;
   if(selected==='hold'){
    const h=hold;h.seen=true;await h.promise;
    try{await route.fulfill({json:s});}catch{}finally{h.done=true;}
    return;
   }
   if(selected==='403'||selected==='404'){await route.fulfill({status:Number(selected),body:''});return;}
   if(selected==='corrupt')s.water_presence_asserted=true;
   if(selected==='missing')s.profiles={};
   await route.fulfill({json:s});
  });
  const q=new URLSearchParams({first:first.cell,second:second.cell,empty:empty.cell});
  await page.goto(base+'/tests/fixtures/geology-card.html?'+q);
  const card=page.getByTestId('h3-hydrobasins-profile'),measure=card.getByTestId('h3-hydrobasins-measurements');
  const open=card.getByRole('button',{name:'استكشف أحواض التصريف'});
  const missing=card.getByText('القياسات غير متاحة لهذه الخلية',{exact:false});
  const choose=async id=>{await page.getByTestId(id).click();await expect(open).toBeVisible();await expect(measure).toHaveCount(0);};
  const verify=async s=>{
   const p=s.profile;
   await expect(measure).toBeVisible();
   await expect(card.getByText('لا يثبت وجود المياه أو جريانها أو حالة تاريخية',{exact:false})).toBeVisible();
   await expect(measure.getByText('المساحة الممثلة بالعينات:',{exact:false})).toHaveText('المساحة الممثلة بالعينات: '+num(p.sampled_area_km2)+' كم² · '+num(p.sample_count,0)+' عينة');
   await expect(measure.getByText('عينات مسندة:',{exact:false})).toHaveText('عينات مسندة: '+num(p.assigned_samples,0)+' · غير مسندة: '+num(p.unassigned_samples,0)+' · متداخلة: '+num(p.ambiguous_samples,0));
   await expect(measure.getByText('مساحة غير مسندة:',{exact:false})).toHaveText('مساحة غير مسندة: '+num(p.unassigned_area_km2)+' كم² · مساحة متداخلة: '+num(p.ambiguous_area_km2)+' كم²');
   const sorted=[...p.basin_memberships].sort((a,b)=>b.sampled_area_km2-a.sampled_area_km2||a.basin_id.localeCompare(b.basin_id));
   await expect(measure.locator('li')).toHaveCount(sorted.length);
   for(let i=0;i<sorted.length;i++){
    const m=sorted[i],item=measure.locator('li').nth(i);
    await expect(item.locator('bdi')).toHaveText(m.basin_id);
    await expect(item.locator('small')).toHaveText(num(m.sampled_area_km2)+' كم² ('+num(m.sampled_fraction*100)+'٪ من مساحة العينات) · '+num(m.sample_count,0)+' عينة');
   }
   await expect(measure.getByText('لا توجد عينات مسندة إلى حوض في هذا المصدر',{exact:false})).toHaveCount(sorted.length?0:1);
   await expect(measure.getByText('لا مساحة الخلية كاملة',{exact:false})).toBeVisible();
   await expect(measure.getByRole('link',{name:'المصدر: HydroSHEDS',exact:false})).toHaveAttribute('href','https://www.hydrosheds.org/products/hydrobasins');
  };
  await expect(open).toBeVisible();assert.equal(requests,0);
  mode='hold';let h=prepareHold();await open.click();await expect.poll(()=>h.seen).toBe(true);
  await expect(card.getByRole('status')).toBeVisible();h.release();await verify(first);await expect.poll(()=>h.done).toBe(true);
  await choose('second');mode='ready';await open.click();await verify(second);
  await choose('release');await open.click();await verify(second);
  await choose('empty');await open.click();await verify(empty);
  for(const status of ['403','404','missing']){
   await choose('release');mode=status;await open.click();await expect(missing).toBeVisible();await expect(measure).toHaveCount(0);
  }
  await choose('release');mode='corrupt';await open.click();await expect(card.getByRole('alert')).toBeVisible();
  mode='ready';await card.getByRole('button',{name:'إعادة المحاولة'}).click();await verify(empty);
  await choose('first');mode='hold';h=prepareHold();await open.click();await expect.poll(()=>h.seen).toBe(true);
  await expect(card.getByRole('status')).toBeVisible();await choose('second');mode='ready';await open.click();await verify(second);
  h.release();await expect.poll(()=>h.done).toBe(true);await verify(second);
  await page.getByTestId('dated').click();await expect(card).toHaveCount(0);
  const before=requests;
  await page.getByRole('button',{name:'استكشف السياق المرجعي دون تغيير السنة'}).click();await expect(open).toBeVisible();assert.equal(requests,before);
  await open.click();await verify(second);await expect(page.getByTestId('h3-context-note')).toBeVisible();
  await page.getByRole('button',{name:'إخفاء السياق المرجعي'}).click();await expect(card).toHaveCount(0);
  assert.deepEqual(errors,[]);assert.deepEqual(otherRequests,[]);
  console.log(JSON.stringify({hydrobasins_browser_check:'passed',real_shards:!!assets,actual_place_card:true,loading:true,sorted_memberships:true,sample_mass:true,unassigned:true,synthetic_ambiguous_samples:!assets,release_and_cell_reset:true,blocked_403:true,absent_404:true,missing_profile:true,corrupt_retry:true,late_response_isolation:true,historical_context_opt_in:true,other_physical_requests:otherRequests.length,http_gate_simulated:true,production_gateway_verified:false,requests}));
 }finally{
  hold?.release();if(browser)await browser.close();server.kill();
 }
}
if(!process.argv.includes('--fixtures-only'))await browserCheck();
