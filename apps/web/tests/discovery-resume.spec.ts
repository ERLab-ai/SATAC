import {test,expect} from '@playwright/test';
import {parseDiscoveryContext,discoveryContextQuery,captureViewport} from '../src/discoveryContext';
import {timeWindows,calendarWindowBounds} from '../src/DiscoveryChronology';
import {placeDefinitions} from '../src/placeDefinitions';
import {thematicEras} from '../src/legacyVisuals';
const rich='a2700000-0000-4000-8000-000000000001',early='a1400000-0000-4000-8000-000000000001';
const allowed={scenes:thematicEras,windows:timeWindows.map(w=>w.id),lenses:placeDefinitions.domains.map(d=>d.id)};
const parse=(q:string)=>parseDiscoveryContext(new URLSearchParams(q),allowed);
test('context round-trips distinct calendar years, deep windows, and unknown time',()=>{
 for(const q of ['view=discovery&window=deep_human','view=h3&cell=8443a89ffffffff&as_of=0&certainty=certain&lens=water','view=discovery&as_of=-1000000000000000000000000000000','view=discovery&scene=ancient&article=badr_local']){
  const value=parse(q)!;
  expect(parse(discoveryContextQuery(rich,value))).toEqual(value);
 }
 expect(parse('view=discovery')!.as_of).toBe('');
 expect(parse('view=discovery&as_of=0')!.as_of).toBe('0');
 expect(parse('article=badr_local')).toBeNull();
 for(const q of ['view=h3&cell=invalid','view=discovery&as_of=1.5','view=discovery&as_of=01','view=discovery&as_of=1000000000000000000000000000001','view=discovery&theme=deep&as_of=624','view=discovery&window=unknown','view=discovery&article=../draft','view=discovery&release=a&release=b','view=discovery&view=h3']){
  expect(()=>parse(q)).toThrow();
 }
});
test('chronology reader link restores its release and window after reload',async({page})=>{
 await page.goto('/?view=discovery&release='+rich+'&window=ce_seventh');
 const magazine=page.getByRole('complementary',{name:'مجلة الاكتشاف'});
 await expect(magazine.getByLabel('نافذة الاكتشاف الزمنية')).toHaveValue('ce_seventh');
 await magazine.locator('[data-article=badr_local]').first().getByRole('button',{name:/اقرأ سياق/}).click();
 const reader=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(reader.locator('.article-title')).toBeVisible();
 await reader.getByRole('button',{name:'مشاركة المقال'}).click();
 const link=await reader.getByLabel('رابط المقال').inputValue();
 expect(new URL(link).searchParams.get('window')).toBe('ce_seventh');
 expect(new URL(link).searchParams.get('article')).toBe('badr_local');
 await page.goto(link);
 await expect(reader.locator('.article-title')).toBeVisible();
 await reader.getByRole('button',{name:'العودة إلى المجلة'}).click();
 await expect(magazine.getByLabel('نافذة الاكتشاف الزمنية')).toHaveValue('ce_seventh');
 await page.reload();
 await expect(magazine.getByLabel('نافذة الاكتشاف الزمنية')).toHaveValue('ce_seventh');
});
test('H3 cell and lens survive reload without asserting historical local presence',async({page})=>{
 await page.goto('/?view=discovery&release='+rich);
 await page.getByRole('button',{name:'اكتشف المكان على الأطلس'}).click();
 await expect(page.getByTestId('map')).toHaveAttribute('data-ready','true',{timeout:20000});
 await page.getByRole('button',{name:'خلية مركز الخريطة H3',exact:true}).click();
 const card=page.getByTestId('h3-place-card');
 await expect(card.getByTestId('h3-discovery-topics')).toBeVisible();
 const cell=await card.getByTestId('h3-cell-id').innerText();
 await card.getByLabel('عدسة معرفة H3').selectOption('water');
 await card.getByLabel('مشهد المكان الموضوعي').selectOption('deep');
 await expect.poll(()=>new URL(page.url()).searchParams.get('lens')).toBe('water');
 await page.reload();
 await expect(card.getByTestId('h3-cell-id')).toHaveText(cell);
 await expect(card.getByLabel('عدسة معرفة H3')).toHaveValue('water');
 await expect(card.getByLabel('مشهد المكان الموضوعي')).toHaveValue('deep');
 await expect(card.getByTestId('h3-discovery-topics')).toContainText('لا تعني وجود جميع موضوعاتها');
 const dated=new URL(page.url());dated.searchParams.delete('theme');dated.searchParams.set('as_of','0');dated.searchParams.set('certainty','certain');
 await page.goto(dated.href);
 await expect(card.getByTestId('h3-cell-id')).toHaveText(cell);
 await expect(page.getByLabel('السنة التاريخية')).toHaveValue('1');
 await expect(page.getByLabel('التقويم')).toHaveValue('BCE');
 await expect(card.getByTestId('h3-discovery-topics')).toHaveCount(0);
 await expect(card.getByRole('button',{name:'استكشف السياق المرجعي دون تغيير السنة'})).toBeVisible();
});
test('restored reader must respect old release and current API denial',async({page})=>{
 const reader=page.getByRole('complementary',{name:'الموسوعة'});
 await page.goto('/?view=discovery&release='+early+'&window=ce_seventh&article=badr_local');
 await expect(reader.getByRole('alert')).toContainText('المقال غير متاح');
 await expect(reader.locator('.article-reader')).toHaveCount(0);
 await page.route('**/api/v1/articles/badr_local?**',r=>r.fulfill({status:403,body:'forbidden'}));
 await page.goto('/?view=discovery&release='+rich+'&window=ce_seventh&article=badr_local');
 await expect(reader.getByRole('alert')).toContainText('المقال غير متاح');
 await expect(reader.locator('.article-reader')).toHaveCount(0);
 await page.goto('/?view=h3&release='+rich+'&cell=invalid');
 await expect(page.getByTestId('h3-place-card')).toHaveCount(0);
 await expect(page.getByRole('alert')).toContainText('رابط سياق الاكتشاف غير صالح');
});

