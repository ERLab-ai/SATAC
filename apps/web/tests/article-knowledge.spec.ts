import {test,expect} from '@playwright/test';

test('article knowledge opens within the reader and returns without changing discovery context',async({page,request})=>{
 const release='a3700000-0000-4000-8000-000000000001',slug='hajr_yamama';
 const res=await request.get('/api/v1/articles/'+slug,{params:{release,include_inbound:'true',include_related_anchors:'true'}});
 expect(res.ok()).toBeTruthy();const article=await res.json();
 const id='f1400000-0000-4000-8000-000000000011',claim='f1400000-0000-4000-8000-000000000012';
 const name='مفهوم تجريبي',section=article.article.sections[0].title;
 const link={entity_id:id,kind:'Concept',name,name_version_id:claim,section};
 let mismatched=false,wrongVersion=false;
 const alias={name:'اسم عربي بديل للاختبار',lang:'ar',claim_id:'f1400000-0000-4000-8000-000000000014',version_id:'f1400000-0000-4000-8000-000000000015'};
 await page.route('**/api/v1/articles/'+slug+'?**',async r=>{
  const u=new URL(r.request().url());expect(u.searchParams.get('include_knowledge_entities')).toBe('true');
  await r.fulfill({json:{...article,knowledge_entities:[link,{...link,entity_id:'f1400000-0000-4000-8000-000000000013',section:'قسم غير موجود'}]}});
 });
 await page.route('**/api/v1/entities/'+id+'?**',async r=>{
  expect(new URL(r.request().url()).searchParams.get('release')).toBe(release);
  await r.fulfill({json:{release_id:mismatched?'a3600000-0000-4000-8000-000000000001':release,entity_id:id,kind:'Concept',names:[alias,{name,lang:'ar',claim_id:claim,version_id:claim}]}});
 });
 await page.route('**/api/v1/claims/'+claim+'?**',r=>{
  expect(new URL(r.request().url()).searchParams.get('release')).toBe(release);
  return r.fulfill({json:{release_id:release,claim:{claim_id:claim,version_id:wrongVersion?alias.version_id:claim,subject_id:id,predicate:'NAME',scientific_note:'سياق اختباري محصور في الاختبار',references:[]}}});
 });
 await page.goto('/?view=discovery&release='+release+'&scene=all&article='+slug);
 const panel=page.getByRole('complementary',{name:'الموسوعة'}),links=panel.getByTestId('article-knowledge');
 await expect(links.getByRole('button',{name:new RegExp(name)})).toHaveCount(1);
 const url=page.url();const button=links.getByRole('button',{name:new RegExp(name)});
 await button.click();
 const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
 await expect(card.getByRole('heading',{name,exact:true})).toBeFocused();
 await expect(card.getByTestId('article-knowledge-note')).toContainText('سياق اختباري محصور في الاختبار');
 await expect(card).not.toContainText(alias.name);
 await expect(panel.locator('.article-title')).toHaveText(article.article.title);
 expect(page.url()).toBe(url);
 await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
 await expect(card).toHaveCount(0);await expect(button).toBeFocused();
 wrongVersion=true;await button.click();
 await expect(card.getByRole('alert')).toBeVisible();
 await expect(card.getByTestId('article-knowledge-note')).toHaveCount(0);
 wrongVersion=false;
 await card.getByRole('button',{name:'إعادة المحاولة'}).click();
 await expect(card.getByRole('heading',{name,exact:true})).toBeFocused();
 await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
 await expect(button).toBeFocused();
 mismatched=true;await button.click();
 await expect(card.getByRole('alert')).toBeVisible();
 await expect(card.getByRole('heading',{name,exact:true})).toHaveCount(0);
 await panel.getByRole('button',{name:'العودة إلى المجلة'}).click();
 await expect(page.getByRole('complementary',{name:'مجلة الاكتشاف'})).toBeVisible();
});
