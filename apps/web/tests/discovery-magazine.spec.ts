import {test,expect} from '@playwright/test';
import {placeDefinitions} from '../src/placeDefinitions';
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

test('magazine and atlas share the existing knowledge lens without additional list reads',async({page,request})=>{
 const res=await request.get('/api/v1/articles',{params:{release:rich,era:'all'}});
 expect(res.ok()).toBeTruthy();
 const data=await res.json();
 const water=data.articles.filter((a:{category:string})=>(placeDefinitions.category_roots[a.category]??[]).includes('water'));
 expect(water.length).toBeGreaterThan(0);
 let reads=0;
 page.on('request',r=>{
  const u=new URL(r.url());
  if(u.pathname==='/api/v1/articles'&&u.searchParams.get('release')===rich&&u.searchParams.get('era')==='all'&&!u.searchParams.has('include_timeline'))reads++;
 });
 await page.goto('/?view=discovery&release='+rich);
 const magazine=page.getByRole('complementary',{name:'مجلة الاكتشاف'});
 const lens=magazine.getByLabel('عدسة معرفة المجلة');
 await expect(magazine.getByTestId('magazine-topic-count')).toHaveText(data.articles.length+' موضوعًا من المواد المسترجعة');
 const initialReads=reads;
 await lens.selectOption('water');
 await expect(magazine.getByTestId('magazine-topic-count')).toHaveText(water.length+' موضوعًا من المواد المسترجعة');
 await expect.poll(()=>new URL(page.url()).searchParams.get('lens')).toBe('water');
 const cards=magazine.locator('.discovery-grid article');
 expect(await cards.count()).toBeGreaterThan(0);
 const allowed=new Set(water.map((a:{id:string})=>'discovery-'+a.id));
 for(const id of await cards.evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-testid'))))expect(allowed.has(id)).toBeTruthy();
 await expect(cards.first().getByTestId('magazine-discovery-reason')).toContainText('المياه');
 expect(reads).toBe(initialReads);
 await magazine.getByRole('button',{name:'ذاكرة الإنسان',exact:true}).click();
 const deepWater=water.filter((a:{eras:string[]})=>a.eras.includes('deep'));
 await expect(magazine.getByTestId('magazine-topic-count')).toHaveText(deepWater.length+' موضوعًا من المواد المسترجعة');
 expect(reads).toBe(initialReads);
 await magazine.getByRole('button',{name:'كل العصور',exact:true}).click();
 const first=cards.first(),title=await first.locator('.discovery-title').innerText();
 await first.getByRole('button',{name:/اكتشف المزيد/}).click();
 const reader=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(reader.locator('.article-title')).toHaveText(title);
 await reader.getByRole('button',{name:'العودة إلى المجلة'}).click();
 await expect(lens).toHaveValue('water');
 await expect(magazine.getByTestId('magazine-topic-count')).toHaveText(water.length+' موضوعًا من المواد المسترجعة');
 await page.reload();
 await expect(lens).toHaveValue('water');
 await expect(magazine.getByTestId('magazine-topic-count')).toHaveText(water.length+' موضوعًا من المواد المسترجعة');
 await magazine.getByRole('button',{name:'اكتشف المكان على الأطلس'}).click();
 await expect(page.getByTestId('map')).toHaveAttribute('data-ready','true',{timeout:20000});
 await page.getByRole('button',{name:'خلية مركز الخريطة H3',exact:true}).click();
 const place=page.getByTestId('h3-place-card');
 await expect(place.getByLabel('عدسة معرفة H3')).toHaveValue('water');
 await expect.poll(()=>new URL(page.url()).searchParams.get('lens')).toBe('water');
});

test('Yamama discovery opens a real geographical context, not an unavailable poem',async({page,request})=>{
 const res=await request.get('/api/v1/articles/hajr_yamama',{params:{release:rich,include_inbound:'true',include_related_anchors:'true'}});
 expect(res.ok()).toBeTruthy();const source=await res.json();
 expect(source.article.related).toContain('wadi_hanifa');
 await page.goto('/?view=discovery&release='+rich+'&scene=ancient&lens=human');
 const magazine=page.getByRole('complementary',{name:'مجلة الاكتشاف'});
 const card=magazine.getByTestId('discovery-hajr_yamama');
 await expect(card).toContainText('كيف نقرأ أسماء المواضع والأقاليم عبر الزمن؟');
 await expect(card).toContainText(source.article.summary);
 await card.getByRole('button',{name:/اكتشف المزيد/}).click();
 const reader=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(reader.locator('.article-title')).toHaveText(source.article.title);
 await expect(reader).toContainText(source.article.sections.find((s:{title:string})=>s.title==='المدينة والإقليم').text);
 const target=source.related_topics.find((r:{id:string})=>r.id==='wadi_hanifa');
 expect(target).toBeTruthy();
 await reader.getByRole('region',{name:'موضوعات مرتبطة'}).getByRole('button',{name:target.title,exact:true}).click();
 await expect(reader.locator('.article-title')).toHaveText(target.title);
 await reader.getByRole('button',{name:'العودة إلى المجلة'}).click();
 await expect(magazine.getByLabel('عدسة معرفة المجلة')).toHaveValue('human');
 await expect(card).toBeVisible();
 await expect.poll(()=>new URL(page.url()).searchParams.get('scene')).toBe('ancient');
 await magazine.getByLabel('إصدار المجلة').selectOption(early);
 await expect(magazine.getByTestId('magazine-topic-count')).toBeVisible();
 await expect(card).toHaveCount(0);
});