test('viewport bounds and camera validation preserve dateline and reject unsafe values',()=>{
 const q='view=atlas&camera=179,20,5.5,0,0&bbox=170,10,190,30';
 const c=parse(q)!;
 expect(c.camera).toEqual([179,20,5.5,0,0]);
 expect(c.bbox).toEqual([170,10,190,30]);
 expect(parse(discoveryContextQuery(rich,c))).toEqual(c);
 expect(captureViewport([42.12345678,24,4,0,0],[30,10,55,40])).toEqual({camera:[42.123457,24,4,0,0],bbox:[30,10,55,40]});
 for(const q of ['view=atlas&camera=0,0,15,0,0','view=atlas&camera=NaN,0,4,0,0','view=atlas&camera=0,91,4,0,0','view=atlas&camera=0,0,4,0,86','view=atlas&camera=0,0,4,0,0&bbox=0,20,10,10','view=atlas&bbox=0,0,1,1','view=atlas&article=badr_local','view=atlas&camera=0,0,4,0,0&camera=1,0,4,0,0']){
  expect(()=>parse(q)).toThrow();
 }
});
test('discovery atlas restores the camera, cell selection and browser back/forward',async({page})=>{
 await page.goto('/?view=discovery&release='+rich+'&window=ce_seventh');
 const magazine=page.getByRole('complementary',{name:'مجلة الاكتشاف'});
 await magazine.getByRole('button',{name:'اكتشف المكان على الأطلس'}).click();
 await expect.poll(()=>new URL(page.url()).searchParams.get('view')).toBe('atlas');
 await expect(page.getByTestId('map')).toHaveAttribute('data-ready','true',{timeout:20000});
 await page.getByRole('button',{name:'العالم',exact:true}).click();
 await expect.poll(()=>new URL(page.url()).searchParams.get('camera')?.split(',').slice(0,2).join(',')).toBe('0,20');
 const atlasLink=page.url(),actualCamera=new URL(atlasLink).searchParams.get('camera')!;
 const zoom=Number(actualCamera.split(',')[2]);
 expect(zoom).toBeGreaterThanOrEqual(1);expect(zoom).toBeLessThan(4);
 expect(new URL(atlasLink).searchParams.get('bbox')).toBeTruthy();
 await page.reload();
 await expect(page.getByTestId('map')).toHaveAttribute('data-ready','true',{timeout:20000});
 const point=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/h3/point'&&r.ok());
 await page.getByRole('button',{name:'خلية مركز الخريطة H3',exact:true}).click();
 const response=await point,params=new URL(response.url()).searchParams;
 expect(Number(params.get('lon'))).toBeCloseTo(0,5);expect(Number(params.get('lat'))).toBeCloseTo(20,5);
 const card=page.getByTestId('h3-place-card');
 const id=await card.getByTestId('h3-cell-id').innerText();
 await expect.poll(()=>new URL(page.url()).searchParams.get('view')).toBe('h3');
 await page.goBack();
 await expect.poll(()=>new URL(page.url()).searchParams.get('view')).toBe('atlas');
 await expect(card).toHaveCount(0);
 await expect(page.getByTestId('map')).toHaveAttribute('data-ready','true',{timeout:20000});
 await page.goForward();
 await expect(card.getByTestId('h3-cell-id')).toHaveText(id);
 await expect.poll(()=>new URL(page.url()).searchParams.get('camera')).toBe(actualCamera);
});

test('dated H3 point claims are distinct from reference articles, including possible dates',async({page,request})=>{
 const release='40000000-0000-0000-0000-000000000001';
 const response=await request.get('/api/v1/h3/point?lon=39&lat=21&resolution=7');
 expect(response.ok()).toBeTruthy();const {cell_id}=await response.json();
 const base='/?view=h3&release='+release+'&cell='+cell_id;
 const dated=page.getByTestId('h3-dated-points');
 const claim=dated.locator('[data-claim="10000000-0000-0000-0000-000000000001"]');
 await page.goto(base+'&as_of=550&certainty=certain');
 await expect(claim).toContainText('approximate');
 await expect(page.getByTestId('h3-discovery-topics')).toHaveCount(0);
 await page.goto(base+'&as_of=450&certainty=certain');
 await expect(dated).toContainText('لا توجد سجلات مطابقة');
 await expect(claim).toHaveCount(0);
 await page.goto(base+'&as_of=450&certainty=possible');
 await expect(claim).toBeVisible();
 await page.getByRole('button',{name:'استكشف السياق المرجعي دون تغيير السنة'}).click();
 await expect(page.getByTestId('h3-discovery-topics')).toBeVisible();
 await expect(claim).toBeVisible();
});

