import {test,expect} from '@playwright/test';

test('release-pinned reading links, contents and wide mode preserve the article',async({page,request})=>{
 const release='a3700000-0000-4000-8000-000000000001';
 const response=await request.get('/api/v1/articles/zub',{params:{release}});
 expect(response.ok()).toBeTruthy();
 const {article}=await response.json();
 await page.goto('/?release='+release+'&article=zub');
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(panel.locator('.article-title')).toHaveText(article.title);
 await expect(page.getByLabel('الإصدار المعرفي')).toHaveValue(release);
 await panel.getByRole('button',{name:'قراءة موسّعة',exact:true}).click();
 await expect(panel).toHaveClass(/wide-reader/);
 await expect(panel.getByLabel('البحث في المقالات')).toBeHidden();
 await panel.getByRole('navigation',{name:'فهرس المقال'}).getByRole('button',{name:article.sections[0].title,exact:true}).click();
 await expect(panel.locator('#reader-section-0')).toBeFocused();
 await panel.getByRole('button',{name:'مشاركة المقال',exact:true}).click();
 const url=new URL(await panel.getByLabel('رابط المقال').inputValue());
 expect(url.searchParams.get('article')).toBe('zub');
 expect(url.searchParams.get('release')).toBe(release);
 await panel.getByRole('button',{name:'العودة إلى الأطلس',exact:true}).click();
 await expect(panel).not.toHaveClass(/wide-reader/);
 await expect(panel.locator('.article-title')).toHaveText(article.title);
 await page.goto(url.href);
 await expect(panel.locator('.article-title')).toHaveText(article.title);
});

test('mobile wide reader remains inside viewport',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?release=a3700000-0000-4000-8000-000000000001&article=zub');
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await panel.getByRole('button',{name:'قراءة موسّعة',exact:true}).click();
 const box=await panel.boundingBox();
 expect(box).not.toBeNull();
 expect(box!.x).toBeGreaterThanOrEqual(0);
 expect(box!.x+box!.width).toBeLessThanOrEqual(390);
 await panel.getByRole('navigation',{name:'فهرس المقال'}).getByRole('button',{name:'المراجع',exact:true}).click();
 await expect(panel.locator('#reader-references')).toBeFocused();
});

test('editorial discovery reuses release-scoped article references and explains their direction',async({page,request})=>{
 const release='a3700000-0000-4000-8000-000000000001',article='saudi_census_1974';
 const response=await request.get('/api/v1/articles/'+article,{params:{release,include_inbound:'true',include_related_anchors:'true'}});
 expect(response.ok()).toBeTruthy();
 const source=await response.json();
 expect(source.release_id).toBe(release);
 expect(source.related_topics.map((x:{id:string})=>x.id)).toEqual(['saudi_census','riyadh_urban','saudi_development_plans','women_education']);
 await page.goto('/?view=discovery&release='+release+'&scene=modern&article='+article);
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 const discovery=panel.getByTestId('reader-editorial-discovery');
 await expect(panel.locator('.article-title')).toHaveText(source.article.title);
 const outgoing=discovery.getByRole('region',{name:'موضوعات مرتبطة'});
 await expect(outgoing.getByRole('button')).toHaveCount(source.related_topics.length);
 for(const topic of source.related_topics){
  const button=outgoing.getByRole('button',{name:topic.title,exact:true});
  await expect(button).toHaveAccessibleDescription('إحالة تحريرية من المقال الحالي إلى هذا الموضوع.');
 }
 if(source.related_from.length){
  const incoming=discovery.getByRole('region',{name:'اقرأ أيضًا'});
  await expect(incoming.getByRole('button')).toHaveCount(source.related_from.length);
  for(const topic of source.related_from)await expect(incoming.getByRole('button',{name:topic.title,exact:true})).toHaveAccessibleDescription('هذا المقال يحيل إلى الموضوع الذي تقرؤه.');
 }
 const target=source.related_topics[0];
 await outgoing.getByRole('button',{name:target.title,exact:true}).click();
 await expect(panel.locator('.article-title')).toHaveText(target.title);
 await expect.poll(()=>new URL(page.url()).searchParams.get('release')).toBe(release);
 await expect.poll(()=>new URL(page.url()).searchParams.get('scene')).toBe('modern');
 await panel.getByRole('button',{name:'العودة إلى المجلة'}).click();
 await expect(page.getByRole('complementary',{name:'مجلة الاكتشاف'})).toBeVisible();
 await expect.poll(()=>new URL(page.url()).searchParams.get('scene')).toBe('modern');
 // Wrong release response is not a second authority for the requested context.
 await page.route('**/api/v1/articles/'+article+'?**',route=>route.fulfill({json:{...source,release_id:'a3600000-0000-4000-8000-000000000001'}}));
 await page.goto('/?view=discovery&release='+release+'&scene=modern&article='+article);
 await expect(panel.getByRole('alert')).toContainText('المقال غير متاح في هذا الإصدار');
 await expect(discovery).toHaveCount(0);
 await expect(panel.locator('.article-reader')).toHaveCount(0);
});

