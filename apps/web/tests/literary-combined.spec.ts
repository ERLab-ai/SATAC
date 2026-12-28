import {test,expect} from '@playwright/test';
import {measureBrowserPhase,saveJourneyMetrics,timedGet,summarizeMetrics,type APIMetric} from './d22-journey-diagnostics';

const release='d1400000-0000-4000-8000-000000000003',base='a3700000-0000-4000-8000-000000000004';
test.skip(process.env.SATAC_D14_REHEARSAL!=='1','combined release exists only in a disposable CI clone');

test('real author and literary work round trip from magazine and return to scene',async({page,request})=>{
 const r=await request.get('/api/v1/articles/hajr_yamama',{params:{release,include_knowledge_entities:'true'}});
 expect(r.ok()).toBeTruthy();const data=await r.json();
 expect(data.knowledge_entities).toHaveLength(2);
 const person=data.knowledge_entities.find((x:{kind:string})=>x.kind==='Person'),work=data.knowledge_entities.find((x:{kind:string})=>x.kind==='Work');
 expect(person.name).toBe('الأعشى ميمون بن قيس');expect(work.name).toContain('معلقة الأعشى');
 await page.goto('/?view=discovery&release='+release+'&scene=ancient&lens=human');
 const magazine=page.getByRole('complementary',{name:'مجلة الاكتشاف'});
 await magazine.getByTestId('discovery-hajr_yamama').getByRole('button',{name:/اكتشف المزيد/}).click();
 const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
 await expect(reader.locator('.article-title')).toHaveText(data.article.title);
 await links.getByRole('button',{name:/الأعشى ميمون بن قيس/}).click();
 const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
 await expect(card.getByRole('heading',{name:person.name,exact:true})).toBeVisible();
 await card.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
 let relation=card.getByTestId('literary-relation');
 await expect(relation).toContainText('ألّف');
 await relation.getByText('السياق والمراجع',{exact:true}).click();
 await expect(relation).toContainText('المعلقة الثامنة');
 await relation.getByRole('button',{name:work.name,exact:true}).click();
 await expect(card.getByRole('heading',{name:work.name,exact:true})).toBeVisible();
 const excerpts=card.getByTestId('text-excerpts');
 await expect(excerpts.getByTestId('text-excerpt')).toHaveCount(1);
 await expect(excerpts.locator('blockquote')).toContainText('ودِّع هريرة إنَّ الرَّكب مرتحل');
 await excerpts.getByText('مصدر المقتطف',{exact:true}).click();
 await expect(excerpts).toContainText('البيت الأول');
 const reading=card.getByTestId('text-reading');
 await reading.locator('summary').first().click();
 await expect(reading.getByTestId('reading-verse')).toHaveCount(64);
 await expect(reading.getByTestId('reading-verse').first()).toContainText('ودِّع هريرة');
 await expect(reading.getByTestId('reading-verse').last()).toContainText('البطل');
 await reading.getByText('مصدر القراءة',{exact:true}).click();
 await expect(reading).toContainText('٣٦٦–٤٢٩');
 await card.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
 relation=card.getByTestId('literary-relation');
 await expect(relation).toContainText('المؤلف');
 await relation.getByRole('button',{name:person.name,exact:true}).click();
 await expect(card.getByRole('heading',{name:person.name,exact:true})).toBeVisible();
 await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
 await expect(card).toHaveCount(0);
 await reader.getByRole('button',{name:'العودة إلى المجلة'}).click();
 await expect(magazine.getByLabel('عدسة معرفة المجلة')).toHaveValue('human');
 await expect.poll(()=>new URL(page.url()).searchParams.get('scene')).toBe('ancient');
 await expect(magazine.getByLabel('إصدار المجلة')).toHaveValue(release);
 await magazine.getByLabel('إصدار المجلة').selectOption(base);
 await magazine.getByTestId('discovery-hajr_yamama').getByRole('button',{name:/اكتشف المزيد/}).click();
 await expect(reader.locator('.article-title')).toHaveText(data.article.title);
 await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
});

test('real inscription and historical person round trip from atlas H3 reference article',async({page,request})=>{
 const r=await request.get('/api/v1/articles/region_najran',{params:{release,include_knowledge_entities:'true'}});
 expect(r.ok()).toBeTruthy();const data=await r.json();
 const person=data.knowledge_entities.find((x:{kind:string})=>x.kind==='Person'),artifact=data.knowledge_entities.find((x:{kind:string})=>x.kind==='Artifact');
 expect(person.name).toBe('أبرهة');expect(artifact.name).toContain('Ry 506');
 const [lon,lat]=data.article.location;
 const p=await request.get('/api/v1/h3/point',{params:{lon,lat,resolution:5}});
 expect(p.ok()).toBeTruthy();const {cell_id}=await p.json();
 await page.goto('/?view=h3&release='+release+'&cell='+cell_id+'&lens=all');
 const place=page.getByTestId('h3-place-card');
 await place.getByTestId('h3-discovery-topics').getByRole('button').filter({hasText:data.article.title}).click();
 const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
 await expect(reader.locator('.article-title')).toHaveText(data.article.title);
 await links.getByRole('button',{name:/أبرهة/}).click();
 const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
 await expect(card.getByRole('heading',{name:person.name,exact:true})).toBeVisible();
 await card.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
 let relation=card.getByTestId('literary-relation');
 await expect(relation).toHaveCount(2);
 const third=relation.filter({hasText:'نقش مريغان 3'});
 await expect(third).toContainText('يشهد عليه');
 await third.getByRole('button',{name:'نقش مريغان 3',exact:true}).click();
 await expect(card.getByRole('heading',{name:'نقش مريغان 3',exact:true})).toBeVisible();
 await expect(card).toContainText('لا يحمل النقش تاريخًا صريحًا');
 await expect(card.getByTestId('text-excerpts')).toHaveCount(0);
 await card.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
 await card.getByTestId('literary-relation').getByRole('button',{name:person.name,exact:true}).click();
 await expect(card.getByRole('heading',{name:person.name,exact:true})).toBeVisible();
 await card.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
 relation=card.getByTestId('literary-relation');
 await expect(relation).toHaveCount(2);
 await relation.getByRole('button',{name:artifact.name,exact:true}).click();
 await expect(card.getByRole('heading',{name:artifact.name,exact:true})).toBeVisible();
 await expect(card.getByTestId('text-excerpts')).toHaveCount(0);
 await expect(card.getByTestId('text-readings')).toHaveCount(0);
 await card.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
 relation=card.getByTestId('literary-relation');
 await expect(relation).toContainText('يشهد على');
 await relation.getByText('السياق والمراجع',{exact:true}).click();
 await expect(relation).toContainText('Beeston');
 await relation.getByRole('button',{name:person.name,exact:true}).click();
 await expect(card.getByRole('heading',{name:person.name,exact:true})).toBeVisible();
 await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
 await reader.getByRole('button',{name:'العودة إلى المكان'}).click();
 await expect(place.getByTestId('h3-cell-id')).toHaveText(cell_id);
 await expect.poll(()=>new URL(page.url()).searchParams.get('cell')).toBe(cell_id);
 expect(new URL(page.url()).searchParams.get('release')).toBe(release);
});

test('real concept remains readable without fabricated relationship, date or location',async({page,request})=>{
 const r=await request.get('/api/v1/articles/early_arabic_writing',{params:{release,include_knowledge_entities:'true'}});
 expect(r.ok()).toBeTruthy();const data=await r.json();
 expect(data.knowledge_entities).toHaveLength(1);
 expect(data.knowledge_entities[0].kind).toBe('Concept');
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?release='+release+'&article=early_arabic_writing');
 const reader=page.getByRole('complementary',{name:'الموسوعة'});
 const links=reader.getByTestId('article-knowledge');
 await links.getByRole('button',{name:/خط الجزم/}).click();
 const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
 await expect(card.getByRole('heading',{name:'خط الجزم',exact:true})).toBeVisible();
 await expect(card.getByTestId('literary-relations')).toHaveCount(0);
 await card.getByText('مراجع الكيان',{exact:true}).click();
 await expect(card).toContainText('واس');
 await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
 await expect(card).toHaveCount(0);
});


test('real manuscript is distinct from the authored work and searchable in the same release',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?view=gis&release='+release);
 await page.locator('#search').fill('البكري الأندلسي');
 await page.locator('.search').getByRole('button',{name:'بحث',exact:true}).click();
 await page.getByRole('region',{name:'نتائج البحث',exact:true}).getByRole('button',{name:/البكري الأندلسي/}).click();
 const panel=page.getByRole('complementary',{name:'تفاصيل الكيان'}),relations=panel.getByTestId('literary-relations');
 await expect(panel.getByRole('heading',{name:'البكري الأندلسي',exact:true})).toBeVisible();
 await relations.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
 await relations.getByRole('button',{name:'معجم ما استعجم من أسماء البلدان',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'معجم ما استعجم من أسماء البلدان',exact:true})).toBeVisible();
 await relations.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
 await relations.getByRole('button',{name:'نسخة معجم ما استعجم — المحمودية (669هـ)',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'نسخة معجم ما استعجم — المحمودية (669هـ)',exact:true})).toBeVisible();
 await expect(panel).toContainText('مخطوط');
 await expect(panel).toContainText('لم يُتحقق من رقم الحفظ');
 await expect(panel.getByTestId('text-readings')).toHaveCount(0);
 await relations.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
 await relations.getByRole('button',{name:'معجم ما استعجم من أسماء البلدان',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'معجم ما استعجم من أسماء البلدان',exact:true})).toBeVisible();
 await expect(page.getByLabel('الإصدار المعرفي')).toHaveValue(release);
});


test('real waqf library article connects all seven entities and keeps magazine context',async({page,request})=>{
 const slug='hejaz_waqf_libraries';
 const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
 expect(response.ok()).toBeTruthy();
 const data=await response.json();
 expect(data.knowledge_entities).toHaveLength(7);
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?view=discovery&release='+release+'&scene=all&article='+slug);
 const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
 await expect(reader.locator('.article-title')).toHaveText(data.article.title);
 await expect(links.getByRole('button')).toHaveCount(7);
 const context=page.url();
 const origin=links.getByRole('button',{name:/البكري الأندلسي/});
 await origin.click();
 const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
 await expect(card.getByRole('heading',{name:'البكري الأندلسي',exact:true})).toBeVisible();
 await card.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
 await card.getByRole('button',{name:'معجم ما استعجم من أسماء البلدان',exact:true}).click();
 await expect(card.getByRole('heading',{name:'معجم ما استعجم من أسماء البلدان',exact:true})).toBeVisible();
 await card.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
 await card.getByRole('button',{name:'نسخة معجم ما استعجم — المحمودية (669هـ)',exact:true}).click();
 await expect(card.getByRole('heading',{name:'نسخة معجم ما استعجم — المحمودية (669هـ)',exact:true})).toBeVisible();
 await expect(card).toContainText('لم يُتحقق من رقم الحفظ');
 await card.getByText('مراجع الكيان',{exact:true}).click();
 await expect(card).toContainText('المكتبة المحمودية — سعوديبيديا');
 expect(page.url()).toBe(context);
 await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
 await expect(card).toHaveCount(0);
 await expect(origin).toBeFocused();
 await reader.getByRole('button',{name:'العودة إلى المجلة'}).click();
 await expect(page.getByRole('complementary',{name:'مجلة الاكتشاف'})).toBeVisible();
 await expect.poll(()=>new URL(page.url()).searchParams.get('release')).toBe(release);
 await page.goto('/?release='+base+'&article='+slug);
 await expect(reader.locator('.article-title')).toHaveText(data.article.title);
 await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
});

test('real scientific and institutional article links use existing entity cards',async({page,request})=>{
 for(const [slug,name,count] of [
  ['qasim_formation_ordinal','السحنة الأثرية سكوليثوس (Skolithos)',5],
  ['al_falah_schools','مدارس الفلاح',1],
  ['falconry_heritage','نادي الصقور السعودي',1]
 ] as const){
  const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  expect(data.knowledge_entities).toHaveLength(count);
  await page.goto('/?release='+release+'&article='+slug);
  const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  await expect(links.getByRole('button')).toHaveCount(count);
  await links.getByRole('button',{name}).click();
  const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
  await expect(card.getByRole('heading',{name,exact:true})).toBeVisible();
  await card.getByText('مراجع الكيان',{exact:true}).click();
  await expect(card).toContainText(data.knowledge_entities.find((e:{name:string})=>e.name===name).kind==='Concept'?'Qasim Formation':'Saudipedia');
  await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
  await expect(card).toHaveCount(0);
 }
});


// The existing journey player consumes real released EDITORIAL_JOURNEY rows.
// Exercise each new itinerary from the magazine, including the entity layer.
for(const spec of [
 {ordinal:8,title:'من الشاهد إلى النص',ids:['region_najran','early_arabic_writing','hajr_yamama','hejaz_waqf_libraries'],entity:'أبرهة'},
 {ordinal:9,title:'كيف تنتقل المعرفة بين الأجيال؟',ids:['hejaz_waqf_libraries','hejaz_manuscript_lending','al_falah_schools','falconry_heritage'],entity:'المكتبة المحمودية'},
 {ordinal:10,title:'قراءة البحار القديمة في الصخور',ids:['qasim_formation_ordinal','hanadir_microfossils','jurassic_tuwaiq_fossils'],entity:'السحنة الأثرية سكوليثوس (Skolithos)'},
 {ordinal:11,title:'محطات الحج: الماء والمؤن والعمران',ids:['zub','fayd_station','naqira_station','rabadhah_station'],entity:'درب زبيدة — الطريق التاريخي'}
]){
 test('real curated journey '+spec.ordinal+' preserves station, knowledge and magazine origin',async({page,request})=>{
  const response=await request.get('/api/v1/editorial-network',{params:{release}});
  expect(response.ok()).toBeTruthy();const data=await response.json();
  const record=data.journeys.find((j:{ordinal:number})=>j.ordinal===spec.ordinal).record;
  expect(record.ids).toEqual(spec.ids);
  expect(record.title).toBe(spec.title);
  await page.setViewportSize({width:390,height:844});
  await page.goto('/?view=discovery&release='+release+'&scene=all');
  const magazine=page.getByRole('complementary',{name:'مجلة الاكتشاف'});
  const network=page.getByRole('complementary',{name:'العلاقات والرحلات'});
  const reader=page.getByRole('complementary',{name:'الموسوعة'});
  await magazine.getByRole('button',{name:'استكشف الرحلات الموضوعية'}).click();
  await expect(network.getByLabel('اختيار الرحلة').locator('option[value="'+spec.ordinal+'"]')).toHaveCount(1);
  await network.getByLabel('اختيار الرحلة').selectOption(String(spec.ordinal));
  for(let step=0;step<spec.ids.length;step++){
   await expect(network.getByTestId('journey-progress')).toContainText('المحطة '+(step+1)+' من');
   await network.getByRole('button',{name:'قراءة مقال المحطة'}).click();
   await expect(reader.locator('.article-title')).toHaveText(data.articles.find((a:{id:string})=>a.id===spec.ids[step]).title);
   await expect(reader.getByTestId('journey-reader-context')).toContainText(spec.title);
   await expect(reader.getByTestId('journey-reader-context')).toContainText('المحطة '+(step+1)+' من');
   if(step===0){
    const links=reader.getByTestId('article-knowledge');
    // Match the entity name at the start, not the shared section label.
    const entityName=spec.entity.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    const entityButton=links.getByRole('button',{name:new RegExp('^'+entityName+'\\s')});
    await expect(entityButton).toHaveCount(1);
    await entityButton.click();
    const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
    await expect(card.getByRole('heading',{name:spec.entity,exact:true})).toBeVisible();
    await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
    await expect(card).toHaveCount(0);
   }
   if(step===spec.ids.length-1){
    await expect.poll(()=>new URL(page.url()).searchParams.get('story_step')).toBe(String(step));
    await page.reload();
    await expect(reader.getByTestId('journey-reader-context')).toContainText(spec.title);
    await expect(reader.getByTestId('journey-reader-context')).toContainText('المحطة '+(step+1)+' من');
   }
   await reader.getByRole('button',{name:'العودة إلى الرحلة والعلاقات'}).click();
   await expect(network.getByTestId('journey-progress')).toContainText('المحطة '+(step+1)+' من');
   if(step<spec.ids.length-1)await network.getByRole('button',{name:'المحطة التالية'}).click();
  }
  await network.getByRole('button',{name:'العودة إلى مشهد المجلة'}).click();
  await expect(magazine).toBeVisible();
  await expect.poll(()=>new URL(page.url()).searchParams.get('view')).toBe('discovery');
  expect(new URL(page.url()).searchParams.get('release')).toBe(release);
 });
}