test('calendar window bounds and URL keep BCE, CE and deep scales distinct',()=>{
 expect(calendarWindowBounds('bce_neolithic')).toEqual({from:'-6999',to:'-5000'});
 expect(calendarWindowBounds('bce_later')).toEqual({from:'-4999',to:'0'});
 expect(calendarWindowBounds('ce_sixth')).toEqual({from:'501',to:'600'});
 expect(calendarWindowBounds('deep_earth')).toBeNull();
 expect(calendarWindowBounds('deep_human')).toBeNull();
 const c=parse('view=h3&cell=8443a89ffffffff&from=-1&to=1&certainty=possible')!;
 expect(parse(discoveryContextQuery(rich,c))).toEqual(c);
 for(const q of ['from=1','to=1','from=2&to=1','from=0&to=1&as_of=0','from=01&to=2','from=0&to=1&theme=deep','from=0&to=1&from=2','certainty=certain']){
  expect(()=>parse('view=discovery&'+q)).toThrow();
 }
});
test('calendar period travels from magazine to atlas and H3 without undated anchors',async({page,request})=>{
 const release='40000000-0000-0000-0000-000000000001';
 const point=await request.get('/api/v1/h3/point?lon=39&lat=21&resolution=7');
 expect(point.ok()).toBeTruthy();const {cell_id}=await point.json();
 await page.goto('/?view=discovery&release='+release+'&window=ce_sixth');
 const magazine=page.getByRole('complementary',{name:'مجلة الاكتشاف'});
 await magazine.getByRole('button',{name:'استكشف الفترة المختارة على الأطلس'}).click();
 await expect.poll(()=>new URL(page.url()).searchParams.get('from')).toBe('501');
 expect(new URL(page.url()).searchParams.get('to')).toBe('600');
 await expect(page.getByRole('region',{name:'حالة الخريطة'})).toContainText('501 م – 600 م');
 const url=new URL(page.url());url.searchParams.set('view','h3');url.searchParams.set('cell',cell_id);
 await page.goto(url.href);
 const card=page.getByTestId('h3-dated-points');
 const claim=card.locator('[data-claim="10000000-0000-0000-0000-000000000001"]');
 await expect(claim).toBeVisible();
 await expect(page.getByTestId('h3-discovery-topics')).toHaveCount(0);
 await page.reload();
 await expect(claim).toBeVisible();
 await expect.poll(()=>new URL(page.url()).searchParams.get('to')).toBe('600');
 await page.getByLabel('التطابق',{exact:true}).selectOption('certain');
 await page.getByRole('button',{name:'تطبيق التطابق على الفترة'}).click();
 await expect.poll(()=>new URL(page.url()).searchParams.get('certainty')).toBe('certain');
 await expect(claim).toBeVisible();
 await page.goto('/?view=discovery&release='+release+'&window=deep_human');
 await expect(magazine.getByRole('button',{name:'استكشف الفترة المختارة على الأطلس'})).toHaveCount(0);
});

test('regional dated extents are opt-in and separate from point evidence',async({page,request})=>{
 const release='40000000-0000-0000-0000-000000000001';
 const point=await request.get('/api/v1/h3/point?lon=39&lat=21&resolution=7');
 expect(point.ok()).toBeTruthy();const {cell_id}=await point.json();
 const base='/?view=h3&release='+release+'&cell='+cell_id;
 let calls=0;page.on('request',r=>{if(new URL(r.url()).pathname.endsWith('/dated-extents'))calls++;});
 await page.goto(base+'&as_of=550&certainty=certain');
 const section=page.getByTestId('h3-dated-extents');
 await expect(page.getByTestId('h3-dated-record')).toBeVisible();
 expect(calls).toBe(0);
 await section.getByRole('button',{name:'استكشف النطاقات والمسارات المؤرخة'}).click();
 await expect(section).toContainText('لا توجد تقاطعات ضمن الهندسات المدعومة');
 expect(calls).toBe(1);
 await expect(page.getByTestId('h3-dated-record')).toBeVisible();
 await expect(page.getByTestId('h3-discovery-topics')).toHaveCount(0);
 await page.goto(base+'&from=501&to=600');
 await expect(section.getByRole('button',{name:'استكشف النطاقات والمسارات المؤرخة'})).toBeVisible();
 await expect(section).not.toContainText('انتهى فحص المرشحين');
});

