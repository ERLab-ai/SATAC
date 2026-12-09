// Isolated editorial prototype; generate data from validated existing dossier.
import { chromium, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const root=new URL('../../../',import.meta.url);
const data=execFileSync('python',['-m','pipelines.census_editorial_review'],{cwd:fileURLToPath(root),encoding:'utf8'});
const editorial=JSON.parse(data),report=editorial.measurement;
assert.equal(editorial.public_dispatch_allowed,false);
assert.equal(editorial.release_id,null);
assert.equal(editorial.paths.length,4);
assert.equal(report.public_dispatch_allowed,false);
assert.equal(report.observations.length,6);
const html=await readFile(new URL('docs/prototypes/discovery-phenomenon-d11g.html',root));
const js=await readFile(new URL('docs/prototypes/discovery-phenomenon-d11g.js',root));
let malformed=false;
const server=createServer((req,res)=>{
 const files={'/':['text/html; charset=utf-8',html],'/phenomenon.js':['text/javascript; charset=utf-8',js],
              '/review-data.json':['application/json',malformed?'{}':data]};
 if(req.url==='/favicon.ico'){res.writeHead(204).end();return}
 const item=files[req.url];if(!item){res.writeHead(404).end();return}
 res.writeHead(200,{'Content-Type':item[0],'Cache-Control':'no-store',
  'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"}).end(item[1]);
});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
const url='http://127.0.0.1:'+server.address().port+'/';
let browser;
try{
 browser=await chromium.launch();
 for(const viewport of [{width:1280,height:900},{width:390,height:844}]){
  const page=await browser.newPage({viewport});
  const errors=[],external=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('request',r=>{if(!r.url().startsWith(url))external.push(r.url())});
  await page.goto(url);
  await expect(page.getByRole('heading',{name:'كيف نقرأ تغير السكان عبر الزمن؟'})).toBeVisible();
  await expect(page.locator('input,textarea,[role=search]')).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('dir','rtl');
  const year1992=page.getByRole('button',{name:'1992',exact:true});
  await year1992.focus();
  await page.keyboard.press('Enter');
  await expect(year1992).toHaveAttribute('aria-pressed','true');
  await expect(year1992).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button',{name:'استكشف القياس'})).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading',{name:'ماذا يسجل التعداد؟'})).toBeVisible();
  await expect(page.locator('#main')).toBeFocused();
  await expect(page.locator('[data-year="1992"] [data-value]')).toHaveAttribute('data-value',report.observations.find(o=>o.time.from==='1992'&&o.stratum.key==='total').value);
  await page.getByRole('button',{name:'قارن القياسين'}).click();
  for(const group of ['total','saudi','non_saudi']){
   const rows=report.observations.filter(o=>o.stratum.key===group);
   const filter=page.getByRole('button',{name:rows[0].stratum.description,exact:true});
   await filter.focus();
   await page.keyboard.press('Enter');
   await expect(filter).toHaveAttribute('aria-pressed','true');
   await expect(filter).toBeFocused();
   for(const o of rows)await expect(page.locator('[data-year="'+o.time.from+'"] [data-value]')).toHaveAttribute('data-value',o.value);
   await expect(page.locator('#difference')).toHaveText(BigInt(report.comparisons[group].difference).toLocaleString('en-US'));
   await expect(page.locator('.delta')).toContainText('لا يثبت صافي الهجرة');
  }
  const compareHash=await page.evaluate(()=>location.hash);
  for(const p of editorial.paths){
   await page.locator('button[data-target="'+p.target+'"]').click();
   await expect(page.locator('article h2').first()).toHaveText(p.title);
   await expect(page.locator('article')).toContainText(p.reason);
   await expect(page.locator('article')).toContainText(p.excerpt.text);
   await expect(page.locator('article a')).toHaveCount(p.references.length);
   for(let i=0;i<p.references.length;i++)await expect(page.locator('article a').nth(i)).toHaveAttribute('href',p.references[i].url);
   await page.reload();
   await expect(page.locator('article h2').first()).toHaveText(p.title);
   await page.getByRole('button',{name:'العودة إلى سياق الظاهرة'}).click();
   await expect(page.locator('#difference')).toHaveText('3,847,230');
   assert.equal(await page.evaluate(()=>location.hash),compareHash);
  }
  await page.reload();
  await expect(page.locator('#difference')).toHaveText('3,847,230');
  assert.equal(await page.evaluate(()=>location.hash),compareHash);
  await page.getByRole('button',{name:'الشاهد والمصدر'}).click();
  await expect(page.getByRole('link',{name:'جدول GLMM وملحقه الفني'})).toHaveAttribute('href',report.source.url);
  for(const o of report.observations.filter(o=>o.stratum.key==='non_saudi'))
   await expect(page.locator('li').filter({hasText:o.source.locator})).toBeVisible();
  await page.getByRole('button',{name:'كيف نفسر الفرق؟'}).click();
  for(const limit of report.limitations)await expect(page.locator('li').filter({hasText:limit})).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('link',{name:'جدول GLMM وملحقه الفني'})).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('heading',{name:'ما الذي نعرفه، وما الذي لا نعرفه؟'})).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('link',{name:'جدول GLMM وملحقه الفني'})).toBeVisible();
  await page.getByRole('button',{name:'العودة إلى المشهد'}).click();
  await expect(page.getByRole('button',{name:report.observations.find(o=>o.stratum.key==='non_saudi').stratum.description})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('button',{name:'1992',exact:true})).toHaveAttribute('aria-pressed','true');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.evaluate(()=>{location.hash='view=compare&group=unknown&year=1992'});
  await expect(page.getByRole('heading',{name:'كيف نقرأ تغير السكان عبر الزمن؟'})).toBeVisible();
  await expect(page.getByRole('button',{name:'1974',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.evaluate(()=>{location.hash='view=compare&group=total&year=1992&year=1974'});
  await expect(page.getByRole('heading',{name:'كيف نقرأ تغير السكان عبر الزمن؟'})).toBeVisible();
  await expect(page.getByRole('button',{name:'1974',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.evaluate(()=>{location.hash='view=related&group=total&year=1992&target=saudi_census&origin=evidence'});
  await expect(page.getByRole('heading',{name:'كيف نقرأ تغير السكان عبر الزمن؟'})).toBeVisible();
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log(JSON.stringify({viewport,observations:6,comparisons:3,source_and_limits:true,editorial_paths:4,keyboard:true,context_restore:true,external_requests:0,page_errors:0,publication:false}));
  await page.close();
 }
 malformed=true;
 const page=await browser.newPage();
 await page.goto(url);
 await expect(page.getByRole('heading',{name:'مادة المراجعة غير متاحة'})).toBeVisible();
 await expect(page.locator('[data-value]')).toHaveCount(0);
 await page.close();
}finally{
 if(browser)await browser.close();
 await new Promise(resolve=>server.close(resolve));
}