test('real natural concepts keep the released source context and do not become map assertions',async({page,request})=>{
 for(const spec of [
  {slug:'farasan_biosphere',count:4,name:'مروج الأعشاب البحرية',note:'لا يحدد الوصف رقعة انتشار المروج أو مساحتها',source:'Juzur Farasan'},
  {slug:'arabian_wolf_genetics',count:4,name:'الواسمات الوراثية المتقدرية',note:'لا تحسم التداخل الوراثي',source:'Genetic variation and subspecific status'}
 ]){
  const response=await request.get('/api/v1/articles/'+spec.slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  expect(data.knowledge_entities).toHaveLength(spec.count);
  await page.setViewportSize({width:390,height:844});
  await page.goto('/?release='+release+'&article='+spec.slug);
  const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  const origin=links.getByRole('button',{name:new RegExp('^'+spec.name)});
  await expect(origin).toHaveCount(1);
  await origin.click();
  const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
  await expect(card.getByRole('heading',{name:spec.name,exact:true})).toBeVisible();
  await expect(card).toContainText(spec.note);
  await card.getByText('مراجع الكيان',{exact:true}).click();
  await expect(card).toContainText(spec.source);
  await expect(card.getByTestId('literary-relations')).toHaveCount(0);
  await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
  await expect(origin).toBeFocused();
  await page.goto('/?release='+base+'&article='+spec.slug);
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
 }
});


test('real biological classification remains a sourced relation, not a mapped occurrence',async({page,request})=>{
 const slug='arabian_wolf_genetics';
 const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
 expect(response.ok()).toBeTruthy();
 const data=await response.json();
 const taxa=data.knowledge_entities.filter((x:{kind:string})=>x.kind==='Taxon');
 expect(taxa).toHaveLength(2);
 const child='الذئب العربي (Canis lupus arabs)',parent='الذئب الرمادي (Canis lupus)';
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?release='+release+'&article='+slug);
 const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
 await expect(reader.locator('.article-title')).toHaveText(data.article.title);
 const origin=links.getByRole('button',{name:/^الذئب العربي /});
 await expect(origin).toHaveCount(1);
 await origin.click();
 const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
 await expect(card.getByRole('heading',{name:child,exact:true})).toBeVisible();
 await expect(card).toContainText('وحدة تصنيف حيوية');
 await card.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
 const relation=card.getByRole('region',{name:'علاقات التصنيف الحيوي'}).getByTestId('literary-relation');
 await expect(relation).toContainText('يندرج تصنيفيًا ضمن');
 await relation.getByText('السياق والمراجع',{exact:true}).click();
 await expect(relation).toContainText('Genetic variation and subspecific status');
 await relation.getByRole('button',{name:parent,exact:true}).click();
 await expect(card.getByRole('heading',{name:parent,exact:true})).toBeVisible();
 await card.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
 await expect(relation).toContainText('يضم تصنيفيًا');
 await relation.getByRole('button',{name:child,exact:true}).click();
 await expect(card.getByRole('heading',{name:child,exact:true})).toBeVisible();
 await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
 await expect(origin).toBeFocused();
 await page.goto('/?release='+base+'&article='+slug);
 await expect(reader.locator('.article-title')).toHaveText(data.article.title);
 await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
});


test('real reported occurrence is distinct from classification and retains observation year',async({page,request})=>{
 const data=await (await request.get('/api/v1/articles/arabian_wolf_genetics',{params:{release,include_knowledge_entities:'true'}})).json();
 const taxon=data.knowledge_entities.find((x:{kind:string;name:string})=>x.kind==='Taxon'&&x.name.includes('arabs'));
 expect(taxon).toBeTruthy();
 for(const [year,count] of [['2024',0],['2025',1],['2026',0]] as const){
  const response=await request.get('/api/v1/relations',{params:{release,entity_id:taxon.entity_id,predicate:'TAXON_RECORDED_IN',as_of:year}});
  expect(response.ok()).toBeTruthy();expect((await response.json()).claims).toHaveLength(count);
 }
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?release='+release+'&article=arabian_wolf_genetics');
 const links=page.getByRole('complementary',{name:'الموسوعة'}).getByTestId('article-knowledge');
 const origin=links.getByRole('button',{name:/^الذئب العربي /});
 await origin.click();
 const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
 await expect(card.getByRole('heading',{name:taxon.name,exact:true})).toBeVisible();
 await card.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
 const occurrence=card.getByRole('region',{name:'شواهد الوجود الحيوي'}).getByTestId('literary-relation');
 await expect(occurrence).toContainText('يناير–مايو 2025');
 await occurrence.getByText('السياق والمراجع',{exact:true}).click();
 await expect(occurrence).toContainText('لا بإشغال مستمر أو تعداد أو توزيع شامل');
 await expect(occurrence).toContainText('PMC12292966');
 const scope='نطاق دراسة الذئب — شمال غرب منطقة تبوك';
 await occurrence.getByRole('button',{name:scope,exact:true}).click();
 await expect(card.getByRole('heading',{name:scope,exact:true})).toBeVisible();
 await expect(card).toContainText('لا يمثل كامل منطقة تبوك');
 await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
 await expect(origin).toBeFocused();
});


test('real biodiversity taxa connect existing articles and habitat without asserting distribution',async({page,request})=>{
 await page.setViewportSize({width:390,height:844});
 for(const spec of [
  {slug:'arabian_oryx',name:'المها العربي (Oryx leucoryx)',prefix:'المها العربي',source:'UNESCO World Heritage Centre'},
  {slug:'juniper_dieback',name:'العرعر (Juniperus procera)',prefix:'العرعر',source:'Elevation, climate, and soil characteristics'},
  {slug:'marine_turtles',name:'السلحفاة الخضراء (Chelonia mydas)',prefix:'السلحفاة الخضراء',source:'Green turtle tracking'}
 ]){
  const response=await request.get('/api/v1/articles/'+spec.slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  expect(data.knowledge_entities).toHaveLength(1);
  expect(data.knowledge_entities[0].kind).toBe('Taxon');
  await page.goto('/?release='+release+'&article='+spec.slug);
  const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  const origin=links.getByRole('button',{name:new RegExp('^'+spec.prefix)});
  await origin.click();
  const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
  await expect(card.getByRole('heading',{name:spec.name,exact:true})).toBeVisible();
  await card.getByText('مراجع الكيان',{exact:true}).click();
  await expect(card).toContainText(spec.source);
  if(spec.slug==='marine_turtles'){
   await card.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
   const habitat=card.getByRole('region',{name:'علاقات الموائل'}).getByTestId('literary-relation');
   await expect(habitat).toContainText('يستخدم نوع الموئل');
   await habitat.getByText('السياق والمراجع',{exact:true}).click();
   await expect(habitat).toContainText('لا بمروج فرسان تحديدًا');
   await habitat.getByRole('button',{name:'مروج الأعشاب البحرية',exact:true}).click();
   await expect(card.getByRole('heading',{name:'مروج الأعشاب البحرية',exact:true})).toBeVisible();
  }
  await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
  await expect(origin).toBeFocused();
  await page.goto('/?release='+base+'&article='+spec.slug);
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
 }
});


test('real deep-history concepts enrich the existing ancient seas journey',async({page,request})=>{
 await page.setViewportSize({width:390,height:844});
 for(const spec of [
  {slug:'hanadir_microfossils',count:6,name:'الأكريتاركات (Acritarchs)',prefix:'الأكريتاركات',source:'Middle Ordovician acritarchs'},
  {slug:'jurassic_tuwaiq_fossils',count:4,name:'بيئة الرف البحري المفتوح القديمة',prefix:'بيئة الرف البحري المفتوح القديمة',source:'Sequence stratigraphy'}
 ]){
  const response=await request.get('/api/v1/articles/'+spec.slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  expect(data.knowledge_entities).toHaveLength(spec.count);
  expect(data.knowledge_entities.filter((x:{kind:string})=>x.kind==='Concept')).toHaveLength(spec.slug==='hanadir_microfossils'?4:3);
  await page.goto('/?release='+release+'&article='+spec.slug);
  const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  const origin=links.getByRole('button',{name:new RegExp('^'+spec.prefix)});
  await expect(origin).toHaveCount(1);
  await origin.click();
  const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
  await expect(card.getByRole('heading',{name:spec.name,exact:true})).toBeVisible();
  await card.getByText('مراجع الكيان',{exact:true}).click();
  await expect(card).toContainText(spec.source);
  await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
  await expect(origin).toBeFocused();
  await page.goto('/?release='+base+'&article='+spec.slug);
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
 }
});


test('real rock unit age keeps calibration uncertainty and modern landform separate',async({page,request})=>{
 const slug='jurassic_tuwaiq_fossils';
 const data=await (await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}})).json();
 const rock=data.knowledge_entities.find((x:{kind:string})=>x.kind==='RockUnit');
 expect(rock).toBeTruthy();
 for(const [year,certainty,count] of [['-163000000','possible',1],['-163000000','certain',0],['2026','any',0]] as const){
  const response=await request.get('/api/v1/entities/'+rock.entity_id+'/dated-profile',{params:{release,as_of:year,certainty}});
  expect(response.ok()).toBeTruthy();
  expect((await response.json()).records).toHaveLength(count);
 }
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?release='+release+'&article='+slug);
 const links=page.getByRole('complementary',{name:'الموسوعة'}).getByTestId('article-knowledge');
 const origin=links.getByRole('button',{name:/^تكوين حجر طويق الجيري /});
 await expect(origin).toHaveCount(1);
 await origin.click();
 const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
 await expect(card.getByRole('heading',{name:rock.name,exact:true})).toBeVisible();
 await expect(card).toContainText('وحدة صخرية طبقية');
 await card.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
 const age=card.getByRole('region',{name:'عمر الترسيب'}).getByTestId('literary-relation');
 await expect(age).toContainText('165.3');
 await age.getByText('السياق والمراجع',{exact:true}).click();
 await expect(age).toContainText('لا يحدد بدء أو نهاية ترسيب التكوين كله');
 await expect(age).toContainText('International Chronostratigraphic Chart');
 await expect(age).toContainText('Sequence stratigraphy');
 await age.getByRole('button',{name:'العمر الكالوفي (Callovian)',exact:true}).click();
 await expect(card.getByRole('heading',{name:'العمر الكالوفي (Callovian)',exact:true})).toBeVisible();
 await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
 await expect(origin).toBeFocused();
});


test('real Ordovician rock units preserve the narrower sampled age versus the broad assignment',async({page,request})=>{
 await page.setViewportSize({width:390,height:844});
 for(const spec of [
  {slug:'qasim_formation_ordinal',prefix:'تكوين القصيم',name:'تكوين القصيم',age:'الأردوفيسي الأوسط والمتأخر',count450:1,source:'Ichnofossil insights'},
  {slug:'hanadir_microfossils',prefix:'تكوين الساق',name:'تكوين الساق',age:'العمر الداريويلي (Darriwilian)',count450:0,source:'Middle Ordovician acritarchs'},
  {slug:'hanadir_microfossils',prefix:'عضو الحنادر',name:'عضو الحنادر من تكوين القصيم',age:'العمر الداريويلي (Darriwilian)',count450:0,source:'Middle Ordovician acritarchs'}
 ]){
  const response=await request.get('/api/v1/articles/'+spec.slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  const rock=data.knowledge_entities.find((x:{kind:string;name:string})=>x.kind==='RockUnit'&&x.name===spec.name);
  expect(rock).toBeTruthy();
  for(const [year,count] of [['-465000000',1],['-450000000',spec.count450],['-163000000',0]] as const){
   const q=await request.get('/api/v1/relations',{params:{release,entity_id:rock.entity_id,predicate:'DEPOSITION_AGE',as_of:year}});
   expect(q.ok()).toBeTruthy();
   expect((await q.json()).claims).toHaveLength(count);
  }
  await page.goto('/?release='+release+'&article='+spec.slug);
  const links=page.getByRole('complementary',{name:'الموسوعة'}).getByTestId('article-knowledge');
  const origin=links.getByRole('button',{name:new RegExp('^'+spec.prefix+' ')});
  await expect(origin).toHaveCount(1);
  await origin.click();
  const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
  await expect(card.getByRole('heading',{name:spec.name,exact:true})).toBeVisible();
  await card.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
  const age=card.getByRole('region',{name:'عمر الترسيب'}).getByTestId('literary-relation');
  await age.getByText('السياق والمراجع',{exact:true}).click();
  await expect(age).toContainText(spec.source);
  await expect(age).toContainText('International Chronostratigraphic Chart');
  await age.getByRole('button',{name:spec.age,exact:true}).click();
  await expect(card.getByRole('heading',{name:spec.age,exact:true})).toBeVisible();
  await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
  await expect(origin).toBeFocused();
 }
});


test('geological window selects the existing atlas time and restores it on reload',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?view=atlas&release='+release);
 const timeline=page.getByRole('region',{name:'الشريط الزمني'});
 await timeline.getByText('اختيار زمن جيولوجي',{exact:true}).click();
 await timeline.getByLabel('النافذة الجيولوجية',{exact:true}).selectOption('darriwilian');
 await timeline.getByLabel('التطابق',{exact:true}).selectOption('certain');
 await timeline.getByRole('button',{name:'تطبيق النافذة الجيولوجية'}).click();
 await expect.poll(()=>{const q=new URL(page.url()).searchParams;return [q.get('from'),q.get('to'),q.get('certainty'),q.get('release')]}).toEqual(['-471000000','-457000000','certain',release]);
 await expect(timeline.locator('.time-heading')).toContainText('الداريويلي');
 await page.reload();
 await expect(timeline.locator('.time-heading')).toContainText('الداريويلي');
 await expect(timeline.getByLabel('التطابق',{exact:true})).toHaveValue('certain');
 await timeline.getByRole('button',{name:'كل الأزمنة',exact:true}).click();
 await expect.poll(()=>new URL(page.url()).searchParams.has('from')).toBe(false);
});

test('rock unit geological comparison uses real dated profiles without leaving the reader',async({page,request})=>{
 const slug='hanadir_microfossils';
 const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
 expect(response.ok()).toBeTruthy();
 const data=await response.json();
 const rock=data.knowledge_entities.find((x:{kind:string;name:string})=>x.kind==='RockUnit'&&x.name==='تكوين الساق');
 expect(rock).toBeTruthy();
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?release='+release+'&article='+slug);
 const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
 const origin=links.getByRole('button',{name:/^تكوين الساق /});
 await origin.click();
 const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
 await expect(card.getByRole('heading',{name:rock.name,exact:true})).toBeVisible();
 const url=page.url(),explorer=card.getByTestId('rock-unit-time-explorer');
 await explorer.getByText('استكشف شواهد العمر الجيولوجي',{exact:true}).click();
 await explorer.getByLabel('النافذة الجيولوجية',{exact:true}).selectOption('darriwilian');
 const profileResponse=page.waitForResponse(r=>r.url().includes('/dated-profile?')&&r.url().includes(rock.entity_id)&&r.ok());
 await explorer.getByRole('button',{name:'تطبيق النافذة الجيولوجية'}).click();
 await explorer.getByRole('button',{name:'استكشف ملف الشواهد المؤرخة'}).click();
 const profileUrl=new URL((await profileResponse).url());
 expect(profileUrl.searchParams.get('from')).toBe('-471000000');
 expect(profileUrl.searchParams.get('to')).toBe('-457000000');
 expect(profileUrl.searchParams.get('release')).toBe(release);
 await expect(explorer.getByTestId('dated-profile-status')).toContainText('1 شاهدًا');
 await expect(explorer.getByTestId('dated-profile-record')).toContainText('الداريويلي');
 await explorer.getByRole('button',{name:'قارن ملف الكيان عبر الزمن'}).click();
 await explorer.getByLabel('نوع زمن ملف الكيان').selectOption('geological');
 await explorer.getByLabel('نافذة مقارنة ملف الكيان').selectOption('darriwilian');
 await explorer.getByRole('button',{name:'اعرض مقارنة ملف الكيان'}).click();
 await expect(explorer.getByRole('alert')).toContainText('اختر زمنًا مختلفًا');
 await explorer.getByLabel('نافذة مقارنة ملف الكيان').selectOption('callovian');
 await explorer.getByRole('button',{name:'اعرض مقارنة ملف الكيان'}).click();
 await expect(explorer.getByTestId('entity-comparison-left')).toContainText('1 شاهدًا معروضًا');
 await expect(explorer.getByTestId('entity-comparison-right')).toContainText('0 شاهدًا معروضًا');
 await expect(explorer.getByTestId('entity-comparison-right')).toContainText('الكالوفي');
 await expect(explorer.getByTestId('entity-comparison-right')).toContainText('لا يعني ذلك غياب الكيان');
 expect(page.url()).toBe(url);
 await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
 await expect(origin).toBeFocused();
 await origin.click();
 await expect(card.getByTestId('rock-unit-time-explorer')).not.toHaveAttribute('open','');
 await expect(card.getByTestId('dated-entity-profile')).toHaveCount(0);
 await page.goto('/?release='+base+'&article='+slug);
 await expect(reader.locator('.article-title')).toHaveText(data.article.title);
 await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
});