test('mustatil discovery uses the released architectural description and follows existing excavation and herding references',async({page,request})=>{
 const release='a3700000-0000-4000-8000-000000000001';
 const load=async(id:string)=>{
  const r=await request.get('/api/v1/articles/'+id,{params:{release,include_inbound:'true',include_related_anchors:'true'}});
  expect(r.ok()).toBeTruthy();return r.json();
 };
 const source=await load('mustatils_landscape'),excavation=await load('khaybar_mustatil_excavations'),herding=await load('neolithic_herding');
 await page.goto('/?view=discovery&release='+release+'&scene=deep');
 const magazine=page.getByRole('complementary',{name:'مجلة الاكتشاف'});
 await magazine.getByTestId('discovery-mustatils_landscape').getByRole('button',{name:/اكتشف المزيد/}).click();
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(panel.locator('.article-title')).toHaveText(source.article.title);
 const visual=panel.getByTestId('mustatil-reading-visual');
 await expect(visual.getByRole('img')).toBeVisible();
 await expect(visual).toContainText('ليس مسقطًا لمنشأة معينة');
 await expect(visual).toContainText('ولا يكفي التشابه الهندسي');
 const inbound=panel.getByRole('region',{name:'اقرأ أيضًا'});
 await inbound.getByRole('button',{name:excavation.article.title,exact:true}).click();
 await expect(panel.locator('.article-title')).toHaveText(excavation.article.title);
 await panel.getByRole('region',{name:'موضوعات مرتبطة'}).getByRole('button',{name:herding.article.title,exact:true}).click();
 await expect(panel.locator('.article-title')).toHaveText(herding.article.title);
 await expect(panel.getByTestId('mustatil-reading-visual')).toHaveCount(0);
 await panel.getByRole('button',{name:'العودة إلى المجلة'}).click();
 await expect(magazine.getByRole('button',{name:'ذاكرة الإنسان',exact:true})).toHaveAttribute('aria-pressed','true');
 // A changed passage in the read response must not leave the illustrative layout.
 await page.route('**/api/v1/articles/mustatils_landscape?**',r=>r.fulfill({json:{...source,article:{...source.article,sections:source.article.sections.filter((s:{title:string})=>s.title!=='مخطط معماري')}}}));
 await magazine.getByTestId('discovery-mustatils_landscape').getByRole('button',{name:/اكتشف المزيد/}).click();
 await expect(panel.locator('.article-title')).toHaveText(source.article.title);
 await expect(panel.getByTestId('mustatil-reading-visual')).toHaveCount(0);
});
test('early writing reader compares inscription date and material dating without fabricating glyphs',async({page,request})=>{
 const release='a3700000-0000-4000-8000-000000000001';
 const r=await request.get('/api/v1/articles/early_arabic_writing',{params:{release,include_inbound:'true',include_related_anchors:'true'}});
 expect(r.ok()).toBeTruthy();const source=await r.json();
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?view=discovery&release='+release+'&article=early_arabic_writing');
 const panel=page.getByRole('complementary',{name:'الموسوعة'}),visual=panel.getByTestId('writing-reading-visual');
 await expect(panel.locator('.article-title')).toHaveText(source.article.title);
 await expect(visual).toContainText(source.article.sections.find((s:{title:string})=>s.title==='نقش زهير').text);
 await expect(visual).toContainText(source.article.sections.find((s:{title:string})=>s.title==='المخطوط ومادة الكتابة').text);
 await expect(visual).toContainText('لا سلسلة انتقال خطي');
 await expect(visual.locator('svg,img')).toHaveCount(0);
 await expect(panel.getByRole('heading',{name:'مراجع المقال'})).toBeVisible();
 await page.route('**/api/v1/articles/early_arabic_writing?**',r=>r.fulfill({json:{...source,article:{...source.article,sections:source.article.sections.filter((s:{title:string})=>s.title!=='المخطوط ومادة الكتابة')}}}));
 await page.reload();
 await expect(panel.locator('.article-title')).toHaveText(source.article.title);
 await expect(visual).toHaveCount(0);
});
