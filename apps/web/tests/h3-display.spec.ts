import {test,expect} from '@playwright/test';
import {normalizeDisplayBounds} from '../src/H3Display';
test('wide world and wrapped extents stay within the geometry API domain',()=>{
 expect(normalizeDisplayBounds([-250,-90,250,90])).toEqual([-180,-90,180,90]);
 expect(normalizeDisplayBounds([170,-20,-170,20])).toEqual([170,-20,190,20]);
});

test('optional H3 reference overlay starts off and follows map extent',async({page})=>{
 await page.goto('/?view=gis');
 await expect(page.getByTestId('map')).toHaveAttribute('data-ready','true',{timeout:20000});
 await page.getByRole('button',{name:'الطبقات',exact:true}).click();
 const toggle=page.getByRole('checkbox',{name:'الشبكة متعددة المقاييس (تجريبية)',exact:true});
 await expect(toggle).not.toBeChecked();
 await expect(page.getByTestId('h3-legend')).toHaveCount(0);
 const response=page.waitForResponse(r=>r.url().includes('/api/v1/h3/viewport')&&r.status()===200);
 await toggle.check();
 await page.getByRole('button',{name:'إغلاق الطبقات',exact:true}).click();
 const first=await (await response).json();
 expect(first.drawn_count).toBeGreaterThan(0);
 await expect(page.getByTestId('h3-legend')).toContainText('تغطية تجريبية غير مكتملة');
 const next=page.waitForResponse(r=>r.url().includes('/api/v1/h3/viewport')&&r.status()===200);
 await page.getByRole('button',{name:'العالم',exact:true}).click();
 await next;
 await expect(page.getByTestId('h3-legend')).toContainText('تغطية تجريبية غير مكتملة');
 await page.getByRole('button',{name:'الطبقات',exact:true}).click();
 await toggle.uncheck();
 await expect(page.getByTestId('h3-legend')).toHaveCount(0);
});

test('H3 center selection opens release-scoped card and preserves chosen lens',async({page})=>{
 await page.goto('/?view=gis');
 await expect(page.getByTestId('map')).toHaveAttribute('data-ready','true',{timeout:20000});
 await expect(page.getByLabel('الإصدار المعرفي')).not.toHaveValue('');
 await page.getByRole('button',{name:'الطبقات',exact:true}).click();
 await page.getByRole('checkbox',{name:'الشبكة متعددة المقاييس (تجريبية)',exact:true}).check();
 await page.getByRole('button',{name:'إغلاق الطبقات',exact:true}).click();
 await page.getByRole('button',{name:'خلية مركز الخريطة H3',exact:true}).click();
 const card=page.getByTestId('h3-place-card');
 await expect(card).toBeVisible();
 await expect(card.getByTestId('h3-topic-count')).toBeVisible();
 await card.getByLabel('عدسة معرفة H3').selectOption('water');
 await expect(card.getByLabel('عدسة معرفة H3')).toHaveValue('water');
 await expect(card.getByTestId('h3-cell-id')).toHaveText(/^[0-9a-f]{15}$/);
});
test('H3 reference article lookup follows actual H3 and released catalog',async({request})=>{
 const point=await request.get('/api/v1/h3/point?lon=46.72&lat=24.64&resolution=4');
 expect(point.ok()).toBeTruthy();
 const {cell_id}=await point.json();
 const catalog=await (await request.get('/api/v1/articles')).json();
 const release=catalog.release_id;
 const found=await request.get('/api/v1/h3/cells/'+cell_id+'/articles?release='+release);
 expect(found.ok()).toBeTruthy();
 const d=await found.json();
 expect(d.release_id).toBe(release);
 expect(d.article_role).toBe('reference_anchor_only');
 expect(d.local_presence_asserted).toBe(false);
 expect(d.articles.some((a:{id:string})=>a.id==='riyadh')).toBe(true);
 const filtered=await (await request.get('/api/v1/h3/cells/'+cell_id+'/articles?release='+release+'&era=deep')).json();
 expect(filtered.articles.some((a:{id:string})=>a.id==='riyadh')).toBe(false);
 expect((await request.get('/api/v1/h3/cells/'+cell_id+'/articles?release=00000000-0000-0000-0000-000000000000')).status()).toBe(404);
 expect((await request.get('/api/v1/h3/cells/'+cell_id+'/articles')).status()).toBe(422);
});

test('dated H3 context is opt-in and keeps the selected year',async({page})=>{
 await page.goto('/?view=gis');
 await expect(page.getByTestId('map')).toHaveAttribute('data-ready','true',{timeout:20000});
 await expect(page.getByLabel('الإصدار المعرفي')).not.toHaveValue('');
 await page.getByLabel('السنة التاريخية').fill('550');
 await page.getByRole('button',{name:'تطبيق الزمن',exact:true}).click();
 await page.getByRole('button',{name:'الطبقات',exact:true}).click();
 await page.getByRole('checkbox',{name:'الشبكة متعددة المقاييس (تجريبية)',exact:true}).check();
 await page.getByRole('button',{name:'إغلاق الطبقات',exact:true}).click();
 await page.getByRole('button',{name:'خلية مركز الخريطة H3',exact:true}).click();
 const card=page.getByTestId('h3-place-card');
 await expect(card.getByTestId('h3-topic-count')).toHaveCount(0);
 await card.getByRole('button',{name:'استكشف السياق المرجعي دون تغيير السنة',exact:true}).click();
 await expect(card.getByTestId('h3-context-note')).toBeVisible();
 await expect(card.getByTestId('h3-topic-count')).toBeVisible();
 await expect(page.getByLabel('السنة التاريخية')).toHaveValue('550');
 await card.getByRole('button',{name:'إخفاء السياق المرجعي',exact:true}).click();
 await expect(card.getByTestId('h3-topic-count')).toHaveCount(0);
 await expect(page.getByLabel('السنة التاريخية')).toHaveValue('550');
});
