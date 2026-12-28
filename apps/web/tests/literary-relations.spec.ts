import {test,expect} from '@playwright/test';

// Browser contract fixture only: no write to the knowledge database or public release.
test('literary relation cards navigate both ways, pin the release and reject a mismatched response',async({page})=>{
 const release='a3700000-0000-4000-8000-000000000001';
 const person='f1400000-0000-4000-8000-000000000001',work='f1400000-0000-4000-8000-000000000002';
 const pc='f1400000-0000-4000-8000-000000000003',wc='f1400000-0000-4000-8000-000000000004';
 const rc='f1400000-0000-4000-8000-000000000005';
 const names=[{entity_id:person,kind:'Person',name:'مؤلف تجريبي',lang:'ar',claim_id:pc,version_id:pc},{entity_id:work,kind:'Work',name:'عمل تجريبي',lang:'ar',claim_id:wc,version_id:wc}];
 let mismatch=false,reads=0;
 await page.route('**/api/v1/explore?**',async r=>{
  const u=new URL(r.request().url());if(u.searchParams.get('q')!=='مؤلف تجريبي')return r.continue();
  expect(u.searchParams.get('release')).toBe(release);
  await r.fulfill({json:{results:[names[0]],next_after:null,references:[],references_truncated:false}});
 });
 await page.route('**/api/v1/entities/*?**',async r=>{
  const u=new URL(r.request().url()),n=names.find(x=>u.pathname.endsWith('/'+x.entity_id));
  if(!n)return r.continue();expect(u.searchParams.get('release')).toBe(release);
  await r.fulfill({json:{release_id:release,entity_id:n.entity_id,kind:n.kind,names:[n]}});
 });
 await page.route('**/api/v1/claims/*?**',async r=>{
  const u=new URL(r.request().url());if(![pc,wc].some(c=>u.pathname.endsWith('/'+c)))return r.continue();
  expect(u.searchParams.get('release')).toBe(release);
  await r.fulfill({json:{release_id:release,claim:{references:[]}}});
 });
 await page.route('**/api/v1/relations?**',async r=>{
  const u=new URL(r.request().url());if(![person,work].includes(u.searchParams.get('entity_id')??''))return r.continue();
  reads++;expect(u.searchParams.get('release')).toBe(release);expect(u.searchParams.get('direction')).toBe('both');
  await r.fulfill({json:{release_id:mismatch?'a3600000-0000-4000-8000-000000000001':release,next_after:null,claims:u.searchParams.get('predicate')==='AUTHORED'?[{claim_id:rc,version_id:rc,subject_id:person,object_id:work,predicate:'AUTHORED',references:[{source_version_id:rc,title:'مصدر تجريبي',locator:'ص 1',stance:'supports'}]}]:[]}});
 });
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?view=gis&release='+release);
 await page.locator('#search').fill('مؤلف تجريبي');
 await page.locator('.search').getByRole('button',{name:'بحث',exact:true}).click();
 await page.getByRole('region',{name:'نتائج البحث',exact:true}).getByRole('button',{name:/مؤلف تجريبي/}).click();
 const panel=page.getByRole('complementary',{name:'تفاصيل الكيان'}),relations=panel.getByTestId('literary-relations');
 await expect(panel.getByRole('heading',{name:'مؤلف تجريبي',exact:true})).toBeVisible();
 expect(reads).toBe(0);
 await relations.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
 await expect(relations.getByTestId('literary-relation')).toContainText('ألّف');
 await relations.getByText('السياق والمراجع',{exact:true}).click();
 await expect(relations.getByText('مصدر تجريبي',{exact:false})).toBeVisible();
 await relations.getByRole('button',{name:'عمل تجريبي',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'عمل تجريبي',exact:true})).toBeVisible();
 await relations.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
 await expect(relations.getByTestId('literary-relation')).toContainText('المؤلف');
 await relations.getByRole('button',{name:'مؤلف تجريبي',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'مؤلف تجريبي',exact:true})).toBeVisible();
 mismatch=true;
 await relations.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
 await expect(relations.getByRole('region',{name:'علاقات التأليف'}).getByRole('alert')).toBeVisible();
 await expect(relations.getByTestId('literary-relation')).toHaveCount(0);
 await expect(page.getByLabel('الإصدار المعرفي')).toHaveValue(release);
});
