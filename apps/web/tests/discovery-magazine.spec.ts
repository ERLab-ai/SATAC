import {test,expect} from '@playwright/test';
const rich='a2700000-0000-4000-8000-000000000001',early='a1400000-0000-4000-8000-000000000001';
const featured=['badr_local','mustatils_landscape','lakhmid_hira','himyar_aksum','early_arabic_writing'];

test('discovery begins without a query and reads the selected release',async({page,request})=>{
 const queries:string[]=[];
 page.on('request',r=>{if(new URL(r.url()).pathname==='/api/v1/explore')queries.push(r.url());});
 const res=await request.get('/api/v1/articles',{params:{release:rich,era:'all'}});
 expect(res.ok()).toBeTruthy();
 const data=await res.json();
 await page.goto('/?view=discovery&release='+rich);
 const magazine=page.getByRole('complementary',{name:'مجلة الاكتشاف'});
 await expect(magazine).toBeVisible();
 await expect(page.locator('#atlas-search')).toHaveAttribute('inert','');
 await expect(magazine.getByLabel('إصدار المجلة')).toHaveValue(rich);
 for(const id of featured){
   const row=data.articles.find((a:{id:string})=>a.id===id);
   expect(row).toBeTruthy();
   const card=magazine.getByTestId('discovery-'+id);
   await expect(card).toContainText(row.title);
   await expect(card).toContainText(row.summary);
 }
 await magazine.getByRole('button',{name:'ذاكرة الإنسان',exact:true}).click();
 await expect(magazine.getByTestId('discovery-badr_local')).toHaveCount(0);
 const card=magazine.getByTestId('discovery-mustatils_landscape');
 await card.getByRole('button',{name:/اكتشف المزيد/}).click();
 const reader=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(reader.locator('.article-title')).toHaveText(data.articles.find((a:{id:string})=>a.id==='mustatils_landscape').title);
 await reader.getByRole('button',{name:'العودة إلى المجلة',exact:true}).click();
 await expect(magazine.getByRole('button',{name:'ذاكرة الإنسان',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(card).toBeVisible();
 expect(queries).toEqual([]);
 // Older release: do not display article titles or questions from a newer one.
 await magazine.getByLabel('إصدار المجلة').selectOption(early);
 await expect(magazine.getByLabel('إصدار المجلة')).toHaveValue(early);
 await expect(magazine.locator('.discovery-grid article').first()).toBeVisible();
 for(const id of featured)await expect(magazine.getByTestId('discovery-'+id)).toHaveCount(0);
});

test('magazine handles failed reads without showing stale content and fits mobile',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 let fail=true;
 await page.route('**/api/v1/articles?**',async route=>{
   const u=new URL(route.request().url());
   if(fail&&u.searchParams.get('release')===rich&&u.searchParams.get('era')==='all'&&!u.searchParams.has('include_timeline')){
     await route.fulfill({status:403,body:'forbidden'});return;
   }
   await route.continue();
 });
 await page.goto('/?view=discovery&release='+rich);
 const magazine=page.getByRole('complementary',{name:'مجلة الاكتشاف'});
 await expect(magazine.getByRole('alert')).toContainText('تعذر تحميل');
 await expect(magazine.locator('.discovery-grid article')).toHaveCount(0);
 fail=false;
 await magazine.getByRole('button',{name:'إعادة المحاولة'}).click();
 await expect(magazine.getByTestId('discovery-badr_local')).toBeVisible();
 const box=await magazine.boundingBox();
 expect(box).not.toBeNull();expect(box!.x).toBeGreaterThanOrEqual(0);expect(box!.x+box!.width).toBeLessThanOrEqual(390);
 await magazine.getByRole('button',{name:'اكتشف المكان على الأطلس',exact:true}).click();
 await expect(magazine).toHaveCount(0);
 await expect(page.getByTestId('map')).toBeVisible();
 await expect(page.locator('#atlas-search')).not.toHaveAttribute('inert','');
});