test('neighbor counts match independent reference queries and navigation retains context',async({page,request})=>{
 const p=await request.get('/api/v1/h3/point?lon=39&lat=21&resolution=5');
 expect(p.ok()).toBeTruthy();const {cell_id}=await p.json();
 const r=await request.get('/api/v1/h3/cells/'+cell_id+'/neighborhood',{params:{release:rich,era:'all',include_reference:'true'}});
 expect(r.ok()).toBeTruthy();const data=await r.json();
 expect(data.cells.length).toBeGreaterThan(1);expect(data.reference_role).toBe('reference_anchor_only');
 const target=data.cells[1];
 const separate=await request.get('/api/v1/h3/cells/'+target.cell_id+'/articles',{params:{release:rich,era:'all'}});
 expect(separate.ok()).toBeTruthy();const result=await separate.json();
 expect(Object.values(target.anchor_counts_by_category).reduce((a:number,b)=>a+Number(b),0)).toBe(result.articles.length);
 await page.goto('/?view=h3&release='+rich+'&cell='+cell_id+'&lens=water');
 const area=page.getByTestId('h3-neighborhood');
 await area.getByRole('button',{name:'استكشف الجوار والمقاييس'}).click();
 await expect(area.getByTestId('h3-neighbor-row')).toHaveCount(data.cells.length);
 await area.getByTestId('h3-neighbor-open').first().click();
 await expect(page.getByTestId('h3-cell-id')).toHaveText(target.cell_id);
 await expect.poll(()=>new URL(page.url()).searchParams.get('cell')).toBe(target.cell_id);
 expect(new URL(page.url()).searchParams.get('lens')).toBe('water');
 await page.goBack();
 await expect(page.getByTestId('h3-cell-id')).toHaveText(cell_id);
 await page.goto('/?view=h3&release='+rich+'&cell='+cell_id+'&from=501&to=600&certainty=possible&lens=water');
 await area.getByRole('button',{name:'استكشف الجوار والمقاييس'}).click();
 await expect(area.getByTestId('h3-neighbor-row')).toHaveCount(data.cells.length);
 await expect(area.getByTestId('h3-neighbor-anchor-count')).toHaveCount(0);
 await area.getByTestId('finer_center').click();
 await expect(page.getByTestId('h3-cell-id')).toHaveText(data.scale_options.find((x:{relation:string})=>x.relation==='finer_center').cell_id);
 await expect.poll(()=>new URL(page.url()).searchParams.get('from')).toBe('501');
 expect(new URL(page.url()).searchParams.get('certainty')).toBe('possible');
 await expect(page.getByTestId('h3-discovery-topics')).toHaveCount(0);
});

test('comparison URL rejects mixed dimensions, unknown time and equal periods',()=>{
 const base='view=h3&cell=8443a89ffffffff&as_of=550';
 for(const q of [base+'&compare_as_of=700',base+'&compare_from=601&compare_to=700',base+'&compare_cell=8443a8bffffffff']){
  const value=parse(q)!;expect(parse(discoveryContextQuery(rich,value))).toEqual(value);
 }
 for(const q of [base+'&compare_as_of=550',base+'&compare_from=550&compare_to=550',base+'&compare_to=700',base+'&compare_from=700&compare_to=600',base+'&compare_cell=8443a89ffffffff',base+'&compare_cell=8443a8bffffffff&compare_as_of=700',base+'&compare_as_of=700&compare_as_of=701','view=h3&cell=8443a89ffffffff&compare_as_of=700','view=discovery&as_of=550&compare_as_of=700']){
  expect(()=>parse(q)).toThrow();
 }
});
test('dated comparison uses one release, restores second time and distinguishes observed evidence',async({page,request})=>{
 const release='40000000-0000-0000-0000-000000000001';
 const p=await request.get('/api/v1/h3/point?lon=39&lat=21&resolution=7');expect(p.ok()).toBeTruthy();
 const {cell_id}=await p.json();const base='/?view=h3&release='+release+'&cell='+cell_id+'&as_of=550&certainty=certain';
 await page.goto(base);
 const area=page.getByTestId('h3-dated-comparison');
 await area.getByRole('button',{name:'استكشف المقارنة المؤرخة'}).click();
 await area.getByLabel('سنة المقارنة').fill('700');
 await area.getByRole('button',{name:'قارن الشواهد المؤرخة'}).click();
 const left=area.getByTestId('h3-comparison-left'),right=area.getByTestId('h3-comparison-right');
 await expect(left.locator('[data-claim="10000000-0000-0000-0000-000000000001"]')).toBeVisible();
 await expect(right).toContainText('لا توجد شواهد مطابقة');
 await expect.poll(()=>new URL(page.url()).searchParams.get('compare_as_of')).toBe('700');
 await page.reload();await expect(right).toContainText('700 م');
 await expect(area.getByTestId('h3-comparison-status')).toContainText('0 نسخة سجل مشتركة');
 await area.getByRole('button',{name:'غيّر المقارنة'}).click();
 await area.getByLabel('سنة المقارنة').fill('560');
 await area.getByRole('button',{name:'قارن الشواهد المؤرخة'}).click();
 await expect(area.getByTestId('h3-comparison-status')).toContainText('1 نسخة سجل مشتركة');
 await expect(right.locator('[data-shared="true"]')).toHaveCount(1);
 await area.getByRole('button',{name:'إغلاق المقارنة'}).click();
 await expect.poll(()=>new URL(page.url()).searchParams.has('compare_as_of')).toBe(false);
 await expect(page.getByTestId('h3-discovery-topics')).toHaveCount(0);
});