test('compare released rock units in ancient seas journey and return through a station',async({page,request})=>{
 const data=await (await request.get('/api/v1/articles/hanadir_microfossils',{params:{release,include_knowledge_entities:'true'}})).json();
 const saq=data.knowledge_entities.find((x:{kind:string;name:string})=>x.kind==='RockUnit'&&x.name==='تكوين الساق');
 const other=await (await request.get('/api/v1/articles/jurassic_tuwaiq_fossils',{params:{release,include_knowledge_entities:'true'}})).json();
 const tuwaiq=other.knowledge_entities.find((x:{kind:string})=>x.kind==='RockUnit');
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?view=discovery&release='+release+'&scene=all');
 const magazine=page.getByRole('complementary',{name:'مجلة الاكتشاف'}),network=page.getByRole('complementary',{name:'العلاقات والرحلات'});
 await magazine.getByRole('button',{name:'استكشف الرحلات الموضوعية'}).click();
 await network.getByLabel('اختيار الرحلة').selectOption('10');
 const comparison=network.getByTestId('rock-unit-comparison');
 await comparison.getByRole('button',{name:'قارن الوحدات الصخرية',exact:true}).click();
 await expect(comparison.getByRole('status')).toContainText('4 وحدة صخرية');
 const a='hanadir_microfossils:'+saq.entity_id,b='jurassic_tuwaiq_fossils:'+tuwaiq.entity_id;
 const first= comparison.getByLabel('الوحدة الصخرية الأولى'),second=comparison.getByLabel('الوحدة الصخرية الثانية');
 const apply=comparison.getByRole('button',{name:'اعرض مقارنة الوحدات'});
 await first.selectOption(a);
 // Playwright's disabled matcher did not recognize native OPTION in #627.
 // Assert the actual DOM property and the form's behavior independently.
 await expect(second.locator('option[value="'+a+'"]')).toHaveJSProperty('disabled',true);
 await second.selectOption(b);
 await comparison.getByLabel('نافذة مقارنة الوحدات').selectOption('darriwilian');
 await expect(apply).toBeEnabled();
 await first.selectOption(b);
 await expect(second).toHaveValue('');
 await expect(second.locator('option[value="'+b+'"]')).toHaveJSProperty('disabled',true);
 await expect(apply).toBeDisabled();
 await expect(comparison.getByTestId('rock-comparison-left')).toHaveCount(0);
 await first.selectOption(a);
 await second.selectOption(b);
 await apply.click();
 const left=comparison.getByTestId('rock-comparison-left'),right=comparison.getByTestId('rock-comparison-right');
 await expect(left.getByTestId('dated-profile-status')).toContainText('1 شاهدًا');
 await expect(right.getByTestId('dated-profile-status')).toContainText('0 شاهدًا');
 await expect(left.getByTestId('dated-profile-record')).toContainText('Middle Ordovician acritarchs');
 await expect(right).toContainText('لا يعني ذلك غياب الكيان');
 await expect(left).toContainText('الأكريتاركات');
 await expect(right).toContainText('بيئة الرف البحري المفتوح القديمة');
 await comparison.getByLabel('نافذة مقارنة الوحدات').selectOption('callovian');
 await expect(left).toHaveCount(0);
 await comparison.getByRole('button',{name:'اعرض مقارنة الوحدات'}).click();
 await expect(left.getByTestId('dated-profile-status')).toContainText('0 شاهدًا');
 await expect(right.getByTestId('dated-profile-status')).toContainText('1 شاهدًا');
 await expect(right.getByTestId('dated-profile-record')).toContainText('International Chronostratigraphic Chart');
 const url=new URL(page.url());expect(url.searchParams.get('from')).toBeNull();
 await right.getByRole('button',{name:'اقرأ مقال هذه الوحدة'}).click();
 const reader=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(reader.locator('.article-title')).toHaveText(other.article.title);
 await expect(reader.getByTestId('journey-reader-context')).toContainText('المحطة 3 من 3');
 await reader.getByRole('button',{name:'العودة إلى الرحلة والعلاقات'}).click();
 await expect(right.getByTestId('dated-profile-status')).toContainText('1 شاهدًا');
 await network.getByRole('button',{name:'العودة إلى مشهد المجلة'}).click();
 await expect(magazine).toBeVisible();
 await expect.poll(()=>new URL(page.url()).searchParams.get('release')).toBe(release);
 await page.goto('/?view=discovery&release='+base+'&scene=all');
 await magazine.getByRole('button',{name:'استكشف الرحلات الموضوعية'}).click();
 await expect(network.getByLabel('اختيار الرحلة').locator('option[value="10"]')).toHaveCount(0);
 await expect(network.getByTestId('rock-unit-comparison')).toHaveCount(0);
});


test('real Saudi diplomatic connection separates representation, charter and crossed-out draft',async({page,request})=>{
 const slug='un';
 const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
 expect(response.ok()).toBeTruthy();
 const data=await response.json();
 expect(data.knowledge_entities).toHaveLength(4);
 const delegation=data.knowledge_entities.find((x:{kind:string})=>x.kind==='Community');
 const event=data.knowledge_entities.find((x:{kind:string})=>x.kind==='Event');
 for(const [year,count] of [['1944',0],['1945',1],['1946',0]] as const){
  const q=await request.get('/api/v1/relations',{params:{release,entity_id:delegation.entity_id,predicate:'PARTICIPATED_IN',as_of:year}});
  expect(q.ok()).toBeTruthy();
  expect((await q.json()).claims).toHaveLength(count);
 }
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?release='+release+'&article='+slug);
 const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
 const origin=links.getByRole('button',{name:/^الوفد السعودي في مؤتمر سان فرانسيسكو/});
 await origin.click();
 const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
 await expect(card.getByRole('heading',{name:delegation.name,exact:true})).toBeVisible();
 await card.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
 const relation=card.getByRole('region',{name:'علاقات المشاركة'}).getByTestId('literary-relation');
 await expect(relation).toContainText('1945');
 await relation.getByText('السياق والمراجع',{exact:true}).click();
 await expect(relation).toContainText('editorial footnote 1');
 await relation.getByRole('button',{name:event.name,exact:true}).click();
 await expect(card.getByRole('heading',{name:event.name,exact:true})).toBeVisible();
 await card.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
 const witness=card.getByRole('region',{name:'علاقات الشواهد'}).getByTestId('literary-relation');
 await witness.getByRole('button',{name:'ميثاق الأمم المتحدة (1945)',exact:true}).click();
 await expect(card.getByRole('heading',{name:'ميثاق الأمم المتحدة (1945)',exact:true})).toBeVisible();
 await expect(card).toContainText('24 أكتوبر 1945');
 await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
 await expect(origin).toBeFocused();
 await links.getByRole('button',{name:/^مسودة مذكرة دعوة السعودية/}).click();
 await expect(card).toContainText('مشطوبة في الأصل');
 await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
 await page.goto('/?release='+base+'&article='+slug);
 await expect(reader.locator('.article-title')).toHaveText(data.article.title);
 await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
});


test('real pilgrimage route identity opens two distinct tentative files and preserves infrastructure context',async({page,request})=>{
 const data=await (await request.get('/api/v1/articles/zub',{params:{release,include_knowledge_entities:'true'}})).json();
 expect(data.knowledge_entities).toHaveLength(5);
 const route=data.knowledge_entities.find((x:{kind:string})=>x.kind==='Route');
 expect(route).toBeTruthy();
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?release='+release+'&article=zub');
 const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
 const origin=links.getByRole('button',{name:/^درب زبيدة — الطريق التاريخي/});
 await origin.click();
 const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
 await expect(card.getByRole('heading',{name:route.name,exact:true})).toBeVisible();
 await expect(card).toContainText('ليست مقطعًا');
 await card.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
 const witnesses=card.getByRole('region',{name:'علاقات الشواهد'}).getByTestId('literary-relation');
 await expect(witnesses).toHaveCount(2);
 await witnesses.filter({hasText:'القائمة التمهيدية (6577)'}).getByRole('button',{name:'ملف درب زبيدة السعودي — القائمة التمهيدية (6577)',exact:true}).click();
 await expect(card).toContainText('لا يعني إدراج الطريق');
 await card.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
 await card.getByRole('region',{name:'علاقات الشواهد'}).getByRole('button',{name:route.name,exact:true}).click();
 await card.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
 await card.getByRole('button',{name:'ملف درب زبيدة العراقي — القائمة التمهيدية (6576)',exact:true}).click();
 await expect(card).toContainText('لا يمثل قرار إدراج نهائيًا');
 await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
 await expect(origin).toBeFocused();
 await page.goto('/?release='+release+'&article=rabadhah_station');
 const water=reader.getByTestId('article-knowledge').getByRole('button',{name:/^تخزين المياه المنزلية في الربذة/});
 await water.click();
 await expect(card).toContainText('لا حصر عددي أو هندسي');
 await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
 await expect(water).toBeFocused();
 for(const slug of ['zub','rabadhah_station']){
  await page.goto('/?release='+base+'&article='+slug);
  await expect(reader.locator('.article-title')).toBeVisible();
  await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
 }
});


