// Real React component + real verified shards; API and asset HTTP status are isolated fixtures.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFileSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {chromium,expect} from '@playwright/test';

const assets=process.env.MAPPED_GEOLOGY_REFERENCE_DIR;
assert.ok(assets,'MAPPED_GEOLOGY_REFERENCE_DIR required');
const root=join(resolve(assets),'physical/h3-mapped-geology/v1');
const samples=[];
for(const filename of readdirSync(root).filter(n=>/^r[45]-[0-9a-f]{6}\.json$/.test(n)).sort()){
 const shard=JSON.parse(readFileSync(join(root,filename),'utf8'));
 for(const [cell,profile] of Object.entries(shard.profiles))samples.push({cell,profile,shard,filename});
}
const first=samples.find(x=>x.shard.resolution===4&&x.profile.code_memberships.length>1);
const second=samples.find(x=>x.shard.resolution===5&&x.profile.water_code_samples>0);
const empty=samples.find(x=>x.profile.code_memberships.length===0);
assert.ok(first&&second&&empty);
const byCell=new Map(samples.map(s=>[s.cell,s]));
const base='http://127.0.0.1:5173';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5173','--strictPort'],{stdio:'inherit'});
let browser;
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
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 let mode='ready',requests=0,provinceRequests=0;
 await page.route('**/physical/h3-geologic-provinces/v1/*.json',async route=>{provinceRequests++;await route.fulfill({status:404,body:''});});
 let heldResolve,heldSeenResolve;
 let heldSeen;
 const hold=()=>{
   heldSeen=new Promise(r=>{heldSeenResolve=r;});
   return new Promise(r=>{heldResolve=r;});
 };
 let held;
 await page.route('**/api/v1/h3/cells/*/articles?*',async route=>{
   const url=new URL(route.request().url());
   const cell=url.pathname.split('/')[5],release=url.searchParams.get('release'),s=byCell.get(cell);
   assert.ok(s&&release);
   await route.fulfill({json:{cell_id:cell,release_id:release,resolution:s.shard.resolution,area_km2:s.profile.sampled_area_km2,article_role:'reference_anchor_only',articles:[],truncated:false,reference_points:[],reference_points_role:'reference_point_only'}});
 });
 await page.route('**/physical/h3-mapped-geology/v1/*.json',async route=>{
   requests++;
   assert.equal(route.request().method(),'GET');
   const name=new URL(route.request().url()).pathname.split('/').pop();
   assert.match(name,/^r[45]-[0-9a-f]{6}\.json$/);
   const s=JSON.parse(readFileSync(join(root,name),'utf8'));
   const selected=mode;
   if(selected==='hold'){
     heldSeenResolve();await held;
     // A cancelled fetch may already have torn down the intercepted request.
     try{await route.fulfill({json:s});}catch{}
     return;
   }
   if(selected==='403'||selected==='404'){await route.fulfill({status:Number(selected),body:''});return;}
   if(selected==='corrupt')s.source_report_sha256='corrupt';
   if(selected==='missing')s.profiles={};
   await route.fulfill({json:s});
 });
 const q=new URLSearchParams({first:first.cell,second:second.cell,empty:empty.cell});
 await page.goto(base+'/tests/fixtures/geology-card.html?'+q);
 const card=page.getByTestId('h3-mapped-geology-profile'),measure=card.getByTestId('h3-mapped-geology-measurements');
 const open=card.getByRole('button',{name:'استكشف الوحدات الجيولوجية'});
 const missing=card.getByText('الطبقة المرجعية غير متاحة لهذه الخلية',{exact:false});
 const choose=async id=>{
   await page.getByTestId(id).click();
   await expect(open).toBeVisible();
   await expect(measure).toHaveCount(0);
 };
 const verify=async s=>{
   await expect(measure).toBeVisible();
   await expect(measure.locator('li')).toHaveCount(s.profile.code_memberships.length);
   for(const m of s.profile.code_memberships){
     const item=measure.locator('li').filter({has:page.locator('small').getByText('GLG: '+m.glg,{exact:true})});
     await expect(item).toHaveCount(1);
     await expect(item).toContainText(s.shard.legend[m.glg]);
   }
   await expect(measure.getByRole('link',{name:'المصدر: USGS',exact:false})).toHaveAttribute('href','https://doi.org/10.3133/ofr97470B');
   await expect(measure.getByRole('link',{name:'geo2bg',exact:true})).toHaveAttribute('href','https://doi.org/10.5066/P9GI9NS4');
   await expect(measure.locator('li').filter({hasText:'GLG: H2O'})).toHaveCount(0);
   const water=measure.getByText('رمز H2O:',{exact:false});
   await expect(water).toContainText(s.profile.water_code_samples.toLocaleString('ar',{maximumFractionDigits:0})+' عينة');
   await expect(water).toContainText('ليس قياسًا للمياه الحالية');
 };
 await expect(open).toBeVisible();assert.equal(requests,0);
 mode='hold';held=hold();await open.click();await heldSeen;
 await expect(card.getByRole('status')).toBeVisible();heldResolve();await verify(first);
 await choose('second');mode='ready';await open.click();await verify(second);
 await choose('release');await open.click();await verify(second);
 await choose('empty');await open.click();await verify(empty);
 await expect(measure.getByText('لا يثبت ذلك غيابها',{exact:false})).toBeVisible();
 for(const status of ['403','404','missing']){
   await choose('release');mode=status;await open.click();await expect(missing).toBeVisible();await expect(measure).toHaveCount(0);
 }
 await choose('release');mode='corrupt';await open.click();await expect(card.getByRole('alert')).toBeVisible();
 mode='ready';await card.getByRole('button',{name:'إعادة المحاولة'}).click();await verify(empty);
 await choose('first');mode='hold';held=hold();await open.click();await heldSeen;
 await expect(card.getByRole('status')).toBeVisible();
 await choose('second');mode='ready';await open.click();await verify(second);
 heldResolve();await verify(second);
 await page.getByTestId('dated').click();await expect(card).toHaveCount(0);
 const before=requests;
 await page.getByRole('button',{name:'استكشف السياق المرجعي دون تغيير السنة'}).click();
 await expect(open).toBeVisible();assert.equal(requests,before);
 await open.click();await verify(second);
 await expect(page.getByTestId('h3-context-note')).toBeVisible();
 await page.getByRole('button',{name:'إخفاء السياق المرجعي'}).click();await expect(card).toHaveCount(0);
 assert.deepEqual(errors,[]);assert.equal(provinceRequests,0);
 console.log(JSON.stringify({mapped_geology_browser_check:'passed',real_shards:true,actual_place_card:true,loading:true,release_and_cell_reset:true,unassigned:true,blocked_403:true,absent_404:true,missing_profile:true,corrupt_retry:true,late_response_isolation:true,historical_context_opt_in:true,water_code_separate:true,province_requests:provinceRequests,http_gate_simulated:true,production_gateway_verified:false,requests}));
}finally{
 if(browser)await browser.close();
 server.kill();
}