test('extent comparison URL preserves evidence class and rejects orphan or unknown class',()=>{
 const base='view=h3&cell=8443a89ffffffff&as_of=550';
 const value=parse(base+'&compare_as_of=560&compare_kind=extents')!;
 expect(value.comparison?.compare_kind).toBe('extents');
 expect(parse(discoveryContextQuery(rich,value))).toEqual(value);
 expect(parse(base+'&compare_as_of=560&compare_kind=points')!.comparison?.compare_kind).toBeUndefined();
 for(const q of [base+'&compare_kind=extents',base+'&compare_as_of=560&compare_kind=all',base+'&compare_as_of=560&compare_kind=extents&compare_kind=points']){
  expect(()=>parse(q)).toThrow();
 }
});
test('extent comparison separates geometry coverage from point evidence and survives reload',async({page,request})=>{
 const release='40000000-0000-0000-0000-000000000001';
 const p=await request.get('/api/v1/h3/point?lon=39&lat=21&resolution=7');expect(p.ok()).toBeTruthy();
 const {cell_id}=await p.json();
 await page.goto('/?view=h3&release='+release+'&cell='+cell_id+'&as_of=550&certainty=certain');
 const area=page.getByTestId('h3-dated-comparison');
 await area.getByRole('button',{name:'استكشف المقارنة المؤرخة'}).click();
 await area.getByLabel('نوع شواهد المقارنة').selectOption('extents');
 await area.getByLabel('سنة المقارنة').fill('560');
 await area.getByRole('button',{name:'قارن الشواهد المؤرخة'}).click();
 await expect(area.getByTestId('h3-comparison-kind')).toContainText('النطاقات والمسارات');
 await expect(area.getByTestId('h3-comparison-unsupported')).toHaveCount(2);
 await expect(area.getByTestId('h3-comparison-left')).toContainText('لا توجد شواهد مطابقة');
 await expect(area.getByTestId('h3-comparison-right')).toContainText('لا توجد شواهد مطابقة');
 await expect(page.getByTestId('h3-dated-points').locator('[data-claim="10000000-0000-0000-0000-000000000001"]')).toBeVisible();
 await expect.poll(()=>new URL(page.url()).searchParams.get('compare_kind')).toBe('extents');
 await page.reload();
 await expect(area.getByTestId('h3-comparison-kind')).toContainText('النطاقات والمسارات');
 await area.getByRole('button',{name:'إغلاق المقارنة'}).click();
 await expect.poll(()=>new URL(page.url()).searchParams.has('compare_kind')).toBe(false);
});

test('journey URL restores ordinal zero and validates station syntax',()=>{
 const value=parse('view=network&journey=0&story_step=1&article=badr_local&from=501&to=600')!;
 expect(value.journey).toBe(0);expect(value.story_step).toBe(1);
 expect(parse(discoveryContextQuery(rich,value))).toEqual(value);
 for(const q of ['view=network&journey=0','view=network&story_step=0','view=network&journey=-1&story_step=0','view=network&journey=0&story_step=01','view=network&journey=0&story_step=1&story_step=2','view=discovery&journey=0&story_step=0']){
  expect(()=>parse(q)).toThrow();
 }
});
test('journey reader restores station, time and release without historical map focus',async({page,request})=>{
 const response=await request.get('/api/v1/editorial-network',{params:{release:rich}});
 expect(response.ok()).toBeTruthy();const data=await response.json();
 const j=data.journeys.find((x:{record:{ids:string[]}})=>x.record.ids.length>1);
 expect(j).toBeTruthy();
 await page.goto('/?view=discovery&release='+rich+'&from=501&to=600&certainty=possible');
 await page.getByRole('button',{name:'استكشف الرحلات الموضوعية'}).click();
 const network=page.getByRole('complementary',{name:'العلاقات والرحلات'});
 await network.getByLabel('اختيار الرحلة').selectOption(String(j.ordinal));
 await network.getByRole('button',{name:'المحطة التالية'}).click();
 await expect(network.getByTestId('journey-progress')).toContainText('المحطة 2 من');
 await expect.poll(()=>new URL(page.url()).searchParams.get('story_step')).toBe('1');
 await network.getByRole('button',{name:'قراءة مقال المحطة'}).click();
 const reader=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(reader.locator('.article-title')).toBeVisible();
 await expect(reader.getByTestId('journey-reader-context')).toContainText('المحطة 2 من');
 await reader.getByRole('button',{name:'مشاركة المقال'}).click();
 const url=new URL(await reader.getByLabel('رابط المقال').inputValue());
 expect(url.searchParams.get('release')).toBe(rich);
 expect(url.searchParams.get('view')).toBe('network');
 expect(url.searchParams.get('article')).toBe(j.record.ids[1]);
 expect(url.searchParams.get('journey')).toBe(String(j.ordinal));
 expect(url.searchParams.get('story_step')).toBe('1');
 expect(url.searchParams.get('from')).toBe('501');
 await page.goto(url.href);
 await expect(reader.getByTestId('journey-reader-context')).toContainText('المحطة 2 من');
 await reader.getByRole('button',{name:'العودة إلى الرحلة والعلاقات'}).click();
 await expect(network.getByTestId('journey-progress')).toContainText('المحطة 2 من');
 expect(new URL(page.url()).searchParams.get('certainty')).toBe('possible');
 await page.goto('/?view=network&release='+rich+'&journey='+j.ordinal+'&story_step=999999');
 await expect(network.getByRole('alert')).toContainText('الرحلة أو المحطة غير متاحة');
 await expect(network.getByTestId('journey-progress')).toHaveCount(0);
});

