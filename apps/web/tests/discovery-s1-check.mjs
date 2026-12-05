// S1 isolated prototype: verify catalog excerpts and no-query discovery.
import { chromium, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';

const root = new URL('../../../', import.meta.url);
const html = await readFile(new URL('docs/prototypes/discovery-first-s1.html', root));
const collections = [
  'heritage_connections.v1.json',
  'landscape_prehistory.v1.json',
  'late_antiquity_early_islam.v1.json',
];
const catalog = new Map();
for (const name of collections) {
  const raw = JSON.parse(await readFile(new URL('data/migration_samples/'+name,root),'utf8'));
  for (const row of raw.articles) {
    const article = row.article ?? row;
    catalog.set(article.id, {article, sources:raw.sources});
  }
}
const server = createServer((req,res)=>{
  if (req.url !== '/' && req.url !== '/favicon.ico') {
    res.writeHead(404).end(); return;
  }
  if (req.url === '/favicon.ico') { res.writeHead(204).end(); return; }
  res.writeHead(200,{'content-type':'text/html; charset=utf-8'}).end(html);
});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
const url='http://127.0.0.1:'+server.address().port+'/';
const results=[];
let browser;
try {
  browser=await chromium.launch();
  for (const viewport of [{width:1280,height:900},{width:390,height:844}]) {
    const page=await browser.newPage({viewport});
    const errors=[],external=[];
    page.on('pageerror',e=>errors.push(String(e)));
    page.on('request',r=>{if(!r.url().startsWith(url))external.push(r.url())});
    await page.goto(url);
    const data=await page.evaluate(()=>topics);
    assert.equal(data.length,5);
    assert.deepEqual(data.map(t=>t.id),['badr','mustatils','asha','abraha','jazm']);
    let sections=0;
    for (const t of data) {
      const row=catalog.get(t.article);assert(row);
      assert.equal(t.title,row.article.title);
      assert.equal(t.summary,row.article.summary);
      for(const [title,body] of t.sections){
        assert(row.article.sections.some(s=>s.title===title&&s.text===body));sections++;
      }
      assert(row.article.sources.some(id=>row.sources[id][1]===t.source));
      for(const [id,reason] of t.next)assert(id!==t.id&&data.some(x=>x.id===id)&&reason.length>5);
    }
    assert.equal(sections,8);
    await expect(page.locator('.tile')).toHaveCount(5);
    await expect(page.locator('input,textarea,[role=search]')).toHaveCount(0);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    for(const id of data.map(t=>t.id)){
      await page.locator('[data-topic='+id+']').click();
      await expect(page.locator('article')).toBeVisible();
      await expect(page.locator('article a')).toHaveCount(1);
      await expect(page.locator('article .context')).not.toBeEmpty();
      await page.getByRole('button',{name:'العودة إلى المشهد'}).click();
      await expect(page.locator('.tile')).toHaveCount(5);
    }
    await page.getByRole('button',{name:'المكان',exact:true}).click();
    await page.getByRole('button',{name:'شمال غرب الجزيرة',exact:true}).click();
    await expect(page.locator('.tile')).toHaveCount(2);
    await page.locator('[data-topic=mustatils]').click();
    const hash=await page.evaluate(()=>location.hash);
    await page.reload();
    await expect(page.locator('article h1')).toHaveText('لماذا شيّد الإنسان منشآت حجرية قبل المدن؟');
    assert.equal(await page.evaluate(()=>location.hash),hash);
    await page.locator('.links button').first().click();
    await expect(page.locator('article h1')).toHaveText('كيف تحولت أشكال الحروف إلى وسيلة لحفظ المعرفة؟');
    await page.goBack();
    await expect(page.locator('article h1')).toHaveText('لماذا شيّد الإنسان منشآت حجرية قبل المدن؟');
    await page.getByRole('button',{name:'العودة إلى المشهد'}).click();
    await expect(page.locator('.tile')).toHaveCount(2);
    await expect(page.getByRole('button',{name:'شمال غرب الجزيرة',exact:true})).toHaveAttribute('aria-pressed','true');
    await page.getByRole('button',{name:'الزمن',exact:true}).click();
    await page.getByRole('button',{name:'قبيل الإسلام',exact:true}).click();
    await expect(page.locator('.tile')).toHaveCount(2);
    await page.getByRole('button',{name:'المعرفة',exact:true}).click();
    await page.getByRole('button',{name:'اللغة والثقافة',exact:true}).click();
    await expect(page.locator('.tile')).toHaveCount(2);
    await page.locator('[data-topic=asha]').focus();await page.keyboard.press('Enter');
    await expect(page.locator('article h1')).toHaveText('ماذا تكشف القصيدة عن عالم الشاعر؟');
    await expect(page.locator('.context')).toContainText('ليست مادة عن المعلقة ذاتها');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.evaluate(()=>{location.hash='#%ZZ'});
    await expect(page.locator('.tile')).toHaveCount(5);
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
    results.push({viewport,topics:5,exact_excerpts:8,no_query:true,scope_navigation:true,return_and_reload:true,keyboard:true,invalid_hash:true,external_requests:0,page_errors:0});
    await page.close();
  }
  console.log(JSON.stringify({prototype_check:'passed',browser:browser.version(),results,product_acceptance:false,production_release:false}));
} finally {
  if(browser)await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