test('real station functions retain exact documentary context without duplicating places',async({page,request})=>{
 await page.setViewportSize({width:390,height:844});
 for(const spec of [
  {slug:'fayd_station',name:'حفظ مؤن رحلة العودة في فيد',count:1,locator:'storage of provisions for the return journey'},
  {slug:'naqira_station',name:'استغلال النحاس في معدن النقرة',count:1,locator:'ancient mines and copper extraction'},
  {slug:'rabadhah_station',name:'الأحياء السكنية المحصنة في الربذة',count:2,locator:'excavated residential quarters'}
 ]){
  const response=await request.get('/api/v1/articles/'+spec.slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  expect(data.knowledge_entities).toHaveLength(spec.count);
  expect(data.knowledge_entities.every((x:{kind:string})=>x.kind==='Concept')).toBeTruthy();
  await page.goto('/?release='+release+'&article='+spec.slug);
  const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  const origin=links.getByRole('button',{name:new RegExp('^'+spec.name)});
  await origin.click();
  const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
  await expect(card.getByRole('heading',{name:spec.name,exact:true})).toBeVisible();
  await card.getByText('مراجع الكيان',{exact:true}).click();
  await expect(card).toContainText(spec.locator);
  await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
  await expect(origin).toBeFocused();
  await page.goto('/?release='+base+'&article='+spec.slug);
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
 }
});


test('real maritime concepts enrich the existing sea journey with exact documentary context',async({page,request})=>{
 const networkResponse=await request.get('/api/v1/editorial-network',{params:{release}});
 expect(networkResponse.ok()).toBeTruthy();
 const data=await networkResponse.json();
 const journey=data.journeys.find((j:{ordinal:number})=>j.ordinal===2);
 expect(journey.record.ids).toEqual(['jeddah','africa','ocean','java']);
 expect(journey.record.title).toBe('البحر الذي وصل القارات');
 const specs=[
  {slug:'jeddah',name:'بيوت جدة البرجية ذات الرواشين',count:4,locator:'Criterion (iv)'},
  {slug:'africa',name:'تجارة الحجاج من أفريقيا وآسيا في جدة',count:1,locator:'Criterion (vi)'},
  {slug:'ocean',name:'الملاحة البخارية واتصالات جدة بعد افتتاح قناة السويس',count:6,locator:'Suez Canal opening in 1869'},
  {slug:'java',name:'اللقاءات العلمية الدينية مع علماء جاوة والهند في جدة',count:1,locator:'religious debates with scholars from Java and India'}
 ];
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?view=discovery&release='+release+'&scene=all');
 const magazine=page.getByRole('complementary',{name:'مجلة الاكتشاف'});
 const network=page.getByRole('complementary',{name:'العلاقات والرحلات'});
 const reader=page.getByRole('complementary',{name:'الموسوعة'});
 await magazine.getByRole('button',{name:'استكشف الرحلات الموضوعية'}).click();
 await network.getByLabel('اختيار الرحلة').selectOption('2');
 for(let i=0;i<specs.length;i++){
  const spec=specs[i];
  const response=await request.get('/api/v1/articles/'+spec.slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const article=await response.json();
  expect(article.knowledge_entities).toHaveLength(spec.count);
  expect(article.knowledge_entities.filter((x:{kind:string})=>x.kind==='Concept')).toHaveLength(spec.slug==='jeddah'?2:spec.slug==='ocean'?3:1);
  await expect(network.getByTestId('journey-progress')).toContainText('المحطة '+(i+1)+' من');
  await network.getByRole('button',{name:'قراءة مقال المحطة'}).click();
  await expect(reader.locator('.article-title')).toHaveText(article.article.title);
  await expect(reader.getByTestId('journey-reader-context')).toContainText(journey.record.title);
  const links=reader.getByTestId('article-knowledge');
  const origin=links.getByRole('button',{name:new RegExp('^'+spec.name)});
  await origin.click();
  const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
  await expect(card.getByRole('heading',{name:spec.name,exact:true})).toBeVisible();
  await card.getByText('مراجع الكيان',{exact:true}).click();
  await expect(card).toContainText(spec.locator);
  await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
  await expect(origin).toBeFocused();
  const witness=spec.slug==='jeddah'?{name:'السفينة البخارية زمزم (Zemzem)',locator:'fol. 121v'}:spec.slug==='ocean'?{name:'خريطة البحر الأحمر من السويس إلى جدة (1836)',locator:'IOR/X/3630/9/1-2'}:null;
  if(witness){
   const entry=links.getByRole('button',{name:new RegExp('^'+witness.name.split(' (')[0])});
   await entry.click();
   await expect(card.getByRole('heading',{name:witness.name,exact:true})).toBeVisible();
   await card.getByText('مراجع الكيان',{exact:true}).click();
   await expect(card).toContainText(witness.locator);
   await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
   await expect(entry).toBeFocused();
  }
  await reader.getByRole('button',{name:'العودة إلى الرحلة والعلاقات'}).click();
  if(i<specs.length-1)await network.getByRole('button',{name:'المحطة التالية',exact:true}).click();
 }
 await network.getByRole('button',{name:'العودة إلى مشهد المجلة'}).click();
 await expect(magazine).toBeVisible();
 await expect.poll(()=>new URL(page.url()).searchParams.get('release')).toBe(release);
 for(const spec of specs){
  const archived=await request.get('/api/v1/articles/'+spec.slug,{params:{release:base,include_knowledge_entities:'true'}});
  expect(archived.ok()).toBeTruthy();
  expect((await archived.json()).knowledge_entities??[]).toHaveLength(0);
 }
});


test('Red Sea archaeological witnesses retain source scope and archived reader context',async({page,request})=>{
 test.setTimeout(90000);
 const witnesses=[
  {
    "slug": "aynuna_leuke_kome",
    "name": "مجمع التخزين التجاري في عينونة السفلى",
    "kind": "Place",
    "locator": "dc.description.abstract; lower site; interpretation of warehouses"
  },
  {
    "slug": "aynuna_leuke_kome",
    "name": "المستوطنة المحصنة في عينونة العليا",
    "kind": "Place",
    "locator": "Abstract; fortified settlement distinguished from commercial complex"
  },
  {
    "slug": "ocean",
    "name": "حطام السفينة التجارية قبالة أملج",
    "kind": "Artifact",
    "locator": "Abstract; 2015 survey and preliminary cargo dating"
  },
  {
    "slug": "ocean",
    "name": "العناصر الإنشائية الخشبية لهيكل سفينة أملج",
    "kind": "Concept",
    "locator": "Abstract; frames and stringers"
  },
  {
    "slug": "ocean",
    "name": "الخزف الصيني ضمن حمولة سفينة أملج",
    "kind": "Concept",
    "locator": "Abstract; blue and white Chinese porcelain cups"
  },
  {
    "slug": "ocean",
    "name": "حطام السفينة ذي الأمفورات الرومانية على ساحل الحجاز",
    "kind": "Artifact",
    "locator": "Field report summary; late third or fourth century shipwreck and Roman amphoras"
  }
];
 await page.setViewportSize({width:390,height:844});
 for(const slug of ['aynuna_leuke_kome','ocean']){
  const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  expect(data.knowledge_entities).toHaveLength(slug==='ocean'?6:2);
  await page.goto('/?release='+release+'&article='+slug);
  const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  for(const spec of witnesses.filter(w=>w.slug===slug)){
   expect(data.knowledge_entities.some((x:{name:string,kind:string})=>x.name===spec.name&&x.kind===spec.kind)).toBeTruthy();
   const origin=links.getByRole('button',{name:new RegExp('^'+spec.name)});
   await origin.click();
   const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
   await expect(card.getByRole('heading',{name:spec.name,exact:true})).toBeVisible();
   await card.getByText('مراجع الكيان',{exact:true}).click();
   await expect(card).toContainText(spec.locator);
   await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
   await expect(origin).toBeFocused();
  }
  await expect.poll(()=>new URL(page.url()).searchParams.get('release')).toBe(release);
  await page.goto('/?release='+base+'&article='+slug);
  await expect(reader.locator('.article-title')).toBeVisible();
  await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
 }
});


test('commodity witnesses distinguish archaeological finds from trade contexts',async({page,request})=>{
 test.setTimeout(120000);
 const witnesses=[
  {
    "slug": "jeddah_market_streets",
    "name": "تجارة البن اليمني عبر جدة",
    "kind": "Concept",
    "locator": "Chapter 2; Summary; Yemeni ports linked to Jiddah and Cairo"
  },
  {
    "slug": "jeddah_market_streets",
    "name": "إعادة توزيع البضائع الهندية عبر المخا إلى جدة",
    "kind": "Concept",
    "locator": "Brokering Empire; paragraph on Surat imports and reexports; footnote 25"
  },
  {
    "slug": "gulf_pearling",
    "name": "اللؤلؤ ضمن صادرات القطيف في دليل 1917",
    "kind": "Concept",
    "locator": "p. 301; principal exports of Qatif; pearls"
  },
  {
    "slug": "faw_intercultural_landscape",
    "name": "مبخرة الفاو الحجرية (24 F 10)",
    "kind": "Artifact",
    "locator": "opening paragraph; Significance of the limestone censer; museum inventory 24 F 10"
  },
  {
    "slug": "sirrayn_harbour",
    "name": "جزء جرة صينية من عهد سونغ الشمالية في السرين",
    "kind": "Artifact",
    "locator": "2026-04-21 report; Northern Song ceramic jar fragment from the 2025 season"
  }
];
 await page.setViewportSize({width:390,height:844});
 for(const slug of ["jeddah_market_streets","gulf_pearling","faw_intercultural_landscape","sirrayn_harbour"]){
  const specs=witnesses.filter(w=>w.slug===slug);
  const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  expect(data.knowledge_entities).toHaveLength(specs.length);
  await page.goto('/?release='+release+'&article='+slug);
  const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  for(const spec of specs){
   expect(data.knowledge_entities.some((x:{name:string,kind:string})=>x.name===spec.name&&x.kind===spec.kind)).toBeTruthy();
   const origin=links.getByRole('button',{name:new RegExp('^'+spec.name.split(' (')[0])});
   await origin.click();
   const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
   await expect(card.getByRole('heading',{name:spec.name,exact:true})).toBeVisible();
   await card.getByText('مراجع الكيان',{exact:true}).click();
   await expect(card).toContainText(spec.locator);
   await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
   await expect(origin).toBeFocused();
  }
  await expect.poll(()=>new URL(page.url()).searchParams.get('release')).toBe(release);
  await page.goto('/?release='+base+'&article='+slug);
  await expect(reader.locator('.article-title')).toBeVisible();
  await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
 }
});


test('economic institutions retain fiscal and monetary source scope',async({page,request})=>{
 test.setTimeout(120000);
 const witnesses=[
  {
    "slug": "darin_port",
    "name": "رسوم المرفأ في دارين سنة 1882م",
    "kind": "Concept",
    "locator": "p. 982; fiscal administration of Hasa; paragraph dated 1882; harbour dues at Darin"
  },
  {
    "slug": "darin_port",
    "name": "الخلاف حول ضريبة التمور المصدرة من القطيف",
    "kind": "Concept",
    "locator": "p. 982; fiscal administration of Hasa; paragraph beginning Throughout a struggle; tax upon dates for export"
  },
  {
    "slug": "jeddah_chamber_history",
    "name": "غرفة جدة",
    "kind": "Institution",
    "locator": "About the Chamber; founding by Royal decree in 1365 H – 1946"
  },
  {
    "slug": "jeddah_chamber_history",
    "name": "مجلة التجارة الصادرة عن غرفة جدة",
    "kind": "Work",
    "locator": "History and pioneering of Jeddah Chamber; 1948 Commerce Magazine"
  },
  {
    "slug": "saudi_currency",
    "name": "إيصال الحجاج من فئة عشرة ريالات — إصدار 1372هـ",
    "kind": "Concept",
    "locator": "Pilgrims' Receipt – Ten Riyals Denomination; 1372 AH (1953 CE); Front and Reverse"
  }
];
 await page.setViewportSize({width:390,height:844});
 for(const slug of ["darin_port","jeddah_chamber_history","saudi_currency"]){
  const specs=witnesses.filter(w=>w.slug===slug);
  const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  expect(data.knowledge_entities).toHaveLength(specs.length);
  await page.goto('/?release='+release+'&article='+slug);
  const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  for(const spec of specs){
   expect(data.knowledge_entities.some((x:{name:string,kind:string})=>x.name===spec.name&&x.kind===spec.kind)).toBeTruthy();
   const origin=links.getByRole('button',{name:new RegExp('^'+spec.name)});
   await origin.click();
   const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
   await expect(card.getByRole('heading',{name:spec.name,exact:true})).toBeVisible();
   await card.getByText('مراجع الكيان',{exact:true}).click();
   await expect(card).toContainText(spec.locator);
   await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
   await expect(origin).toBeFocused();
  }
  await expect.poll(()=>new URL(page.url()).searchParams.get('release')).toBe(release);
  await page.goto('/?release='+base+'&article='+slug);
  await expect(reader.locator('.article-title')).toBeVisible();
  await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
 }
});


test('urban oasis concepts connect markets and water management without new places',async({page,request})=>{
 test.setTimeout(120000);
 const witnesses=[
  {
    "slug": "ahsa",
    "name": "تصميم دكاكين الكبنك في سوق القيصرية",
    "kind": "Concept",
    "locator": "تصميم سوق القيصرية التاريخي؛ الكبنك والقفة"
  },
  {
    "slug": "ahsa",
    "name": "التوزيع الأسبوعي للأسواق الشعبية في الأحساء",
    "kind": "Concept",
    "locator": "أنواع الأسواق الشعبية في الأحساء؛ توزيع الأيام بين القرى والمدن"
  },
  {
    "slug": "alula_old_town",
    "name": "قنوات الري الجوفية في واحة العلا",
    "kind": "Concept",
    "locator": "Old Town and the Oasis; paragraph on qanats — irrigation tunnels transporting water to crops"
  },
  {
    "slug": "alula_old_town",
    "name": "استخدام ساعة طنطورة في تنظيم حصص المياه",
    "kind": "Concept",
    "locator": "Old Town and the Oasis; paragraph on tantora — seasons and water distribution"
  },
  {
    "slug": "baljurashi_local",
    "name": "التبادل الإقليمي في سوق السبت ببلجرشي",
    "kind": "Concept",
    "locator": "الفقرتان الثانية والثالثة؛ الباعة من محافظات المنطقة وخارجها والبسطات النسائية"
  }
];
 await page.setViewportSize({width:390,height:844});
 for(const slug of ["ahsa","alula_old_town","baljurashi_local"]){
  const specs=witnesses.filter(w=>w.slug===slug);
  const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  expect(data.knowledge_entities).toHaveLength(specs.length);
  await page.goto('/?release='+release+'&article='+slug);
  const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  for(const spec of specs){
   expect(data.knowledge_entities.some((x:{name:string,kind:string})=>x.name===spec.name&&x.kind===spec.kind)).toBeTruthy();
   const origin=links.getByRole('button',{name:new RegExp('^'+spec.name)});
   await origin.click();
   const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
   await expect(card.getByRole('heading',{name:spec.name,exact:true})).toBeVisible();
   await card.getByText('مراجع الكيان',{exact:true}).click();
   await expect(card).toContainText(spec.locator);
   await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
   await expect(origin).toBeFocused();
  }
  await expect.poll(()=>new URL(page.url()).searchParams.get('release')).toBe(release);
  await page.goto('/?release='+base+'&article='+slug);
  await expect(reader.locator('.article-title')).toBeVisible();
  await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
 }
});


test('traditional resource concepts preserve historical and environmental evidence scope',async({page,request})=>{
 test.setTimeout(180000);
 const witnesses=[
  {
    "slug": "dam_bint",
    "name": "قنوات نقل مياه سد البنت إلى الحقول",
    "kind": "Concept",
    "locator": "Sadd Al-Bint; water channels to fields; partially unstudied hydraulic system"
  },
  {
    "slug": "dam_hasid",
    "name": "منظومة السدين في الحصيد",
    "kind": "Concept",
    "locator": "Sadd Al-Hasid; twin system of water retention"
  },
  {
    "slug": "dam_aqrab",
    "name": "القناة المركزية الحجرية في سد العقرب",
    "kind": "Concept",
    "locator": "Sadd Al-‘Aqrab; central water channel; dry-laid slabs"
  },
  {
    "slug": "hegra_wells",
    "name": "حفر آبار الحجر في الصخور",
    "kind": "Concept",
    "locator": "Outstanding Universal Value; Criterion (iii); wells sunk into rock"
  },
  {
    "slug": "sarawat_terrace_hydrology",
    "name": "صيانة مدرجات السروات وحصاد الأمطار",
    "kind": "Concept",
    "locator": "Abstract; study plots in four forests; maintained versus abandoned terraces"
  },
  {
    "slug": "rijal_almaa_local",
    "name": "البناء متعدد الطوابق بالحجر والطين والخشب في رجال ألمع",
    "kind": "Concept",
    "locator": "Description; Architecture of Rijal Almaa; local use of materials"
  }
];
 await page.setViewportSize({width:390,height:844});
 for(const spec of witnesses){
  const slug=spec.slug;
  const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  expect(data.knowledge_entities).toHaveLength(1);
  expect(data.knowledge_entities.some((x:{name:string,kind:string})=>x.name===spec.name&&x.kind===spec.kind)).toBeTruthy();
  await page.goto('/?release='+release+'&article='+slug);
  const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  const origin=links.getByRole('button',{name:new RegExp('^'+spec.name)});
  await origin.click();
  const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
  await expect(card.getByRole('heading',{name:spec.name,exact:true})).toBeVisible();
  await card.getByText('مراجع الكيان',{exact:true}).click();
  await expect(card).toContainText(spec.locator);
  await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
  await expect(origin).toBeFocused();
  await expect.poll(()=>new URL(page.url()).searchParams.get('release')).toBe(release);
  await page.goto('/?release='+base+'&article='+slug);
  await expect(reader.locator('.article-title')).toBeVisible();
  await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
 }
});


test('traditional craft witnesses distinguish techniques from catalogued artifacts',async({page,request})=>{
 test.setTimeout(180000);
 const witnesses=[
  {
    "slug": "sadu_weaving",
    "name": "النسيج السدوي ذو السدى الظاهر",
    "kind": "Concept",
    "locator": "Decision 15.COM 8.B.4; warp-faced plain weave on a ground loom"
  },
  {
    "slug": "bisht_craft",
    "name": "التطريز بالزري في البشت الحساوي",
    "kind": "Concept",
    "locator": "Types of Hasawi Bisht; metallic Zari threads on edges"
  },
  {
    "slug": "palm_weaving",
    "name": "استعمال المسلة في صناعة الخوص",
    "kind": "Concept",
    "locator": "أدوات صناعة الخوص؛ المسلة لخياطة السفيف والخصف"
  },
  {
    "slug": "traditional_pottery",
    "name": "الجرة الفخارية البيضاء من تاروت (1144)",
    "kind": "Artifact",
    "locator": "opening paragraphs; inventory 1144; wheel-throwing and oxidizing atmosphere"
  },
  {
    "slug": "metal_engraving",
    "name": "الزخرفة النجمية في النقش على النحاس",
    "kind": "Concept",
    "locator": "حرفة النقش على النحاس في منطقة مكة المكرمة؛ الترس واللوزات والكندات"
  },
  {
    "slug": "qallafa_shipbuilding",
    "name": "استعمال الساج والسدر في القلافة",
    "kind": "Concept",
    "locator": "Types of traditional ships; Indian teak and Ziziphus spina-christi wood"
  }
];
 await page.setViewportSize({width:390,height:844});
 for(const spec of witnesses){
  const slug=spec.slug;
  const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  expect(data.knowledge_entities).toHaveLength(1);
  expect(data.knowledge_entities.some((x:{name:string,kind:string})=>x.name===spec.name&&x.kind===spec.kind)).toBeTruthy();
  await page.goto('/?release='+release+'&article='+slug);
  const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  const origin=links.getByRole('button',{name:new RegExp('^'+spec.name.split(' (')[0])});
  await origin.click();
  const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
  await expect(card.getByRole('heading',{name:spec.name,exact:true})).toBeVisible();
  await card.getByText('مراجع الكيان',{exact:true}).click();
  await expect(card).toContainText(spec.locator);
  await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
  await expect(origin).toBeFocused();
  await expect.poll(()=>new URL(page.url()).searchParams.get('release')).toBe(release);
  await page.goto('/?release='+base+'&article='+slug);
  await expect(reader.locator('.article-title')).toBeVisible();
  await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
 }
});


test('mining concepts preserve geological and archaeological evidence boundaries',async({page,request})=>{
 test.setTimeout(180000);
 const witnesses=[
  {
    "slug": "mahd_gold_geology",
    "name": "اقتران الذهب والفضة والكبريتيدات بعروق الكوارتز في مهد الذهب",
    "kind": "Concept",
    "locator": "Publication abstract; first paragraph; ore minerals and quartz veinlet stockworks"
  },
  {
    "slug": "asham_mining",
    "name": "المقاعد ذات الوظيفة التجارية المحتملة في سوق عشم",
    "kind": "Concept",
    "locator": "Excavation work in Asham Village; architectural features and benches"
  },
  {
    "slug": "jabal_sayid_sulfides",
    "name": "التحول الحراري المائي في الصخور البركانية بجبل صايد",
    "kind": "Concept",
    "locator": "Abstract; sections 5–6; hydrothermal alteration and VMS mineralization"
  },
  {
    "slug": "magan_copper",
    "name": "صهر خامات النحاس المؤكسدة في وادي الصلح بعُمان",
    "kind": "Concept",
    "locator": "Abstract; slag analysis; oxidized ores from weathering zones"
  },
  {
    "slug": "magan_copper",
    "name": "التنظيم الموسمي المحتمل للإنتاج المعدني في موقع الصلح 1",
    "kind": "Concept",
    "locator": "Abstract; stone structures, processing tools, furnace fragments and absence of domestic architecture nearby"
  }
];
 await page.setViewportSize({width:390,height:844});
 for(const slug of ["mahd_gold_geology","asham_mining","jabal_sayid_sulfides","magan_copper"]){
  const specs=witnesses.filter(w=>w.slug===slug);
  const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  expect(data.knowledge_entities).toHaveLength(specs.length);
  await page.goto('/?release='+release+'&article='+slug);
  const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  for(const spec of specs){
   expect(data.knowledge_entities.some((x:{name:string,kind:string})=>x.name===spec.name&&x.kind===spec.kind)).toBeTruthy();
   const origin=links.getByRole('button',{name:new RegExp('^'+spec.name)});
   await origin.click();
   const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
   await expect(card.getByRole('heading',{name:spec.name,exact:true})).toBeVisible();
   await card.getByText('مراجع الكيان',{exact:true}).click();
   await expect(card).toContainText(spec.locator);
   await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
   await expect(origin).toBeFocused();
  }
  await expect.poll(()=>new URL(page.url()).searchParams.get('release')).toBe(release);
  await page.goto('/?release='+base+'&article='+slug);
  await expect(reader.locator('.article-title')).toBeVisible();
  await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
 }
});


test('land transport concepts retain engineering and historical service context',async({page,request})=>{
 test.setTimeout(180000);
 const witnesses=[
  {
    "slug": "egyptian_hajj",
    "name": "آبار قلعة المويلح وخدمة القوافل",
    "kind": "Concept",
    "locator": "الفقرتان الافتتاحيتان؛ الآبار الأربع والحجر التأسيسي"
  },
  {
    "slug": "hejaz_railway",
    "name": "استعمال الحجر المحلي في جسور سكة الحجاز",
    "kind": "Concept",
    "locator": "A Brief about the Railway; bridges and overpasses built from local carved stone"
  },
  {
    "slug": "tabuk_railway_station",
    "name": "مرافق الإقامة والحجر الصحي بمحطة تبوك",
    "kind": "Concept",
    "locator": "Important Dates for the Project; September 1906; accommodations and a medical quarantine"
  },
  {
    "slug": "madinah_railway_museum",
    "name": "إعادة توظيف ورشة إصلاح القاطرات في المدينة",
    "kind": "Concept",
    "locator": "Stages of the opening of the Hejaz Railway Museum; locomotive repair workshop; first phase 2013"
  },
  {
    "slug": "damman_riyadh_rail",
    "name": "التكامل بين الشحن الحديدي والميناء الجاف بالرياض",
    "kind": "Concept",
    "locator": "Airport and dry port in Riyadh City; 1981 opening and customs clearance"
  }
];
 await page.setViewportSize({width:390,height:844});
 for(const spec of witnesses){
  const slug=spec.slug;
  const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  expect(data.knowledge_entities).toHaveLength(1);
  expect(data.knowledge_entities.some((x:{name:string,kind:string})=>x.name===spec.name&&x.kind===spec.kind)).toBeTruthy();
  await page.goto('/?release='+release+'&article='+slug);
  const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  const origin=links.getByRole('button',{name:new RegExp('^'+spec.name)});
  await origin.click();
  const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
  await expect(card.getByRole('heading',{name:spec.name,exact:true})).toBeVisible();
  await card.getByText('مراجع الكيان',{exact:true}).click();
  await expect(card).toContainText(spec.locator);
  await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
  await expect(origin).toBeFocused();
  await expect.poll(()=>new URL(page.url()).searchParams.get('release')).toBe(release);
  await page.goto('/?release='+base+'&article='+slug);
  await expect(reader.locator('.article-title')).toBeVisible();
  await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
 }
});


test('communication witnesses distinguish institutional practices and documentary texts',async({page,request})=>{
 test.setTimeout(180000);
 const witnesses=[
  {
    "slug": "saudi_telegraph_network",
    "name": "قرار إنشاء محطة لاسلكية دولية في جدة سنة 1948م",
    "kind": "Concept",
    "locator": "Communications sector development in Saudi Arabia; 1948 decision"
  },
  {
    "slug": "hejaz_printing_press",
    "name": "تدريب بعض موظفي مطبعة أم القرى على الطباعة في مصر",
    "kind": "Concept",
    "locator": "Printing and publishing during the reign of King Abdulaziz; government press and staff training in Egypt"
  },
  {
    "slug": "saudi_postage_stamps",
    "name": "إصدار طابع الحجاز ونجد التذكاري سنة 1930م",
    "kind": "Concept",
    "locator": "Notable Saudi stamps; Hejaz and Najd stamp 1930"
  },
  {
    "slug": "cairo_geniza_indian_ocean",
    "name": "رسالة الجنيزة عن فقد المراسلات في البحر (T-S Misc.25.103)",
    "kind": "Work",
    "locator": "PGP 4738; English translation recto lines 16–26"
  },
  {
    "slug": "ben_yiju_letters",
    "name": "رسالة الجنيزة عن تسلم البضائع والرسوم الجمركية (T-S 24.64)",
    "kind": "Work",
    "locator": "PGP 5538; English translation recto lines 14–20"
  }
];
 await page.setViewportSize({width:390,height:844});
 for(const spec of witnesses){
  const slug=spec.slug;
  const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  expect(data.knowledge_entities).toHaveLength(1);
  expect(data.knowledge_entities.some((x:{name:string,kind:string})=>x.name===spec.name&&x.kind===spec.kind)).toBeTruthy();
  await page.goto('/?release='+release+'&article='+slug);
  const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  const origin=links.getByRole('button',{name:new RegExp('^'+spec.name.split(' (')[0])});
  await origin.click();
  const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
  await expect(card.getByRole('heading',{name:spec.name,exact:true})).toBeVisible();
  await card.getByText('مراجع الكيان',{exact:true}).click();
  await expect(card).toContainText(spec.locator);
  await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
  await expect(origin).toBeFocused();
  await expect.poll(()=>new URL(page.url()).searchParams.get('release')).toBe(release);
  await page.goto('/?release='+base+'&article='+slug);
  await expect(reader.locator('.article-title')).toBeVisible();
  await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
 }
});


test('education witnesses retain institutional and textual transmission context',async({page,request})=>{
 test.setTimeout(180000);
 const witnesses=[
  {
    "slug": "dar_al_tawhid_school",
    "name": "مدرسة دار التوحيد في ميزان التاريخ",
    "kind": "Work",
    "locator": "كتاب عن مدرسة دار التوحيد؛ وصف الطبعتين والملاحق"
  },
  {
    "slug": "makkah_sharia_college",
    "name": "الموافقة على افتتاح قسم الدراسات العليا الشرعية سنة 1388هـ",
    "kind": "Concept",
    "locator": "النبذة؛ البند 7، الأمر الملكي م/11 بتاريخ 1388/5/4هـ"
  },
  {
    "slug": "king_saud_university",
    "name": "نشأة قسم التاريخ مع افتتاح كلية الآداب سنة 1957–1958م",
    "kind": "Concept",
    "locator": "حول القسم؛ الفقرة الأولى، العام الدراسي 1377/1378هـ"
  },
  {
    "slug": "kaust_research",
    "name": "تقنيات التوصيف الفيزيائي في المختبرات المركزية بكاوست",
    "kind": "Concept",
    "locator": "Physical Characterization; X-ray diffraction and Raman spectroscopy"
  },
  {
    "slug": "kairouan_city",
    "name": "شاهد دراسة المدونة في القيروان سنة 235هـ",
    "kind": "Concept",
    "locator": "The Manuscripts; fragment of the Mudawwana studied with Sahnun in AH 235 (849–850 CE)"
  }
];
 await page.setViewportSize({width:390,height:844});
 for(const spec of witnesses){
  const slug=spec.slug;
  const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  expect(data.knowledge_entities).toHaveLength(1);
  expect(data.knowledge_entities.some((x:{name:string,kind:string})=>x.name===spec.name&&x.kind===spec.kind)).toBeTruthy();
  await page.goto('/?release='+release+'&article='+slug);
  const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  const origin=links.getByRole('button',{name:new RegExp('^'+spec.name)});
  await origin.click();
  const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
  await expect(card.getByRole('heading',{name:spec.name,exact:true})).toBeVisible();
  await card.getByText('مراجع الكيان',{exact:true}).click();
  await expect(card).toContainText(spec.locator);
  await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
  await expect(origin).toBeFocused();
  await expect.poll(()=>new URL(page.url()).searchParams.get('release')).toBe(release);
  await page.goto('/?release='+base+'&article='+slug);
  await expect(reader.locator('.article-title')).toBeVisible();
  await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
 }
});


test('health history concepts retain institutional and historical quarantine evidence',async({page,request})=>{
 test.setTimeout(180000);
 const witnesses=[
  {
    "slug": "saudi_health",
    "name": "إنشاء مصلحة الصحة العامة في مكة سنة 1925م",
    "kind": "Concept",
    "locator": "Page Content; 1343H/1925 Public Health Department in Makkah"
  },
  {
    "slug": "saudi_health",
    "name": "الإشراف المؤسسي المبكر لمجلس الصحة العامة",
    "kind": "Concept",
    "locator": "Page Content; Public Health Council oversight and workforce development"
  },
  {
    "slug": "saudi_health",
    "name": "تأسيس كلية الطب بجامعة الملك سعود سنة 1967م",
    "kind": "Concept",
    "locator": "College of Medicine; opening paragraph; establishment in 1967"
  },
  {
    "slug": "saudi_education",
    "name": "بداية التعليم الصيدلي بأربعة أقسام سنة 1959م",
    "kind": "Concept",
    "locator": "Graduate Programs; 1379 AH (1959 AD); initial four-year curriculum"
  },
  {
    "slug": "hajj_maritime_quarantine",
    "name": "دور محطة كمران في تنظيم الرحلات البحرية للحجاج بين الهند والحجاز",
    "kind": "Concept",
    "locator": "English abstract; first and second paragraphs; principal quarantine station and maritime health governance"
  }
];
 await page.setViewportSize({width:390,height:844});
 for(const slug of ["saudi_health","saudi_education","hajj_maritime_quarantine"]){
  const specs=witnesses.filter(w=>w.slug===slug);
  const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  expect(data.knowledge_entities).toHaveLength(specs.length);
  await page.goto('/?release='+release+'&article='+slug);
  const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  for(const spec of specs){
   expect(data.knowledge_entities.some((x:{name:string,kind:string})=>x.name===spec.name&&x.kind===spec.kind)).toBeTruthy();
   const origin=links.getByRole('button',{name:new RegExp('^'+spec.name)});
   await origin.click();
   const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
   await expect(card.getByRole('heading',{name:spec.name,exact:true})).toBeVisible();
   await card.getByText('مراجع الكيان',{exact:true}).click();
   await expect(card).toContainText(spec.locator);
   await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
   await expect(origin).toBeFocused();
  }
  await expect.poll(()=>new URL(page.url()).searchParams.get('release')).toBe(release);
  await page.goto('/?release='+base+'&article='+slug);
  await expect(reader.locator('.article-title')).toBeVisible();
  await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
 }
});


test('astronomy and timekeeping witnesses preserve object and seasonal knowledge context',async({page,request})=>{
 test.setTimeout(180000);
 const witnesses=[
  {
    "slug": "islamic_astrolabe_history",
    "name": "الأسطرلاب الرسولي المؤرخ إلى 690هـ",
    "kind": "Artifact",
    "locator": "Artwork Details; Object Number 91.1.535a–h; audio transcript 6694"
  },
  {
    "slug": "islamic_sundials",
    "name": "مزولة زمزم وتحديد مواقيت الصلاة",
    "kind": "Concept",
    "locator": "Zamzam Hall; sundial dated 1614 and prayer timekeeping"
  },
  {
    "slug": "islamic_sundials",
    "name": "أول إصدار مطبوع لتقويم أم القرى سنة 1927م",
    "kind": "Concept",
    "locator": "تأريخ تقويم أم القرى؛ إصدار 1346هـ/1927م"
  },
  {
    "slug": "date_palm_culture",
    "name": "طالع سعد السعود وغرس فسائل النخيل",
    "kind": "Concept",
    "locator": "طوالع الربيع؛ سعد السعود، غرس فسائل النخيل"
  }
];
 await page.setViewportSize({width:390,height:844});
 for(const slug of ["islamic_astrolabe_history","islamic_sundials","date_palm_culture"]){
  const specs=witnesses.filter(w=>w.slug===slug);
  const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  expect(data.knowledge_entities).toHaveLength(specs.length);
  await page.goto('/?release='+release+'&article='+slug);
  const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  for(const spec of specs){
   expect(data.knowledge_entities.some((x:{name:string,kind:string})=>x.name===spec.name&&x.kind===spec.kind)).toBeTruthy();
   const origin=links.getByRole('button',{name:new RegExp('^'+spec.name)});
   await origin.click();
   const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
   await expect(card.getByRole('heading',{name:spec.name,exact:true})).toBeVisible();
   await card.getByText('مراجع الكيان',{exact:true}).click();
   await expect(card).toContainText(spec.locator);
   await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
   await expect(origin).toBeFocused();
  }
  await expect.poll(()=>new URL(page.url()).searchParams.get('release')).toBe(release);
  await page.goto('/?release='+base+'&article='+slug);
  await expect(reader.locator('.article-title')).toBeVisible();
  await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
 }
});


test('historical cartography witnesses distinguish documentary maps and mathematical geography',async({page,request})=>{
 test.setTimeout(180000);
 const witnesses=[
  {
    "slug": "al_biruni",
    "name": "تحديد نهايات الأماكن لتصحيح مسافات المساكن",
    "kind": "Work",
    "locator": "Page Content; Tahdīd, latitude, longitude differences and Qibla"
  },
  {
    "slug": "arabia_pilgrimage_map_19c",
    "name": "خريطة الجزيرة العربية، رقم الحفظ 12884",
    "kind": "Artifact",
    "locator": "Content; four pilgrimage routes and wells; QNL 12884"
  },
  {
    "slug": "arabia_pilgrimage_map_19c",
    "name": "خريطة الجزيرة العربية، طبعة 1856، رقم الحفظ 12895",
    "kind": "Artifact",
    "locator": "Content; 1856 atlas edition; English-mile scale and interior annotation; QNL 12895"
  }
];
 await page.setViewportSize({width:390,height:844});
 for(const slug of ["al_biruni","arabia_pilgrimage_map_19c"]){
  const specs=witnesses.filter(w=>w.slug===slug);
  const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  expect(data.knowledge_entities).toHaveLength(specs.length);
  await page.goto('/?release='+release+'&article='+slug);
  const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  for(const spec of specs){
   expect(data.knowledge_entities.some((x:{name:string,kind:string})=>x.name===spec.name&&x.kind===spec.kind)).toBeTruthy();
   const origin=links.getByRole('button',{name:new RegExp('^'+spec.name)});
   await origin.click();
   const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
   await expect(card.getByRole('heading',{name:spec.name,exact:true})).toBeVisible();
   await card.getByText('مراجع الكيان',{exact:true}).click();
   await expect(card).toContainText(spec.locator);
   await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
   await expect(origin).toBeFocused();
  }
  await expect.poll(()=>new URL(page.url()).searchParams.get('release')).toBe(release);
  await page.goto('/?release='+base+'&article='+slug);
  await expect(reader.locator('.article-title')).toBeVisible();
  await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
 }
});


test('physical environment witnesses preserve study scope and release isolation',async({page,request})=>{
 test.setTimeout(180000);
 const witnesses=[
  {
    "slug": "wadi_recharge_process",
    "name": "تغير آلية التغذية الجوفية في وادي قديد مع انخفاض المنسوب",
    "kind": "Concept",
    "locator": "Abstract; Wadi Qidayd; clay layers and fractured-rock recharge"
  },
  {
    "slug": "khulais_groundwater_quality",
    "name": "المقارنة الموسمية لعينات المياه الجوفية في خليص سنة 2021م",
    "kind": "Concept",
    "locator": "Abstract; nineteen sampling locations, winter and summer 2021"
  },
  {
    "slug": "asir_fog_harvest",
    "name": "تجربة مجمعات مياه الضباب في السودة بين 2009 و2010م",
    "kind": "Concept",
    "locator": "Indexed abstract; 27 December 2009–9 March 2010; two 40 m² collectors"
  },
  {
    "slug": "jeddah_flash_flood_hydrology",
    "name": "إعادة بناء منحنى التصريف لسيول جدة في نوفمبر 2009م",
    "kind": "Concept",
    "locator": "Indexed abstract; SCS curve number, unit hydrograph, GIS and HEC RAS scenarios"
  }
];
 await page.setViewportSize({width:390,height:844});
 for(const spec of witnesses){
  const slug=spec.slug;
  const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  expect(data.knowledge_entities).toHaveLength(1);
  expect(data.knowledge_entities.some((x:{name:string,kind:string})=>x.name===spec.name&&x.kind===spec.kind)).toBeTruthy();
  await page.goto('/?release='+release+'&article='+slug);
  const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  const origin=links.getByRole('button',{name:new RegExp('^'+spec.name)});
  await origin.click();
  const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
  await expect(card.getByRole('heading',{name:spec.name,exact:true})).toBeVisible();
  await card.getByText('مراجع الكيان',{exact:true}).click();
  await expect(card).toContainText(spec.locator);
  await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
  await expect(origin).toBeFocused();
  await expect.poll(()=>new URL(page.url()).searchParams.get('release')).toBe(release);
  await page.goto('/?release='+base+'&article='+slug);
  await expect(reader.locator('.article-title')).toBeVisible();
  await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
 }
});


test('watershed and coastal ecology witnesses retain study context and release isolation',async({page,request})=>{
 test.setTimeout(180000);
 const witnesses=[
  {
    "slug": "wadi_baysh_sediments",
    "name": "نمذجة تعرية التربة واحتجاز الرواسب في حوض وادي بيش",
    "kind": "Concept",
    "locator": "Abstract; RUSLE and TerrSet; CHIRPS rainfall erosivity 2015–2020"
  },
  {
    "slug": "tarut_coastal_sediment",
    "name": "تحليل العناصر في الرواسب الساحلية حول تاروت في دراسة 2015م",
    "kind": "Concept",
    "locator": "University publication abstract; 38 samples; ICP-MS"
  },
  {
    "slug": "baha_vegetation_gradient",
    "name": "تصنيف الغطاء النباتي في الباحة باستخدام قطع المعاينة وتدرج الارتفاع",
    "kind": "Concept",
    "locator": "Abstract; 59 stratified randomly placed plots; 15 vegetation types"
  }
];
 await page.setViewportSize({width:390,height:844});
 for(const spec of witnesses){
  const slug=spec.slug;
  const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  expect(data.knowledge_entities).toHaveLength(1);
  expect(data.knowledge_entities.some((x:{name:string,kind:string})=>x.name===spec.name&&x.kind===spec.kind)).toBeTruthy();
  await page.goto('/?release='+release+'&article='+slug);
  const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  const origin=links.getByRole('button',{name:new RegExp('^'+spec.name)});
  await origin.click();
  const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
  await expect(card.getByRole('heading',{name:spec.name,exact:true})).toBeVisible();
  await card.getByText('مراجع الكيان',{exact:true}).click();
  await expect(card).toContainText(spec.locator);
  await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
  await expect(origin).toBeFocused();
  await expect.poll(()=>new URL(page.url()).searchParams.get('release')).toBe(release);
  await page.goto('/?release='+base+'&article='+slug);
  await expect(reader.locator('.article-title')).toBeVisible();
  await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
 }
});


test('landscape and prehistory witnesses distinguish chronology and interpretation',async({page,request})=>{
 test.setTimeout(180000);
 const witnesses=[
  {
    "slug": "al_wusta",
    "name": "التأريخ المتكامل للبيئة القديمة في الوسطى",
    "kind": "Concept",
    "locator": "Abstract; Bayesian site chronology of approximately 95–86 ka"
  },
  {
    "slug": "harrat_rahat_volcanism",
    "name": "إعادة تأريخ مجموعة من المخاريط والتدفقات البركانية شمال رهط",
    "kind": "Concept",
    "locator": "Indexed USGS map publication description; geochronological finding (2); 13.3 ± 1.9 ka"
  },
  {
    "slug": "mustatils_landscape",
    "name": "الشواهد الحيوانية المؤرخة والتفسير الشعائري المحتمل للمستطيلات الحجرية",
    "kind": "Concept",
    "locator": "Discussion of faunal deposits and radiocarbon dating preceding and following Figure 10"
  },
  {
    "slug": "khaybar_natah",
    "name": "التحضر التدريجي بوصفه تفسيرًا لعمران النطاة في خيبر",
    "kind": "Concept",
    "locator": "Abstract; discussion of slow urbanism; Conclusion"
  }
];
 await page.setViewportSize({width:390,height:844});
 for(const spec of witnesses){
  const slug=spec.slug;
  const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  expect(data.knowledge_entities).toHaveLength(1);
  expect(data.knowledge_entities.some((x:{name:string,kind:string})=>x.name===spec.name&&x.kind===spec.kind)).toBeTruthy();
  await page.goto('/?release='+release+'&article='+slug);
  const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  const origin=links.getByRole('button',{name:new RegExp('^'+spec.name)});
  await origin.click();
  const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
  await expect(card.getByRole('heading',{name:spec.name,exact:true})).toBeVisible();
  await card.getByText('مراجع الكيان',{exact:true}).click();
  await expect(card).toContainText(spec.locator);
  await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
  await expect(origin).toBeFocused();
  await expect.poll(()=>new URL(page.url()).searchParams.get('release')).toBe(release);
  await page.goto('/?release='+base+'&article='+slug);
  await expect(reader.locator('.article-title')).toBeVisible();
  await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
 }
});


test('ancient civilization witnesses retain material and script context',async({page,request})=>{
 test.setTimeout(180000);
 const witnesses=[
  {
    "slug": "dadanitic_writing",
    "name": "تصنيف الدادانية ضمن خطوط الواحات القديمة",
    "kind": "Concept",
    "locator": "Ancient North Arabian; classification of oasis scripts and uncertainty of genetic grouping"
  },
  {
    "slug": "nabataean_kingdom",
    "name": "المقابر الصخرية والآبار في الحِجر بوصفها شواهد نبطية",
    "kind": "Concept",
    "locator": "English property description; monumental tombs and water wells"
  },
  {
    "slug": "thaj_city",
    "name": "السور الحجري المحصن في ثاج",
    "kind": "Concept",
    "locator": "Thaj Historical City's construction style; limestone blocks and towers"
  },
  {
    "slug": "najran_ukhdud",
    "name": "شاهد المسند المكتشف في الأخدود عام 2023",
    "kind": "Concept",
    "locator": "The musnad inscriptions in the al-Okhdood City; 2023 excavation discoveries"
  }
];
 await page.setViewportSize({width:390,height:844});
 for(const spec of witnesses){
  const slug=spec.slug;
  const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  expect(data.knowledge_entities).toHaveLength(1);
  expect(data.knowledge_entities.some((x:{name:string,kind:string})=>x.name===spec.name&&x.kind===spec.kind)).toBeTruthy();
  await page.goto('/?release='+release+'&article='+slug);
  const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  const origin=links.getByRole('button',{name:new RegExp('^'+spec.name)});
  await origin.click();
  const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
  await expect(card.getByRole('heading',{name:spec.name,exact:true})).toBeVisible();
  await card.getByText('مراجع الكيان',{exact:true}).click();
  await expect(card).toContainText(spec.locator);
  await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
  await expect(origin).toBeFocused();
  await expect.poll(()=>new URL(page.url()).searchParams.get('release')).toBe(release);
  await page.goto('/?release='+base+'&article='+slug);
  await expect(reader.locator('.article-title')).toBeVisible();
  await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
 }
});


test('ancient polity witnesses preserve attributed political and epigraphic context',async({page,request})=>{
 test.setTimeout(180000);
 const witnesses=[
  {
    "slug": "qedar_polity",
    "name": "معاهدة أبي ياتع مع آشور في سياق العلاقات القيدارية",
    "kind": "Concept",
    "locator": "Chapter 16, p. 305; reference to SAA 2, no. 10"
  },
  {
    "slug": "arabian_queens",
    "name": "لقب ملكة العرب في النصوص الآشورية وحدود دلالته",
    "kind": "Concept",
    "locator": "Abstract, paragraphs 1–3; title and source perspective"
  },
  {
    "slug": "minaic_dedan",
    "name": "النقوش المعينية في دادان والحِجر بوصفها شواهد اتصال تجاري",
    "kind": "Concept",
    "locator": "Indexed publisher HTML paragraph; Minaic epigraphic evidence in Dedan, Hegra and Egypt"
  },
  {
    "slug": "bosra_city",
    "name": "انتقال بصرى من المجال النبطي إلى الإدارة الرومانية",
    "kind": "Concept",
    "locator": "Outstanding Universal Value; Brief synthesis; Nabataean phase and AD 106"
  }
];
 await page.setViewportSize({width:390,height:844});
 for(const spec of witnesses){
  const slug=spec.slug;
  const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  expect(data.knowledge_entities).toHaveLength(1);
  expect(data.knowledge_entities.some((x:{name:string,kind:string})=>x.name===spec.name&&x.kind===spec.kind)).toBeTruthy();
  await page.goto('/?release='+release+'&article='+slug);
  const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  const origin=links.getByRole('button',{name:new RegExp('^'+spec.name)});
  await origin.click();
  const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
  await expect(card.getByRole('heading',{name:spec.name,exact:true})).toBeVisible();
  await card.getByText('مراجع الكيان',{exact:true}).click();
  await expect(card).toContainText(spec.locator);
  await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
  await expect(origin).toBeFocused();
  await expect.poll(()=>new URL(page.url()).searchParams.get('release')).toBe(release);
  await page.goto('/?release='+base+'&article='+slug);
  await expect(reader.locator('.article-title')).toBeVisible();
  await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
 }
});


test('natural history witnesses preserve study scope and release isolation',async({page,request})=>{
 test.setTimeout(180000);
 const witnesses=[
  {
    "slug": "arabian_platform",
    "name": "تعاقب الرواسب الكربوناتية والمتبخرات في تكوين العرب",
    "kind": "Concept",
    "locator": "Abstract; Jurassic System paragraph; cyclic anhydrite and calcarenite deposits of the Arab Formation"
  },
  {
    "slug": "red_sea_rift",
    "name": "تقديرات سماكة القشرة الإقليمية باستخدام دوال استقبال الموجات الزلزالية",
    "kind": "Concept",
    "locator": "Abstract; 154 stations; mean Moho depths of 29, 35, 37 and 38 km"
  },
  {
    "slug": "green_arabia",
    "name": "تعاقب رواسب البحيرات القديمة وحفظ الشواهد في النفود",
    "kind": "Concept",
    "locator": "Main; paragraphs on stacked palaeolake deposits, fine-grained sediments and dune-mediated preservation"
  },
  {
    "slug": "dahna_geography",
    "name": "الاتصال الرملي بين النفود الكبير والدهناء والربع الخالي",
    "kind": "Concept",
    "locator": "Area of al-Dahna Desert; 1,200-km arched sandbar"
  }
];
 await page.setViewportSize({width:390,height:844});
 for(const spec of witnesses){
  const slug=spec.slug;
  const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
  expect(response.ok()).toBeTruthy();
  const data=await response.json();
  expect(data.knowledge_entities).toHaveLength(slug==='arabian_platform'?3:slug==='red_sea_rift'?3:1);
  expect(data.knowledge_entities.some((x:{name:string,kind:string})=>x.name===spec.name&&x.kind===spec.kind)).toBeTruthy();
  await page.goto('/?release='+release+'&article='+slug);
  const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
  await expect(reader.locator('.article-title')).toHaveText(data.article.title);
  const origin=links.getByRole('button',{name:new RegExp('^'+spec.name)});
  await origin.click();
  const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
  await expect(card.getByRole('heading',{name:spec.name,exact:true})).toBeVisible();
  await card.getByText('مراجع الكيان',{exact:true}).click();
  await expect(card).toContainText(spec.locator);
  await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
  await expect(origin).toBeFocused();
  await expect.poll(()=>new URL(page.url()).searchParams.get('release')).toBe(release);
  await page.goto('/?release='+base+'&article='+slug);
  await expect(reader.locator('.article-title')).toBeVisible();
  await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
 }
});


test('article witness card displays the exact published name claim and its evidence',async({page,request})=>{
 const slug='red_sea_rift';
 const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
 expect(response.ok()).toBeTruthy();
 const article=await response.json();
 expect(article.knowledge_entities).toHaveLength(3);
 const link=article.knowledge_entities.find((x:{kind:string})=>x.kind==='Concept');
 expect(link).toBeTruthy();
 const entityResponse=await request.get('/api/v1/entities/'+link.entity_id,{params:{release}});
 expect(entityResponse.ok()).toBeTruthy();
 const entity=await entityResponse.json();
 const selected=entity.names.find((n:{version_id:string})=>n.version_id===link.name_version_id);
 expect(selected).toBeTruthy();
 const claimResponse=await request.get('/api/v1/claims/'+selected.claim_id,{params:{release}});
 expect(claimResponse.ok()).toBeTruthy();
 const actual=await claimResponse.json();
 expect(actual.claim.version_id).toBe(link.name_version_id);
 expect(actual.claim.scientific_note).toContain('154 محطة');
 expect(actual.claim.references[0].stance).toBe('supports');
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?release='+release+'&article='+slug);
 const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
 const origin=links.getByRole('button',{name:new RegExp('^'+link.name)});
 await origin.click();
 const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
 await expect(card.getByRole('heading',{name:link.name,exact:true})).toBeFocused();
 await expect(card).toContainText(link.section);
 await expect(card.getByTestId('article-knowledge-note')).toContainText(actual.claim.scientific_note);
 await card.getByText('مراجع الكيان',{exact:true}).click();
 await expect(card).toContainText(actual.claim.references[0].locator);
 await expect(card).toContainText('صلة المرجع: يدعم الادعاء');
 await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
 await expect(origin).toBeFocused();
 await page.goto('/?release='+base+'&article='+slug);
 await expect(reader.locator('.article-title')).toBeVisible();
 await expect(reader.getByTestId('article-knowledge')).toHaveCount(0);
});

test('Arab Formation age is retrievable without inventing spatial presence',async({page,request})=>{
 const slug='arabian_platform';
 const response=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
 expect(response.ok()).toBeTruthy();
 const data=await response.json();
 expect(data.knowledge_entities).toHaveLength(3);
 const rock=data.knowledge_entities.find((x:{kind:string;name:string})=>x.kind==='RockUnit'&&x.name==='تكوين العرب');
 expect(rock).toBeTruthy();
 for(const [year,certainty,count] of [['-150000000','possible',1],['-150000000','certain',0],['-163000000','any',0],['2026','any',0]] as const){
  const res=await request.get('/api/v1/entities/'+rock.entity_id+'/dated-profile',{params:{release,as_of:year,certainty}});
  expect(res.ok()).toBeTruthy();expect((await res.json()).records).toHaveLength(count);
 }
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?release='+release+'&article='+slug);
 const links=page.getByRole('complementary',{name:'الموسوعة'}).getByTestId('article-knowledge');
 const origin=links.getByRole('button',{name:/^تكوين العرب /});
 await origin.click();
 const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
 await expect(card.getByRole('heading',{name:rock.name,exact:true})).toBeVisible();
 await card.getByRole('button',{name:'استكشف العلاقات المعرفية'}).click();
 const age=card.getByRole('region',{name:'عمر الترسيب'}).getByTestId('literary-relation');
 await expect(age).toContainText('154.8');
 await age.getByText('السياق والمراجع',{exact:true}).click();
 await expect(age).toContainText('لا قياس مستقل');
 await expect(age).toContainText('International Chronostratigraphic Chart');
 await expect(age).toContainText('Update to Late Triassic');
 await age.getByRole('button',{name:'نافذة الكيميريدجي والتيثوني',exact:true}).click();
 await expect(card.getByRole('heading',{name:'نافذة الكيميريدجي والتيثوني',exact:true})).toBeVisible();
 await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
 await expect(origin).toBeFocused();
 await page.goto('/?release='+base+'&article='+slug);
 await expect(page.getByRole('complementary',{name:'الموسوعة'}).locator('.article-title')).toBeVisible();
 await expect(links).toHaveCount(0);
});


test('compare Arab Formation with Tuwaiq through a released related topic without adding a journey station',async({page,request})=>{
 const a=await request.get('/api/v1/articles/arabian_platform',{params:{release,include_knowledge_entities:'true'}});
 const b=await request.get('/api/v1/articles/jurassic_tuwaiq_fossils',{params:{release,include_knowledge_entities:'true'}});
 expect(a.ok()).toBeTruthy();expect(b.ok()).toBeTruthy();
 const platform=await a.json(),tuwaiq=await b.json();
 expect(tuwaiq.article.related).toContain('arabian_platform');
 const arab=platform.knowledge_entities.find((x:{kind:string})=>x.kind==='RockUnit');
 const rock=tuwaiq.knowledge_entities.find((x:{kind:string})=>x.kind==='RockUnit');
 expect(arab).toBeTruthy();expect(rock).toBeTruthy();
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?view=discovery&release='+release+'&scene=all');
 const magazine=page.getByRole('complementary',{name:'مجلة الاكتشاف'}),network=page.getByRole('complementary',{name:'العلاقات والرحلات'});
 await magazine.getByRole('button',{name:'استكشف الرحلات الموضوعية'}).click();
 await network.getByLabel('اختيار الرحلة').selectOption('10');
 const comparison=network.getByTestId('rock-unit-comparison');
 await comparison.getByRole('button',{name:'قارن الوحدات الصخرية',exact:true}).click();
 await expect(comparison.getByRole('status')).toContainText('4 وحدة صخرية');
 const initial=await network.getByTestId('journey-progress').innerText();
 const url=page.url();
 await comparison.getByRole('button',{name:'أضف الرصيف العربي للمقارنة'}).click();
 await expect(comparison.getByRole('status')).toContainText('5 وحدة صخرية');
 await expect(network.getByTestId('journey-progress')).toHaveText(initial);
 const first=comparison.getByLabel('الوحدة الصخرية الأولى'),second=comparison.getByLabel('الوحدة الصخرية الثانية');
 await first.selectOption('jurassic_tuwaiq_fossils:'+rock.entity_id);
 await second.selectOption('arabian_platform:'+arab.entity_id);
 const window=comparison.getByLabel('نافذة مقارنة الوحدات'),apply=comparison.getByRole('button',{name:'اعرض مقارنة الوحدات'});
 const left=comparison.getByTestId('rock-comparison-left'),right=comparison.getByTestId('rock-comparison-right');
 await window.selectOption('callovian');await apply.click();
 await expect(left.getByTestId('dated-profile-status')).toContainText('1 شاهدًا');
 await expect(right.getByTestId('dated-profile-status')).toContainText('0 شاهدًا');
 await window.selectOption('kimmeridgian-tithonian');await apply.click();
 await expect(left.getByTestId('dated-profile-status')).toContainText('0 شاهدًا');
 await expect(right.getByTestId('dated-profile-status')).toContainText('1 شاهدًا');
 await expect(right.getByTestId('dated-profile-record')).toContainText('Update to Late Triassic');
 await expect(right).toContainText('سياق القراءة في الموضوع المرتبط خارج المحطات');
 expect(page.url()).toBe(url);
 await right.getByRole('button',{name:'اقرأ مقال هذه الوحدة'}).click();
 const reader=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(reader.locator('.article-title')).toHaveText(platform.article.title);
 await expect(reader.getByTestId('journey-reader-context')).toContainText('قراءة موضوع مرتبط خارج المحطة');
 await reader.getByRole('button',{name:'العودة إلى الرحلة والعلاقات'}).click();
 await expect(right.getByTestId('dated-profile-status')).toContainText('1 شاهدًا');
 await expect(network.getByTestId('journey-progress')).toHaveText(initial);
 await comparison.getByRole('button',{name:'استبعد الموضوع المرتبط'}).click();
 await expect(second).toHaveValue('');
 await expect(apply).toBeDisabled();
 await expect(right).toHaveCount(0);
 await expect(comparison.getByRole('status')).toContainText('4 وحدة صخرية');
 await page.goto('/?view=discovery&release='+base+'&scene=all');
 await magazine.getByRole('button',{name:'استكشف الرحلات الموضوعية'}).click();
 await expect(network.getByTestId('rock-unit-comparison')).toHaveCount(0);
});

test('reported earthquake epicenter is retrieved by dated H3 independently of article anchors',async({page,request})=>{
 const res=await request.get('/api/v1/articles/red_sea_rift',{params:{release,include_knowledge_entities:'true'}});
 expect(res.ok()).toBeTruthy();
 const article=await res.json();
 const event=article.knowledge_entities.find((x:{kind:string;name:string})=>x.kind==='Event'&&x.name.includes('usp000gxa6'));
 expect(event).toBeTruthy();
 const p=await request.get('/api/v1/h3/point',{params:{lon:37.768,lat:25.207,resolution:5}});
 expect(p.ok()).toBeTruthy();const {cell_id}=await p.json();
 const path='/api/v1/h3/cells/'+cell_id+'/dated-points';
 const match=await request.get(path,{params:{release,as_of:'2009',certainty:'certain',limit:100}});
 expect(match.ok()).toBeTruthy();const data=await match.json();
 const record=data.records.find((x:{subject_id:string})=>x.subject_id===event.entity_id);
 expect(record.version_id).toBe(event.name_version_id);
 expect(data.local_presence_asserted).toBe(false);
 expect(record.points[0].geometry.coordinates).toEqual([37.768,25.207]);
 for(const [rid,year] of [[release,'2010'],[base,'2009']]){
  const q=await request.get(path,{params:{release:rid,as_of:year,limit:100}});
  expect(q.ok()).toBeTruthy();
  expect((await q.json()).records.some((x:{subject_id:string})=>x.subject_id===event.entity_id)).toBe(false);
 }
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?view=h3&release='+release+'&cell='+cell_id+'&as_of=2009&certainty=certain');
 const card=page.getByTestId('h3-place-card'),points=card.getByTestId('h3-dated-points');
 const row=points.getByTestId('h3-dated-record').filter({hasText:'usp000gxa6'});
 await expect(row).toHaveCount(1);
 await expect(row).toContainText('2009-05-19 06:38:32 UTC');
 await expect(row).toContainText('37.768, 25.207');
 await expect(row).toContainText('لا موضع البؤرة');
 await expect(row).toContainText('USGS ComCat');
 await expect(points).toContainText('لا تثبت استمرار الكيان أو امتداده');
 await page.goto('/?view=h3&release='+release+'&cell='+cell_id+'&as_of=2010');
 await expect(points.getByRole('status').filter({hasText:'اكتمل فحص هذه الفئة'})).toBeVisible();
 await expect(row).toHaveCount(0);
});


test('dated H3 witness opens its exact editorial article and returns to the same spatial and temporal query',async({page,request})=>{
 const r=await request.get('/api/v1/articles/red_sea_rift',{params:{release,include_knowledge_entities:'true'}});
 expect(r.ok()).toBeTruthy();const article=await r.json();
 const event=article.knowledge_entities.find((x:{kind:string;name:string})=>x.kind==='Event'&&x.name.includes('usp000gxa6'));
 expect(event).toBeTruthy();
 const q=await request.get('/api/v1/h3/point',{params:{lon:37.768,lat:25.207,resolution:5}});
 expect(q.ok()).toBeTruthy();const {cell_id}=await q.json();
 let lookups=0;
 page.on('request',req=>{if(new URL(req.url()).searchParams.get('include_article_contexts')==='true')lookups++;});
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?view=h3&release='+release+'&cell='+cell_id+'&as_of=2009&certainty=certain&lens=all');
 const card=page.getByTestId('h3-place-card');
 const points=card.getByTestId('h3-dated-points');
 const row=points.getByTestId('h3-dated-record').filter({hasText:'usp000gxa6'});
 await expect(row).toHaveCount(1);
 expect(lookups).toBe(0);
 await row.getByRole('button',{name:'ملف موضوع الشاهد'}).click();
 const profile=row.getByTestId('dated-entity-profile');
 await profile.getByRole('button',{name:'استكشف ملف الشواهد المؤرخة'}).click();
 await expect(profile.getByTestId('dated-profile-record')).toContainText('2009-05-19');
 expect(lookups).toBe(0);
 const contexts=row.getByTestId('h3-witness-articles');
 await contexts.getByRole('button',{name:'استكشف مقالات هذا الشاهد'}).click();
 await expect(contexts).toContainText('الحرات على الحافة العربية');
 await expect(contexts).toContainText('لا يعني وجود معلمه في الخلية');
 expect(lookups).toBe(1);
 await contexts.getByRole('button',{name:new RegExp(article.article.title)}).click();
 const reader=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(reader.locator('.article-title')).toHaveText(article.article.title);
 const links=reader.getByTestId('article-knowledge');
 await links.getByRole('button',{name:/زلزال قرب أملج/}).click();
 const evidence=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
 await expect(evidence.getByRole('heading',{name:event.name,exact:true})).toBeVisible();
 await expect(evidence.getByTestId('article-knowledge-note')).toContainText('لا موضع البؤرة');
 await reader.getByRole('button',{name:'العودة إلى المكان'}).click();
 await expect(card).toBeVisible();
 await expect(row).toHaveCount(1);
 await expect.poll(()=>{const u=new URL(page.url());return [u.searchParams.get('release'),u.searchParams.get('cell'),u.searchParams.get('as_of'),u.searchParams.get('certainty')];}).toEqual([release,cell_id,'2009','certain']);
 await expect(card.getByLabel('عدسة معرفة H3')).toHaveValue('all');
});

test('compare two separately catalogued Red Sea epicenters in a common period without inferring change',async({page,request})=>{
 const getCell=async(lon:number,lat:number)=>{
  const q=await request.get('/api/v1/h3/point',{params:{lon,lat,resolution:5}});
  expect(q.ok()).toBeTruthy();return (await q.json()).cell_id;
 };
 const west=await getCell(36.499,25.203),east=await getCell(37.768,25.207);
 expect(west).not.toBe(east);
 const query='?view=h3&release='+release+'&cell='+west+'&from=1979&to=2009&certainty=certain&compare_cell='+east;
 await page.setViewportSize({width:390,height:844});
 await page.goto('/'+query);
 const comparison=page.getByTestId('h3-dated-comparison');
 const left=comparison.getByTestId('h3-comparison-left'),right=comparison.getByTestId('h3-comparison-right');
 await expect(left.getByTestId('h3-dated-record').filter({hasText:'usp00010vz'})).toContainText('1979-05-25 17:10:56 UTC');
 await expect(right.getByTestId('h3-dated-record').filter({hasText:'usp000gxa6'})).toContainText('2009-05-19 06:38:32 UTC');
 await expect(left.getByTestId('h3-dated-record').filter({hasText:'usp000gxa6'})).toHaveCount(0);
 await expect(right.getByTestId('h3-dated-record').filter({hasText:'usp00010vz'})).toHaveCount(0);
 await expect(left).toContainText('4.7 mb');
 await expect(right).toContainText('4.9 mwc');
 await expect(comparison).toContainText('عدم التطابق ليس دليلًا على الغياب أو الزوال');
 // Preserve the real archived-release assertion, with response diagnostics
 // even if it fails. Record status and fixed error codes only.
 const archiveResponses:{status:number;code?:string}[]=[];
 const pending:Promise<void>[]=[];
 const observe=(r:import('@playwright/test').Response)=>{
  const url=new URL(r.url());
  if(url.pathname!=='/api/v1/h3/cells/'+west+'/dated-comparison'||url.searchParams.get('release')!==base)return;
  const entry:{status:number;code?:string}={status:r.status()};archiveResponses.push(entry);
  if(!r.ok())pending.push(r.json().then(body=>{
   if(typeof body?.error?.code==='string'&&/^[a-z_]{1,80}$/.test(body.error.code))entry.code=body.error.code;
  }).catch(()=>{}));
 };
 page.on('response',observe);
 try{
  await page.goto('/'+query.replace(release,base));
  await expect(page.getByLabel('الإصدار المعرفي')).toHaveValue(base);
  await expect(comparison.getByTestId('h3-comparison-status')).toBeVisible();
  await expect(comparison.getByTestId('h3-dated-record').filter({hasText:/usp00010vz|usp000gxa6/})).toHaveCount(0);
  expect(archiveResponses.some(r=>r.status===200)).toBe(true);
 }finally{
  page.off('response',observe);
  await Promise.all(pending);
  console.log('D22_ARCHIVE_COMPARISON_RESPONSES '+JSON.stringify(archiveResponses));
 }
});


test('choose a separate dated point from the shared article without a direct comparison URL',async({page,request})=>{
 const cell=async(lon:number,lat:number)=>{
  const q=await request.get('/api/v1/h3/point',{params:{lon,lat,resolution:5}});
  expect(q.ok()).toBeTruthy();return (await q.json()).cell_id;
 };
 const west=await cell(36.499,25.203),east=await cell(37.768,25.207);
 let requests=0;
 page.on('request',r=>{if(new URL(r.url()).searchParams.has('point_comparison_cell'))requests++;});
 await page.setViewportSize({width:390,height:844});
 const query='/?view=h3&release='+release+'&cell='+west+'&from=1979&to=2009&certainty=certain';
 await page.goto(query);
 const card=page.getByTestId('h3-place-card'),row=card.getByTestId('h3-dated-points').getByTestId('h3-dated-record').filter({hasText:'usp00010vz'});
 await expect(row).toHaveCount(1);
 // Finish the existing primary row's canonical-name lookup before measuring.
 await expect(row.locator('strong').first()).not.toContainText('كيان معرفي');
 await expect(row.getByTestId('h3-claim-attested-name')).toHaveCount(0);
 const claimId=await row.getAttribute('data-claim');expect(claimId).toBeTruthy();
 const claimPath='/api/v1/claims/'+claimId;
 const targets=row.getByTestId('h3-witness-comparison-targets');
 const metrics=[await measureBrowserPhase(page,'editorial_context',
  url=>url.pathname===claimPath&&url.searchParams.get('include_article_contexts')==='true',
  ()=>row.getByRole('button',{name:'استكشف مقالات هذا الشاهد'}).click(),
  ()=>expect(targets).toBeVisible())];
 expect(requests).toBe(0);
 const toggle=targets.getByRole('button',{name:'استكشف شواهد المقارنة من المقال'});
 const candidate=targets.getByRole('button',{name:/قارن مع.*usp000gxa6/});
 metrics.push(await measureBrowserPhase(page,'comparison_targets',
  url=>url.pathname===claimPath&&url.searchParams.get('point_comparison_cell')===west,
  ()=>toggle.click(),()=>expect(candidate).toBeVisible()));
 expect(requests).toBe(1);
 await expect(targets).toContainText('الاشتراك التحريري ليس دليلًا على علاقة علمية');
 const comparison=card.getByTestId('h3-dated-comparison');
 metrics.push(await measureBrowserPhase(page,'comparison',
  url=>url.pathname==='/api/v1/h3/cells/'+west+'/dated-comparison'&&url.searchParams.get('compare_cell')===east,
  ()=>candidate.click(),async()=>{
   await expect(comparison.getByTestId('h3-comparison-left').getByTestId('h3-claim-attested-name')).toContainText('usp00010vz');
   await expect(comparison.getByTestId('h3-comparison-right').getByTestId('h3-claim-attested-name')).toContainText('usp000gxa6');
  }));
 const compared=metrics.find(m=>m.phase==='comparison')!;
 expect(compared.api_request_families.entity_detail??0).toBe(0);
 expect(compared.api_request_families.h3_dated_comparison).toBe(1);
 const comparedRow=comparison.getByTestId('h3-comparison-right').getByTestId('h3-dated-record').filter({hasText:'usp000gxa6'});
 await expect(comparedRow.locator('strong').first()).toContainText('الاسم المسند إلى هذا الشاهد');
 // The optional exact dated profile remains a live, separately requested read.
 await comparedRow.getByRole('button',{name:'ملف موضوع الشاهد'}).click();
 const profile=comparedRow.getByTestId('dated-entity-profile');
 await profile.getByRole('button',{name:'استكشف ملف الشواهد المؤرخة'}).click();
 await expect(profile.getByTestId('dated-profile-record')).toContainText('2009-05-19');
 await expect.poll(()=>{const u=new URL(page.url());return ['release','cell','from','to','certainty','compare_cell'].map(k=>u.searchParams.get(k));}).toEqual([release,west,'1979','2009','certain',east]);
 await page.reload();
 await expect(comparison.getByTestId('h3-comparison-right')).toContainText('usp000gxa6');
 await page.goto('/?view=h3&release='+release+'&cell='+west+'&as_of=1979&certainty=certain');
 await row.getByRole('button',{name:'استكشف مقالات هذا الشاهد'}).click();
 metrics.push(await measureBrowserPhase(page,'no_matching_targets',
  url=>url.pathname===claimPath&&url.searchParams.get('point_comparison_cell')===west&&url.searchParams.get('as_of')==='1979',
  ()=>toggle.click(),()=>expect(targets.getByRole('status')).toContainText('لا توجد شواهد مقارنة مطابقة')));
 await expect(candidate).toHaveCount(0);
 await saveJourneyMetrics('browser-earthquake',{release,viewport:[390,844],observations_per_phase:1,
  initial_cell:west,comparison_cell:east,metrics});
});


test('sample metadata from Al Wajh can be compared in the same recorded campaign year',async({page,request})=>{
 const article=await request.get('/api/v1/articles/al_wajh_carbonate_lagoon',{params:{release,include_knowledge_entities:'true'}});
 expect(article.ok()).toBeTruthy();const data=await article.json();
 expect(data.knowledge_entities).toHaveLength(3);
 const a=await request.get('/api/v1/h3/point',{params:{lon:36.718030,lat:25.575843,resolution:8}});
 expect(a.ok()).toBeTruthy();const {cell_id}=await a.json();
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?view=h3&release='+release+'&cell='+cell_id+'&as_of=2019&certainty=certain');
 const card=page.getByTestId('h3-place-card');
 const row=card.getByTestId('h3-dated-points').getByTestId('h3-dated-record').filter({hasText:'Al_Wajh_1'});
 await expect(row).toHaveCount(1);
 await expect(row.locator('strong').first()).not.toContainText('كيان معرفي');
 await expect(row.getByTestId('h3-claim-attested-name')).toHaveCount(0);
 await expect(row).toContainText('لم تُسترجع قياسات الكربون');
 const claimId=await row.getAttribute('data-claim');expect(claimId).toBeTruthy();
 const claimPath='/api/v1/claims/'+claimId;
 const targets=row.getByTestId('h3-witness-comparison-targets');
 const metrics=[await measureBrowserPhase(page,'editorial_context',
  url=>url.pathname===claimPath&&url.searchParams.get('include_article_contexts')==='true',
  ()=>row.getByRole('button',{name:'استكشف مقالات هذا الشاهد'}).click(),
  ()=>expect(targets).toBeVisible())];
 metrics.push(await measureBrowserPhase(page,'comparison_targets',
  url=>url.pathname===claimPath&&url.searchParams.get('point_comparison_cell')===cell_id,
  ()=>targets.getByRole('button',{name:'استكشف شواهد المقارنة من المقال'}).click(),
  ()=>expect(targets.getByRole('button',{name:/قارن مع.*Al_Wajh_2/})).toBeVisible()));
 await expect(targets.getByRole('button',{name:/قارن مع.*Al_Wajh_3/})).toBeVisible();
 const comparison=card.getByTestId('h3-dated-comparison');
 metrics.push(await measureBrowserPhase(page,'comparison',
  url=>url.pathname==='/api/v1/h3/cells/'+cell_id+'/dated-comparison'&&url.searchParams.has('compare_cell'),
  ()=>targets.getByRole('button',{name:/قارن مع.*Al_Wajh_2/}).click(),async()=>{
   await expect(comparison.getByTestId('h3-comparison-left').getByTestId('h3-claim-attested-name')).toHaveText(data.knowledge_entities.find((x:{name:string})=>x.name.includes('Al_Wajh_1')).name);
   await expect(comparison.getByTestId('h3-comparison-right').getByTestId('h3-claim-attested-name')).toHaveText(data.knowledge_entities.find((x:{name:string})=>x.name.includes('Al_Wajh_2')).name);
  }));
 const compared=metrics.find(m=>m.phase==='comparison')!;
 expect(compared.api_request_families.entity_detail??0).toBe(0);
 expect(compared.api_request_families.h3_dated_comparison).toBe(1);
 await expect(comparison).toContainText('عدم التطابق ليس دليلًا على الغياب أو الزوال');
 await page.goto('/?view=h3&release='+base+'&cell='+cell_id+'&as_of=2019&certainty=certain');
 await expect(card.getByTestId('h3-dated-points').getByRole('status').filter({hasText:'اكتمل فحص هذه الفئة'})).toBeVisible();
 await expect(row).toHaveCount(0);
 await saveJourneyMetrics('browser-al-wajh',{release,viewport:[390,844],observations_per_phase:1,
  initial_cell:cell_id,metrics});
});


test('coral age witnesses distinguish pooled and individual model ages without calendar or map inference',async({page,request})=>{
 const slug='raised_coral_terraces';
 const q=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
 expect(q.ok()).toBeTruthy();const data=await q.json();
 expect(data.knowledge_entities).toHaveLength(3);
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?release='+release+'&article='+slug);
 const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
 await links.getByRole('button',{name:/المتوسط المجمع لأعمار المرجان/}).click();
 const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
 await expect(card.getByTestId('article-knowledge-note')).toContainText('121.5 ± 0.2');
 await expect(card.getByTestId('article-knowledge-note')).toContainText('ليست عمر عينة منفردة');
 await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
 await links.getByRole('button',{name:/Duba-03/}).click();
 await expect(card.getByTestId('article-knowledge-note')).toContainText('121.5 ± 0.8');
 await expect(card.getByTestId('article-knowledge-note')).toContainText('2σ');
 await expect(card.getByTestId('article-knowledge-note')).toContainText('لا تُستنتج سنة تقويمية أو هندسة');
 await card.getByText('مراجع الكيان',{exact:true}).click();
 await expect(card).toContainText('WZ05_13 DB7');
 await page.goto('/?release='+base+'&article='+slug);
 await expect(reader.locator('.article-title')).toBeVisible();
 await expect(links).toHaveCount(0);
});


test('Sheybarah reading distinguishes field observation from attributed criticism and regional precedent',async({page,request})=>{
 const slug='sheybarah_stromatolites';
 const q=await request.get('/api/v1/articles/'+slug,{params:{release,include_knowledge_entities:'true'}});
 expect(q.ok()).toBeTruthy();const data=await q.json();
 expect(data.knowledge_entities).toHaveLength(3);
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?release='+release+'&article='+slug);
 const reader=page.getByRole('complementary',{name:'الموسوعة'}),links=reader.getByTestId('article-knowledge');
 const card=links.getByRole('region',{name:'بطاقة الكيان داخل المقال'});
 await links.getByRole('button',{name:/رصد البنيات الميكروبية في شيبارة/}).click();
 await expect(card.getByTestId('article-knowledge-note')).toContainText('يناير 2021');
 await expect(card.getByTestId('article-knowledge-note')).toContainText('ليس تاريخ نشأة البنيات');
 await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
 await links.getByRole('button',{name:/اعتراض Landing وBowser/}).click();
 await expect(card.getByTestId('article-knowledge-note')).toContainText('لا إثبات لوجود المنخربات');
 await expect(card.getByTestId('article-knowledge-note')).toContainText('لم يُتحقق من النشر النهائي');
 await card.getByText('مراجع الكيان',{exact:true}).click();
 await expect(card).toContainText('Forum Comment');
 await card.getByRole('button',{name:'العودة إلى قراءة المقال'}).click();
 await links.getByRole('button',{name:/سابقة دراسة البنيات الميكروبية/}).click();
 await expect(card.getByTestId('article-knowledge-note')).toContainText('لا إثبات تطابق البيئتين');
 await page.goto('/?release='+base+'&article='+slug);
 await expect(reader.locator('.article-title')).toBeVisible();
 await expect(links).toHaveCount(0);
});

test('D22 bounded API diagnostics for the exact released comparison journeys',async({request})=>{
 test.setTimeout(180000);
 const cases=[
  {id:'earthquake',article:'red_sea_rift',sourceLabel:'usp00010vz',targetLabel:'usp000gxa6',resolution:5,
   source:[36.499,25.203],target:[37.768,25.207],time:{from:'1979',to:'2009'},expectedTargets:1},
  {id:'al-wajh',article:'al_wajh_carbonate_lagoon',sourceLabel:'Al_Wajh_1',targetLabel:'Al_Wajh_2',resolution:8,
   source:[36.718030,25.575843],target:[36.725113,25.587413],time:{as_of:'2019'},expectedTargets:2}
 ] as const;
 const results=[];
 for(const spec of cases){
  const article=await request.get('/api/v1/articles/'+spec.article,{params:{release,include_knowledge_entities:'true'}});
  expect(article.ok()).toBeTruthy();
  const data=await article.json();expect(data.release_id).toBe(release);
  type Link={name:string;entity_id:string;name_version_id:string};
  const links:Link[]=data.knowledge_entities;
  const source=links.find(x=>x.name.includes(spec.sourceLabel)),target=links.find(x=>x.name.includes(spec.targetLabel));
  expect(source).toBeTruthy();expect(target).toBeTruthy();
  const entity=await request.get('/api/v1/entities/'+source!.entity_id,{params:{release}});
  expect(entity.ok()).toBeTruthy();
  const entityData=await entity.json();
  const name=entityData.names.find((n:{version_id:string;claim_id:string})=>n.version_id===source!.name_version_id);
  expect(name).toBeTruthy();
  const cell=async(coords:readonly number[],resolution:number)=>{
   const q=await request.get('/api/v1/h3/point',{params:{lon:coords[0],lat:coords[1],resolution}});
   expect(q.ok()).toBeTruthy();return (await q.json()).cell_id as string;
  };
  const left=await cell(spec.source,spec.resolution),right=await cell(spec.target,spec.resolution);
  expect(left).not.toBe(right);
  const negativeCell=spec.id==='al-wajh'?await cell(spec.source,0):left;
  const time:Record<string,string>={certainty:'certain',...(spec.id==='earthquake'?{from:'1979',to:'2009'}:{as_of:'2019'})};
  const negativeTime:Record<string,string>=spec.id==='earthquake'?{as_of:'1979',certainty:'certain'}:time;
  const path='/api/v1/claims/'+name.claim_id,metrics:APIMetric[]=[];
  // Three serial repetitions; no percentile or production SLO from this small sample.
  for(let iteration=1;iteration<=3;iteration++){
   const context=await timedGet(request,path,{release,include_article_contexts:'true'},'editorial_context',iteration,metrics);
   expect(context.release_id).toBe(release);expect(context.claim.version_id).toBe(source!.name_version_id);
   expect(context.article_contexts.some((x:{article_id:string})=>x.article_id===spec.article)).toBeTruthy();
   const candidates=await timedGet(request,path,{release,point_comparison_cell:left,...time},'comparison_targets',iteration,metrics);
   expect(candidates.release_id).toBe(release);
   const targets=candidates.point_comparison;
   expect(targets.source_version_id).toBe(source!.name_version_id);
   expect(targets.complete).toBe(true);expect(targets.targets).toHaveLength(spec.expectedTargets);
   expect(targets.targets.some((x:{name_version_id:string;cell_id:string})=>x.name_version_id===target!.name_version_id&&x.cell_id===right)).toBeTruthy();
   expect(targets.historical_change_asserted).toBe(false);expect(targets.local_presence_asserted).toBe(false);
   const pair=await timedGet(request,'/api/v1/h3/cells/'+left+'/dated-comparison',{release,...time,compare_cell:right},'comparison',iteration,metrics);
   expect(pair.release_id).toBe(release);expect(pair.complete).toBe(true);
   expect(pair.left.cell_id).toBe(left);expect(pair.right.cell_id).toBe(right);
   expect(pair.left.records.some((x:{version_id:string})=>x.version_id===source!.name_version_id)).toBeTruthy();
   expect(pair.right.records.some((x:{version_id:string})=>x.version_id===target!.name_version_id)).toBeTruthy();
   expect(pair.historical_change_asserted).toBe(false);expect(pair.local_presence_asserted).toBe(false);
   const empty=await timedGet(request,path,{release,point_comparison_cell:negativeCell,...negativeTime},'no_matching_targets',iteration,metrics);
   expect(empty.release_id).toBe(release);
   expect(empty.point_comparison.complete).toBe(true);
   expect(empty.point_comparison.targets).toEqual([]);
  }
  results.push({scenario:spec.id,release,source_version:source!.name_version_id,target_version:target!.name_version_id,
   resolution:spec.resolution,source_cell:left,target_cell:right,negative_cell:negativeCell,negative_time:negativeTime,
   repetitions:3,measured_requests:metrics.length,summary:summarizeMetrics(metrics),raw:metrics});
 }
 await saveJourneyMetrics('api',{serial:true,warmup_controlled:false,setup_requests_excluded:true,
  timing:'client wall time through decoded body retrieval; no network-wire accounting',scenarios:results});
});


test('comparison retries only explicit grid busy and preserves the archived scope',async({page,request})=>{
 const cell=async(lon:number,lat:number)=>{
  const r=await request.get('/api/v1/h3/point',{params:{lon,lat,resolution:5}});
  expect(r.ok()).toBeTruthy();return (await r.json()).cell_id as string;
 };
 const west=await cell(36.499,25.203),east=await cell(37.768,25.207);
 const path='/api/v1/h3/cells/'+west+'/dated-comparison';
 const params={release:base,compare_cell:east,from:'1979',to:'2009',certainty:'certain'};
 // Obtain a real archived response before the controlled browser scenarios.
 // This is not a substitute for the unmocked archived-navigation test.
 const archived=await request.get(path,{params});expect(archived.ok()).toBeTruthy();
 const payload=await archived.json();
 expect(payload.release_id).toBe(base);expect(payload.left.cell_id).toBe(west);expect(payload.right.cell_id).toBe(east);
 expect(payload.historical_change_asserted).toBe(false);expect(payload.local_presence_asserted).toBe(false);
 expect(JSON.stringify(payload)).not.toMatch(/usp00010vz|usp000gxa6/);
 const query='/?view=h3&release='+base+'&cell='+west+'&compare_cell='+east+'&from=1979&to=2009&certainty=certain';
 const comparison=page.getByTestId('h3-dated-comparison');
 const calls:string[]=[];
 let mode:'recover'|'exhaust'|'invalid'|'database'|'wrong-release'='recover';
 await page.route('**'+path+'?*',async route=>{
  const url=new URL(route.request().url());
  calls.push(url.pathname+'?'+url.searchParams.toString());
  if(mode==='invalid'){await route.fulfill({status:422,json:{error:{code:'same_resolution_required'}}});return;}
  if(mode==='database'){await route.fulfill({status:503,json:{error:{code:'database_unavailable'}}});return;}
  if(mode==='wrong-release'){await route.fulfill({status:200,json:{...payload,release_id:release}});return;}
  if(mode==='exhaust'||calls.length<=2){await route.fulfill({status:503,json:{error:{code:'grid_busy'}}});return;}
  await route.fulfill({status:200,json:payload});
 });
 const sameScope=()=>{
  expect(new Set(calls).size).toBe(1);
  const actual=new URL(calls[0],'http://127.0.0.1').searchParams;
  for(const [key,value] of Object.entries(params))expect(actual.get(key)).toBe(value);
 };
 const ready=()=>expect(comparison.getByTestId('h3-comparison-status')).toBeVisible();
 await page.setViewportSize({width:390,height:844});
 await page.goto(query);
 await ready();expect(calls).toHaveLength(3);sameScope();
 await expect(comparison.getByTestId('h3-dated-record').filter({hasText:/usp00010vz|usp000gxa6/})).toHaveCount(0);
 await expect(page.getByLabel('الإصدار المعرفي')).toHaveValue(base);
 mode='exhaust';calls.length=0;
 await page.reload();
 await expect(comparison.getByRole('alert')).toContainText('مشغولة مؤقتًا');
 expect(calls).toHaveLength(3);sameScope();
 await expect(comparison.getByTestId('h3-comparison-status')).toHaveCount(0);
 mode='recover'; // three busy responses already recorded; next manual read succeeds
 await comparison.getByRole('button',{name:'إعادة المحاولة'}).click();
 await ready();expect(calls).toHaveLength(4);sameScope();
 for(const failure of ['invalid','database','wrong-release'] as const){
  mode=failure;calls.length=0;
  await page.reload();
  await expect(comparison.getByRole('alert')).toContainText('تعذر إجراء المقارنة');
  expect(calls).toHaveLength(1);sameScope();
  await expect(comparison.getByTestId('h3-comparison-status')).toHaveCount(0);
 }
});