test('reader section and editorial path URL validation',()=>{
 const q='view=network&article=badr_local&path_start=badr_local&path_end=early_arabic_writing&path_depth=3&reader_section=section-0';
 const value=parse(q)!;expect(value.reader_section).toBe('section-0');
 expect(parse(discoveryContextQuery(rich,value))).toEqual(value);
 for(const s of ['view=network&path_start=badr_local','view=network&path_start=a&path_end=a&path_depth=3','view=network&path_start=a&path_end=b&path_depth=6','view=discovery&path_start=a&path_end=b&path_depth=3','view=discovery&reader_section=references','view=network&article=badr_local&reader_section=section-01','view=network&article=badr_local&reader_section=references&reader_section=section-0']){
  expect(()=>parse(s)).toThrow();
 }
});
test('section bookmark shares and restores the selected article section',async({page})=>{
 await page.goto('/?view=discovery&release='+rich+'&article=badr_local');
 const reader=page.getByRole('complementary',{name:'الموسوعة'});
 const toc=reader.getByRole('navigation',{name:'فهرس المقال'});
 const first=toc.getByRole('button').first();await expect(first).toBeVisible();
 const title=await first.innerText();await first.click();
 await expect(reader.getByTestId('reader-section-bookmark')).toContainText(title);
 await expect.poll(()=>new URL(page.url()).searchParams.get('reader_section')).toBe('section-0');
 await page.reload();
 await expect(reader.getByTestId('reader-section-bookmark')).toContainText(title);
 await reader.getByRole('button',{name:'إلغاء موضع القراءة'}).click();
 await expect.poll(()=>new URL(page.url()).searchParams.has('reader_section')).toBe(false);
});
test('editorial path reconstructs from public release after reading and reload',async({page,request})=>{
 const response=await request.get('/api/v1/editorial-network',{params:{release:rich}});
 expect(response.ok()).toBeTruthy();const data=await response.json();
 const [start,end]=data.links[0].record;
 await page.goto('/?view=network&release='+rich+'&as_of=550&path_start='+start+'&path_end='+end+'&path_depth=2');
 const network=page.getByRole('complementary',{name:'العلاقات والرحلات'});
 await expect(network.getByLabel('من موضوع')).toHaveValue(start);
 await expect(network.getByLabel('إلى موضوع')).toHaveValue(end);
 await expect(network.getByTestId('editorial-path-count')).toHaveText('1 روابط تحريرية');
 await expect(network.getByRole('button',{name:'عرض سلسلة الموضوعات على الأطلس'})).toBeDisabled();
 await network.getByRole('region',{name:'استكشاف شبكة الموضوعات'}).locator('ol button').first().click();
 const reader=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(reader.locator('.article-title')).toBeVisible();
 await page.reload();await expect(reader.locator('.article-title')).toBeVisible();
 await reader.getByRole('button',{name:'العودة إلى الرحلة والعلاقات'}).click();
 await expect(network.getByTestId('editorial-path-count')).toHaveText('1 روابط تحريرية');
 expect(new URL(page.url()).searchParams.get('path_depth')).toBe('2');
 expect(new URL(page.url()).searchParams.get('as_of')).toBe('550');
});

test('network origin URL retains a dated cell and comparison independently of journey',()=>{
 const q='view=network&cell=8443a89ffffffff&as_of=550&compare_as_of=700&compare_kind=extents&journey=0&story_step=1&origin_camera=39,21,5,0,0&camera=40,22,6,0,0';
 const value=parse(q)!;expect(value.cell).toBe('8443a89ffffffff');
 expect(value.origin_camera).toEqual([39,21,5,0,0]);expect(value.comparison?.compare_kind).toBe('extents');
 expect(parse(discoveryContextQuery(rich,value))).toEqual(value);
 for(const s of ['view=network&cell=invalid','view=network&origin_camera=39,21,5,0,0','view=network&as_of=550&compare_as_of=700','view=h3&cell=8443a89ffffffff&origin_camera=39,21,5,0,0','view=network&cell=8443a89ffffffff&origin_camera=39,21,99,0,0']){
  expect(()=>parse(s)).toThrow();
 }
});
test('place to journey and reader restores original dated comparison and lens',async({page,request})=>{
 const p=await request.get('/api/v1/h3/point?lon=39&lat=21&resolution=7');expect(p.ok()).toBeTruthy();
 const {cell_id}=await p.json();
 await page.goto('/?view=h3&release='+rich+'&cell='+cell_id+'&as_of=550&certainty=possible&compare_as_of=700&lens=water&camera=39,21,5,0,0');
 const card=page.getByTestId('h3-place-card');
 await expect(page.getByTestId('map')).toHaveAttribute('data-ready','true',{timeout:20000});
 await expect(card.getByTestId('h3-comparison-status')).toBeVisible();
 await card.getByRole('button',{name:'استكشف الرحلات مع حفظ المكان'}).click();
 const network=page.getByRole('complementary',{name:'العلاقات والرحلات'});
 await expect(network.getByTestId('network-place-origin')).toContainText(cell_id);
 await expect.poll(()=>new URL(page.url()).searchParams.get('compare_as_of')).toBe('700');
 const choices=network.getByLabel('اختيار الرحلة').locator('option');
 await expect.poll(()=>choices.count()).toBeGreaterThan(1);
 await network.getByLabel('اختيار الرحلة').selectOption({index:1});
 await network.getByRole('button',{name:'قراءة مقال المحطة'}).click();
 const reader=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(reader.locator('.article-title')).toBeVisible();
 await page.reload();await expect(reader.locator('.article-title')).toBeVisible();
 await reader.getByRole('button',{name:'العودة إلى الرحلة والعلاقات'}).click();
 await expect(network.getByTestId('network-place-origin')).toContainText(cell_id);
 await network.getByRole('button',{name:'العودة إلى مكان الانطلاق'}).click();
 await expect(card.getByTestId('h3-cell-id')).toHaveText(cell_id);
 await expect(card.getByLabel('عدسة معرفة H3')).toHaveValue('water');
 await expect(card.getByTestId('h3-comparison-status')).toBeVisible();
 await expect.poll(()=>new URL(page.url()).searchParams.get('view')).toBe('h3');
 const url=new URL(page.url());expect(url.searchParams.get('compare_as_of')).toBe('700');expect(url.searchParams.get('as_of')).toBe('550');expect(url.searchParams.get('certainty')).toBe('possible');expect(url.searchParams.has('origin_camera')).toBe(false);
});

