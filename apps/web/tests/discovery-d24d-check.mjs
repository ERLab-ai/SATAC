// D24-d: run the real generated dossier on desktop and phone; no DB/network.
import {chromium,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
const root=new URL('../../../',import.meta.url);
const raw=execFileSync('python',['-m','pipelines.dadan_dating_reader_review'],{cwd:fileURLToPath(root),encoding:'utf8'});
const report=JSON.parse(raw);
const html=await readFile(new URL('docs/prototypes/discovery-dating-d24d.html',root));
const js=await readFile(new URL('docs/prototypes/discovery-dating-d24d.js',root));
let invalid=false;
const server=createServer((req,res)=>{
 if(req.url==='/favicon.ico'){res.writeHead(204).end();return}
 const item={'/':['text/html; charset=utf-8',html],'/dating.js':['text/javascript; charset=utf-8',js],'/review-data.json':['application/json',invalid?'{}':raw]}[req.url];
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
  await expect(page.getByRole('heading',{name:'كيف تؤرخ بقايا نخيل دادان؟'})).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('dir','rtl');
  await expect(page.locator('#context')).toHaveValue('113');
  await expect(page.locator('#sample')).toHaveValue('41');
  const verify=async id=>{
   const m=report.dating.measurements.find(x=>x.source_row_id===id),card=page.locator('[data-sample="'+id+'"]');
   await expect(card.locator('[data-age]')).toHaveAttribute('data-age',m.observation.value);
   await expect(card).toContainText(m.lab_code_as_reported);
   await expect(card).toContainText(m.sample_number_as_reported);
   await expect(card).toContainText(String(-Number(m.reported_calibrated_window.from))+'–'+String(-Number(m.reported_calibrated_window.to))+' ق.م.');
   await expect(card).toContainText('مستوى الاحتمال غير متحقق');
  };
  await verify(41);
  await page.locator('#sample').selectOption('42');await verify(42);
  await expect(page.locator('#sample')).toBeFocused();
  await page.locator('#other').selectOption('40');await verify(40);
  await expect(page.locator('[data-sample="40"]')).toContainText('808–416 ق.م.');
  await expect(page.locator('[data-sample="40"]')).toContainText('758–416 ق.م.');
  await expect(page.locator('[data-sample="40"]')).toContainText('لم يُصالح');
  await page.locator('#context').selectOption('115');await verify(40);
  await expect(page.locator('#other')).toHaveValue('');
  await page.locator('#other').selectOption('41');await verify(41);
  const hash=await page.evaluate(()=>location.hash);
  await page.locator('#article-link').focus();await page.keyboard.press('Enter');
  await expect(page.locator('article h2')).toHaveText(report.article.title);
  await expect(page.locator('article')).toContainText(report.article.sections[1].text);
  await page.reload();await expect(page.locator('article')).toBeVisible();
  await page.locator('#back').click();await expect(page.locator('#article-link')).toBeFocused();
  assert.equal(await page.evaluate(()=>location.hash),hash);
  await page.goBack();await expect(page.locator('article')).toBeVisible();
  await page.goForward();await verify(40);await verify(41);
  await expect(page.getByRole('link',{name:'جدول السياقات الأثرية النباتية'})).toHaveAttribute('href','https://doi.org/10.23708/4ZHYZU');
  await expect(page.getByRole('link',{name:'جدول التأريخ بالكربون المشع'}).first()).toHaveAttribute('href','https://doi.org/10.23708/C5N9CM');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.evaluate(()=>location.hash='context=113&sample=40&other=&view=dating');
  await expect(page.locator('#sample')).toHaveValue('41');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log(JSON.stringify({viewport,contexts:2,measurements:3,discrepancy:true,comparison:true,context_restore:true,external_requests:0,publication:false}));
  await page.close();
 }
 invalid=true;const page=await browser.newPage();await page.goto(url);
 await expect(page.getByRole('heading',{name:'مادة المراجعة غير متاحة'})).toBeVisible();
 await expect(page.locator('[data-age]')).toHaveCount(0);await page.close();
}finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve))}
