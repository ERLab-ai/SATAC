// Actual H3PlaceCard and verified climate shards; isolated API and HTTP responses.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFileSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {chromium,expect} from '@playwright/test';

const assets=process.env.CLIMATE_REFERENCE_DIR;
assert.ok(assets,'CLIMATE_REFERENCE_DIR required');
const root=join(resolve(assets),'physical/h3-climate/v1');
const samples=[];
for(const filename of readdirSync(root).filter(n=>/^r[45]-[0-9a-f]{6}\.json$/.test(n)).sort()){
 const shard=JSON.parse(readFileSync(join(root,filename),'utf8'));
 for(const [cell,profile] of Object.entries(shard.profiles))samples.push({cell,profile,shard,filename});
}
assert.equal(samples.length,31463);
const first=samples.find(s=>s.shard.resolution===4&&s.profile.source_memberships.length>1);
assert.ok(first);
const second=samples.find(s=>s.shard.resolution===5&&s.profile.source_memberships.length===1&&Math.abs(s.profile.parameters.T2M.values[12]-first.profile.parameters.T2M.values[12])>5);
assert.ok(second);
const byCell=new Map(samples.map(s=>[s.cell,s]));
const months=['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
const display=v=>v===null?'غير متاح':v.toLocaleString('ar',{maximumFractionDigits:2});
// This fixture intentionally changes a verified response only for missing-value UI tests.
// It is not a source observation or a published shard.
function syntheticMissing(shard){
 const p=shard.profiles[first.cell];assert.ok(p);
 const m=p.source_memberships[0],native=shard.native_centers[m.source_id];
 const absent={sample_count:m.sample_count,sampled_area_km2:m.sampled_area_km2};
 for(const [param,month,i] of [['T2M','JAN',0],['PRECTOTCORR','FEB',1],['PRECTOTCORR','ANN',12]]){
   native.values[param][month]='-999';
   p.parameters[param].values[i]=null;
   p.parameters[param].missing[month]={...absent};
 }
 return {...first,shard,profile:p};
}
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
 const errors=[],otherRequests=[];page.on('pageerror',e=>errors.push(e.message));
 let mode='ready',requests=0;
 await page.route(/\/physical\/(?!h3-climate\/v1\/)/,async route=>{otherRequests.push(route.request().url());await route.fulfill({status:404,body:''});});
 let hold;
 function defer(){let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};}
 function prepareHold(){hold={seen:defer(),release:defer(),done:defer()};return hold;}
 await page.route('**/api/v1/h3/cells/*/articles?*',async route=>{
   const url=new URL(route.request().url()),cell=url.pathname.split('/')[5],release=url.searchParams.get('release'),s=byCell.get(cell);
   assert.ok(s&&release);
   await route.fulfill({json:{cell_id:cell,release_id:release,resolution:s.shard.resolution,area_km2:s.profile.sampled_area_km2,article_role:'reference_anchor_only',articles:[],truncated:false,reference_points:[],reference_points_role:'reference_point_only'}});
 });
 await page.route('**/physical/h3-climate/v1/*.json',async route=>{
   requests++;assert.equal(route.request().method(),'GET');
   const name=new URL(route.request().url()).pathname.split('/').pop();
   assert.match(name,/^r[45]-[0-9a-f]{6}\.json$/);
   const s=JSON.parse(readFileSync(join(root,name),'utf8')),selected=mode;
   if(selected==='hold'){
     const h=hold;h.seen.resolve();await h.release.promise;
     try{await route.fulfill({json:s});}catch{}finally{h.done.resolve();}
     return;
   }
   if(selected==='403'||selected==='404'){await route.fulfill({status:Number(selected),body:''});return;}
   if(selected==='corrupt')s.period='1991-01/2020-12';
   if(selected==='missing')s.profiles={};
   if(selected==='syntheticMissing')syntheticMissing(s);
   await route.fulfill({json:s});
 });
 const q=new URLSearchParams({first:first.cell,second:second.cell,empty:second.cell});
 await page.goto(base+'/tests/fixtures/geology-card.html?'+q);
 const card=page.getByTestId('h3-climate-profile'),measure=card.getByTestId('h3-climate-measurements');
 const open=card.getByRole('button',{name:'استكشف المناخ المرجعي'});
 const missing=card.getByText('الطبقة المناخية غير متاحة لهذه الخلية',{exact:false});
 const choose=async id=>{
   await page.getByTestId(id).click();
   await expect(open).toBeVisible();
   await expect(measure).toHaveCount(0);
 };
 const verify=async s=>{
   const p=s.profile,temp=p.parameters.T2M.values,rain=p.parameters.PRECTOTCORR.values;
   await expect(measure).toBeVisible();
   await expect(card.getByRole('heading',{name:'المناخ المرجعي · 2001–2025'})).toBeVisible();
   await expect(card.getByText('شبكة أصلية 0.5° عرض × 0.625° طول',{exact:false})).toBeVisible();
   await expect(measure.getByText('متوسط الحرارة السنوي:',{exact:false}).locator('strong')).toHaveText(display(temp[12])+' °C');
   await expect(measure.getByText('معدل الهطول اليومي السنوي:',{exact:false}).locator('strong')).toHaveText(display(rain[12])+' mm/day');
   await expect(measure.getByText('ليس مجموع الهطول السنوي',{exact:false})).toBeVisible();
   const tChart=measure.getByTestId('climate-temperature-chart'),rChart=measure.getByTestId('climate-precipitation-chart');
   await expect(tChart).toBeVisible();await expect(rChart).toBeVisible();
   await expect(tChart.locator('circle')).toHaveCount(temp.slice(0,12).filter(v=>v!==null).length);
   await expect(rChart.locator('rect')).toHaveCount(rain.slice(0,12).filter(v=>v!==null).length);
   // No line across a missing month; one line is the zero axis.
   const segments=temp.slice(1,12).filter((v,i)=>v!==null&&temp[i]!==null).length;
   await expect(tChart.locator('line')).toHaveCount(segments+1);
   await expect(tChart.locator('[data-missing-month]')).toHaveCount(temp.slice(0,12).filter(v=>v===null).length);
   await expect(rChart.locator('[data-missing-month]')).toHaveCount(rain.slice(0,12).filter(v=>v===null).length);
   for(let i=0;i<12;i++){
     for(const [chart,values] of [[tChart,temp],[rChart,rain]]){
       if(values[i]===null)await expect(chart.locator('[data-missing-month="'+(i+1)+'"]')).toHaveCount(1);
       else await expect(chart.locator('title').filter({hasText:new RegExp('^'+months[i]+': ')})).toHaveText(months[i]+': '+display(values[i]));
     }
   }
   const table=measure.getByRole('table');
   if(!await table.isVisible())await measure.getByText('القيم الشهرية والتغطية',{exact:true}).click();
   await expect(table).toBeVisible();
   await expect(table.locator('tbody tr')).toHaveCount(12);
   for(let i=0;i<12;i++){
     const row=table.locator('tbody tr').nth(i);
     await expect(row.getByRole('rowheader')).toHaveText(months[i]);
     await expect(row.getByRole('cell')).toHaveText([display(temp[i]),display(rain[i])]);
   }
   const centers=measure.locator('details').filter({hasText:'المراكز المناخية الأصلية ('+p.source_memberships.length+')'});
   if(!await centers.locator('ul').isVisible())await centers.locator('summary').click();
   await expect(centers.locator('li')).toHaveCount(p.source_memberships.length);
   for(const m of p.source_memberships){
     const native=s.shard.native_centers[m.source_id],item=centers.locator('li').filter({hasText:m.source_id});
     await expect(item).toHaveCount(1);
     await expect(item).toContainText(native.lon+'° E, '+native.lat+'° N');
     await expect(item).toContainText(display(m.sampled_fraction*100)+'٪');
     await expect(item).toContainText(m.sample_count.toLocaleString('ar',{maximumFractionDigits:0})+' عينة');
   }
   await expect(measure.getByRole('link',{name:'المصدر: NASA POWER',exact:true})).toHaveAttribute('href','https://power.larc.nasa.gov/');
   await expect(measure.getByRole('link',{name:'الإتاحة والترخيص',exact:true})).toHaveAttribute('href','https://registry.opendata.aws/nasa-power/');
 };
 await expect(open).toBeVisible();assert.equal(requests,0);
 mode='hold';let h=prepareHold();await open.click();await h.seen.promise;
 await expect(card.getByRole('status')).toBeVisible();h.release.resolve();await verify(first);await h.done.promise;
 await choose('second');mode='ready';await open.click();await verify(second);
 await choose('release');await open.click();await verify(second);
 for(const status of ['403','404','missing']){
   await choose('release');mode=status;await open.click();await expect(missing).toBeVisible();await expect(measure).toHaveCount(0);
 }
 await choose('release');mode='corrupt';await open.click();await expect(card.getByRole('alert')).toBeVisible();
 mode='ready';await card.getByRole('button',{name:'إعادة المحاولة'}).click();await verify(second);
 await choose('first');mode='syntheticMissing';await open.click();await verify(syntheticMissing(structuredClone(first.shard)));
 await expect(measure.getByText('T2M · JAN: قيمة مفقودة',{exact:false})).toBeVisible();
 await expect(measure.getByText('PRECTOTCORR · FEB: قيمة مفقودة',{exact:false})).toBeVisible();
 await expect(measure.getByText('PRECTOTCORR · ANN: قيمة مفقودة',{exact:false})).toBeVisible();
 await choose('release');mode='hold';h=prepareHold();await open.click();await h.seen.promise;
 await expect(card.getByRole('status')).toBeVisible();
 await choose('second');mode='ready';await open.click();await verify(second);
 h.release.resolve();await h.done.promise;await verify(second);
 await page.getByTestId('dated').click();await expect(card).toHaveCount(0);
 const before=requests;
 await page.getByRole('button',{name:'استكشف السياق المرجعي دون تغيير السنة'}).click();
 await expect(open).toBeVisible();assert.equal(requests,before);
 await open.click();await verify(second);
 await expect(page.getByTestId('h3-context-note')).toBeVisible();
 await page.getByRole('button',{name:'إخفاء السياق المرجعي'}).click();await expect(card).toHaveCount(0);
 assert.deepEqual(errors,[]);assert.deepEqual(otherRequests,[]);
 console.log(JSON.stringify({climate_browser_check:'passed',actual_place_card:true,real_shards:true,monthly_charts:true,monthly_values:true,annual_source_values:true,native_center_provenance:true,synthetic_missing_values:true,missing_chart_gaps:true,release_and_cell_reset:true,blocked_403:true,absent_404:true,missing_profile:true,corrupt_retry:true,late_response_isolation:true,historical_context_opt_in:true,other_physical_requests:otherRequests.length,http_gate_simulated:true,production_gateway_verified:false,requests}));
}finally{
 if(browser)await browser.close();
 server.kill();
}