test('dated profile follows the selected witness direction and stays within the chosen date',async({page,request})=>{
 const release='40000000-0000-0000-0000-000000000001';
 const p=await request.get('/api/v1/h3/point?lon=39&lat=21&resolution=7');expect(p.ok()).toBeTruthy();
 const {cell_id}=await p.json();const base='/?view=h3&release='+release+'&cell='+cell_id;
 const witness=page.getByTestId('h3-dated-points').locator('[data-claim="10000000-0000-0000-0000-000000000001"]');
 await page.goto(base+'&as_of=550&certainty=certain');
 await witness.getByRole('button',{name:'ملف الطرف المرتبط'}).click();
 const profile=witness.getByTestId('dated-entity-profile');
 await profile.getByRole('button',{name:'استكشف ملف الشواهد المؤرخة'}).click();
 const incoming=profile.getByTestId('dated-profile-record');
 await expect(incoming).toHaveCount(1);
 await expect(incoming).toHaveAttribute('data-direction','in');
 await expect(incoming).toContainText('وُلد في');
 await expect(profile.locator('[data-dimension="people_and_settlement"]')).toBeVisible();
 await expect(incoming).toContainText('لا مراجع عامة معروضة');
 await expect(profile).not.toContainText('Restricted fixture');
 await witness.getByRole('button',{name:'ملف موضوع الشاهد'}).click();
 await profile.getByRole('button',{name:'استكشف ملف الشواهد المؤرخة'}).click();
 await expect(profile.getByTestId('dated-profile-record')).toHaveAttribute('data-direction','out');
 await page.goto(base+'&as_of=450&certainty=certain');
 await expect(page.getByTestId('h3-dated-points')).toContainText('لا توجد سجلات مطابقة');
 await expect(page.getByTestId('dated-entity-profile')).toHaveCount(0);
});
test('profile in each comparison side requests that side’s time',async({page,request})=>{
 const release='40000000-0000-0000-0000-000000000001';
 const p=await request.get('/api/v1/h3/point?lon=39&lat=21&resolution=7');expect(p.ok()).toBeTruthy();
 const {cell_id}=await p.json();
 await page.goto('/?view=h3&release='+release+'&cell='+cell_id+'&as_of=550&compare_as_of=560&certainty=certain');
 const right=page.getByTestId('h3-comparison-right');
 await right.getByRole('button',{name:'ملف الطرف المرتبط'}).click();
 const profile=right.getByTestId('dated-entity-profile');
 const pending=page.waitForRequest(r=>new URL(r.url()).pathname.endsWith('/dated-profile'));
 await profile.getByRole('button',{name:'استكشف ملف الشواهد المؤرخة'}).click();
 const url=new URL((await pending).url());expect(url.searchParams.get('as_of')).toBe('560');
 expect(url.searchParams.get('release')).toBe(release);
 await expect(profile.getByTestId('dated-profile-record')).toHaveCount(1);
});

test('entity evidence comparison preserves the selected place and distinguishes observed versions',async({page,request})=>{
 const release='40000000-0000-0000-0000-000000000001';
 const p=await request.get('/api/v1/h3/point?lon=39&lat=21&resolution=7');expect(p.ok()).toBeTruthy();
 const {cell_id}=await p.json();
 await page.goto('/?view=h3&release='+release+'&cell='+cell_id+'&as_of=550&certainty=certain');
 const witness=page.getByTestId('h3-dated-points').locator('[data-claim="10000000-0000-0000-0000-000000000001"]');
 await witness.getByRole('button',{name:'ملف الطرف المرتبط'}).click();
 const profile=witness.getByTestId('dated-entity-profile');
 await profile.getByRole('button',{name:'استكشف ملف الشواهد المؤرخة'}).click();
 const c=profile.getByTestId('entity-profile-comparison');
 await c.getByRole('button',{name:'قارن ملف الكيان عبر الزمن'}).click();
 await c.getByLabel('سنة ملف الكيان').fill('٥٥٠');
 await c.getByRole('button',{name:'اعرض مقارنة ملف الكيان'}).click();
 await expect(c.getByRole('alert')).toContainText('اختر زمنًا مختلفًا');
 await c.getByLabel('سنة ملف الكيان').fill('٧٠٠');
 await c.getByRole('button',{name:'اعرض مقارنة ملف الكيان'}).click();
 await expect(c.getByTestId('entity-comparison-status')).toContainText('0 نسخة سجل مشتركة');
 await expect(c.getByTestId('entity-comparison-left').getByTestId('dated-profile-record')).toHaveCount(1);
 await expect(c.getByTestId('entity-comparison-right')).toContainText('لا توجد شواهد مطابقة');
 await c.getByRole('button',{name:'غيّر زمن ملف الكيان'}).click();
 await c.getByLabel('سنة ملف الكيان').fill('560');
 await c.getByRole('button',{name:'اعرض مقارنة ملف الكيان'}).click();
 await expect(c.getByTestId('entity-comparison-status')).toContainText('1 نسخة سجل مشتركة');
 await expect(c.locator('[data-shared="true"]')).toHaveCount(2);
 expect(new URL(page.url()).searchParams.get('as_of')).toBe('550');
 expect(new URL(page.url()).searchParams.get('cell')).toBe(cell_id);
 await c.getByRole('button',{name:'إغلاق مقارنة ملف الكيان'}).click();
 await expect(c.getByTestId('entity-comparison-status')).toHaveCount(0);
});

