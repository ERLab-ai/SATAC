// D23-d: exercise the isolated reader with generated real source data.
import {chromium,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
const root=new URL('../../../',import.meta.url);
const raw=execFileSync('python',['-m','pipelines.al_wajh_carbon_reader_review'],{cwd:fileURLToPath(root),encoding:'utf8',maxBuffer:8*1024*1024});
const report=JSON.parse(raw);
assert.equal(report.samples.length,157);
assert.equal(Object.keys(report.levels).length,16);
const html=await readFile(new URL('docs/prototypes/discovery-carbon-d23d.html',root));
const js=await readFile(new URL('docs/prototypes/discovery-carbon-d23d.js',root));
let malformed=false;
const server=createServer((req,res)=>{
 if(req.url==='/favicon.ico'){res.writeHead(204).end();return}
 const item={'/':['text/html; charset=utf-8',html],'/carbon.js':['text/javascript; charset=utf-8',js],'/review-data.json':['application/json',malformed?'{}':raw]}[req.url];
 if(!item){res.writeHead(404).end();return}
 res.writeHead(200,{'Content-Type':item[0],'Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"}).end(item[1]);
});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
const url='http://127.0.0.1:'+server.address().port+'/';
let browser;
try{
 browser=await chromium.launch();
 for(const viewport of [{width:1280,height:900},{width:390,height:844}]){
  const page=await browser.newPage({viewport}),errors=[],external=[];
  page.on('pageerror',e=>errors.push(String(e)));page.on('request',r=>{if(!r.url().startsWith(url))external.push(r.url())});
  await page.goto(url);
  await expect(page.getByRole('heading',{name:'ماذا تسجل رواسب الوجه؟'})).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('dir','rtl');
  await expect(page.locator('svg circle')).toHaveCount(157);
  const sample=report.samples[0];
  const cellOf=(level,event)=>Object.keys(report.levels[level]).find(c=>report.levels[level][c].includes(event));
  for(const level of ['0','5','8','15']){
   await page.locator('#level').selectOption(level);
   await expect(page.locator('#level')).toBeFocused();
   await expect(page.locator('#cell')).toHaveValue(cellOf(level,sample.event_label));
   await expect(page.locator('#event')).toHaveValue(sample.event_label);
   await expect(page.locator('#cell-count')).toContainText(String(report.levels[level][cellOf(level,sample.event_label)].length)+' سجل');
  }
  await page.locator('#metric').selectOption('total_carbon_content');
  await expect(page.locator('[data-value]')).toHaveAttribute('data-value',sample.observations[0].value);
  await page.locator('#level').selectOption('0');
  await page.locator('#event').selectOption('Al_Wajh_127');
  await page.locator('#metric').selectOption('total_organic_carbon_content');
  await page.locator('#other').selectOption('Al_Wajh_105');
  await expect(page.locator('[data-sample="Al_Wajh_127"] [data-value]')).toHaveAttribute('data-value',report.samples[126].observations[1].value);
  await expect(page.locator('[data-sample="Al_Wajh_127"]')).toContainText('أقل من الحد الأدنى');
  await expect(page.locator('[data-sample="Al_Wajh_105"] [data-value]')).toHaveAttribute('data-value',report.samples[104].observations[1].value);
  await page.locator('#event').selectOption('Al_Wajh_106');
  await page.locator('#level').selectOption('15');
  assert.equal(cellOf('15','Al_Wajh_105'),cellOf('15','Al_Wajh_106'));
  await expect(page.locator('[data-sample="Al_Wajh_106"] [data-value]')).toHaveAttribute('data-value',report.samples[105].observations[1].value);
  await expect(page.locator('[data-sample="Al_Wajh_105"]')).toBeVisible();
  const hash=await page.evaluate(()=>location.hash);
  await page.locator('#article-link').focus();await page.keyboard.press('Enter');
  await expect(page.locator('article h2')).toHaveText(report.article.title);
  await expect(page.locator('article')).toContainText(report.article.section.text);
  await page.reload();
  await expect(page.locator('article h2')).toHaveText(report.article.title);
  await page.locator('#back').click();
  await expect(page.locator('#article-link')).toBeFocused();
  assert.equal(await page.evaluate(()=>location.hash),hash);
  await page.goBack();await expect(page.locator('article')).toBeVisible();
  await page.goForward();await expect(page.locator('[data-sample="Al_Wajh_106"]')).toBeVisible();
  // After a history restoration, a new selection must not leave a stale hash guard.
  await page.locator('#metric').selectOption('total_carbon_content');
  await expect(page.locator('[data-sample="Al_Wajh_106"] [data-value]')).toHaveAttribute('data-value',report.samples[105].observations[0].value);
  await page.goBack();
  await expect(page.locator('#metric')).toHaveValue('total_organic_carbon_content');
  await expect(page.locator('[data-sample="Al_Wajh_106"] [data-value]')).toHaveAttribute('data-value',report.samples[105].observations[1].value);
  await page.goForward();
  await expect(page.locator('#metric')).toHaveValue('total_carbon_content');
  await expect(page.getByRole('link',{name:'سجل PANGAEA.940746'})).toHaveAttribute('href','https://doi.org/10.1594/PANGAEA.940746');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.evaluate(()=>location.hash='level=99');
  await expect(page.locator('#level')).toHaveValue('8');
  await expect(page.locator('#event')).toHaveValue(sample.event_label);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log(JSON.stringify({viewport,samples:157,measurements:314,levels:16,comparison:true,context_restore:true,external_requests:0,publication:false}));
  await page.close();
 }
 malformed=true;const page=await browser.newPage();await page.goto(url);
 await expect(page.getByRole('heading',{name:'مادة المراجعة غير متاحة'})).toBeVisible();
 await expect(page.locator('[data-value]')).toHaveCount(0);await page.close();
}finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve))}