test('dated evidence factor lens does not turn an explicit relation into influence',async({page,request})=>{
 const release='40000000-0000-0000-0000-000000000001';
 const p=await request.get('/api/v1/h3/point?lon=39&lat=21&resolution=7');expect(p.ok()).toBeTruthy();
 const {cell_id}=await p.json();
 await page.goto('/?view=h3&release='+release+'&cell='+cell_id+'&as_of=550&certainty=certain');
 const witness=page.getByTestId('h3-dated-points').locator('[data-claim="10000000-0000-0000-0000-000000000001"]');
 await witness.getByRole('button',{name:'ملف الطرف المرتبط'}).click();
 const profile=witness.getByTestId('dated-entity-profile');
 await profile.getByRole('button',{name:'استكشف ملف الشواهد المؤرخة'}).click();
 await expect(profile.getByTestId('dated-profile-record')).toHaveAttribute('data-evidence-role','explicit_noncausal_relation');
 await profile.getByLabel('عدسة الشواهد والعوامل').selectOption('influence');
 await expect(profile.getByTestId('dated-profile-status')).toContainText('0 شاهدًا');
 await expect(profile.getByTestId('dated-profile-record')).toHaveCount(0);
 await profile.getByLabel('عدسة الشواهد والعوامل').selectOption('relations');
 await expect(profile.getByTestId('dated-profile-record')).toHaveAttribute('data-evidence-role','explicit_noncausal_relation');
 await expect(profile.getByTestId('dated-profile-record')).toContainText('دون اعتبارها عاملًا سببيًا');
 expect(new URL(page.url()).searchParams.get('as_of')).toBe('550');
});

test('magazine journey origin round trips without overriding a place origin',()=>{
 const value=parse('view=network&network_from=discovery&scene=deep&lens=water&window=ce_sixth&journey=0&story_step=1')!;
 expect(value.network_from).toBe('discovery');
 expect(parse(discoveryContextQuery(rich,value))).toEqual(value);
 for(const q of ['view=discovery&network_from=discovery','view=network&network_from=unknown','view=network&network_from=discovery&cell=8443a89ffffffff','view=network&network_from=discovery&network_from=discovery']){
  expect(()=>parse(q)).toThrow();
 }
});
test('magazine journey reading returns to the original scene and lens after reload',async({page})=>{
 await page.goto('/?view=discovery&release='+rich+'&scene=deep&lens=water&camera=39,21,5,0,0');
 const magazine=page.getByRole('complementary',{name:'مجلة الاكتشاف'});
 await expect(magazine.getByRole('button',{name:'ذاكرة الإنسان',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(magazine.getByLabel('عدسة معرفة المجلة')).toHaveValue('water');
 await magazine.getByRole('button',{name:'استكشف الرحلات الموضوعية'}).click();
 const network=page.getByRole('complementary',{name:'العلاقات والرحلات'});
 await expect(network.getByTestId('network-magazine-origin')).toBeVisible();
 await expect.poll(()=>new URL(page.url()).searchParams.get('network_from')).toBe('discovery');
 await expect.poll(()=>network.getByLabel('اختيار الرحلة').locator('option').count()).toBeGreaterThan(1);
 await expect(page.getByTestId('map')).toHaveAttribute('data-ready','true',{timeout:20000});
 await expect.poll(()=>new URL(page.url()).searchParams.get('camera')?.split(',').slice(0,2).join(',')).toBe('39,21');
 const camera=new URL(page.url()).searchParams.get('camera');
 await network.getByLabel('اختيار الرحلة').selectOption({index:1});
 await network.getByRole('button',{name:'قراءة مقال المحطة'}).click();
 const reader=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(reader.locator('.article-title')).toBeVisible();
 await expect.poll(()=>new URL(page.url()).searchParams.get('network_from')).toBe('discovery');
 await page.reload();await expect(reader.locator('.article-title')).toBeVisible();
 await reader.getByRole('button',{name:'العودة إلى الرحلة والعلاقات'}).click();
 await expect(network.getByTestId('network-magazine-origin')).toBeVisible();
 await network.getByRole('button',{name:'العودة إلى مشهد المجلة'}).click();
 await expect(magazine.getByRole('button',{name:'ذاكرة الإنسان',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(magazine.getByLabel('عدسة معرفة المجلة')).toHaveValue('water');
 await expect.poll(()=>new URL(page.url()).searchParams.get('view')).toBe('discovery');
 const url=new URL(page.url());
 expect(url.searchParams.get('release')).toBe(rich);
 expect(url.searchParams.get('scene')).toBe('deep');
 expect(url.searchParams.get('lens')).toBe('water');
 expect(url.searchParams.has('network_from')).toBe(false);
 // A journey must not automatically pan to its station when opened from a scene.
 expect(url.searchParams.get('camera')?.split(',').slice(0,3)).toEqual(camera?.split(',').slice(0,3));
});
