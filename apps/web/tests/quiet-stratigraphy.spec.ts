import {expect,test} from '@playwright/test';

test('ADR-011 quiet reading, vertical stratigraphy, corridor echo, and researcher notebook',async({page})=>{
 await page.goto('/');
 await expect(page.getByRole('button',{name:'طبقات المكان'})).toBeVisible();

 // Enter Quiet Reading mode.
 await page.getByRole('button',{name:'طبقات المكان'}).click();
 const shell=page.getByTestId('quiet-stratigraphy');
 await expect(shell).toBeVisible();
 await expect(shell).toContainText('تصور بصري توضيحي · ليس وثيقة أثرية');

 // Cluttered toolbar and timeline are hidden in quiet mode.
 await expect(page.locator('main')).toHaveAttribute('data-quiet','true');
 await expect(page.locator('.toolbar')).toBeHidden();
 await expect(page.locator('.timeline')).toBeHidden();

 // Prologue -> first station (Hima).
 await expect(page.getByTestId('stratigraphy-prologue')).toBeVisible();
 await page.getByRole('button',{name:/ابدأ من بئر حِمى/}).click();
 await expect(page.getByTestId('station-hima')).toBeVisible();
 await expect(shell).toHaveAttribute('data-era-tone','caravan');

 // Vertical stratigraphy switching updates era tone and reveals stratum text.
 await page.getByRole('button',{name:/الصخور الرملية ورسوم الصيد/}).click();
 await expect(shell).toHaveAttribute('data-era-tone','deep');
 await expect(shell).toContainText('سياق جيولوجي عميق');

 // Corridor Echo opens and returns cleanly on Escape without closing Quiet Reading.
 await page.getByRole('button',{name:/ماذا يربط بين آبار حِمى وسوق الفاو/}).click();
 await expect(page.getByTestId('corridor-echo-view')).toBeVisible();
 await expect(page.getByTestId('corridor-echo-view')).toContainText('242 km');
 await page.keyboard.press('Escape');
 await expect(page.getByTestId('corridor-echo-view')).toBeHidden();
 await expect(page.getByTestId('station-hima')).toBeVisible();

 // Researcher's Notebook drawer: A/B/C comparison switcher, modern borders off by default, UNESCO links, Escape returns focus.
 const notebookBtn=page.getByRole('button',{name:'دفتر الباحث'});
 await notebookBtn.click();
 const notebook=page.getByTestId('researcher-notebook');
 await expect(notebook).toBeVisible();
 await expect(notebook.getByTestId('compare-case-switcher')).toBeVisible();
 const borderCheckbox=notebook.getByRole('checkbox');
 await expect(borderCheckbox).not.toBeChecked();
 await expect(notebook.locator('a[href="https://whc.unesco.org/en/list/1619/"]')).toBeVisible();
 await expect(notebook.locator('bdi[dir="ltr"]').first()).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(notebook).toBeHidden();
 await expect(notebookBtn).toBeFocused();

 // Reader-paced progression through all stations to Epilogue closure (no loop).
 await page.getByRole('button',{name:/التالي/}).click();
 await expect(page.getByTestId('station-faw')).toBeVisible();
 await page.getByRole('button',{name:/التالي/}).click();
 await expect(page.getByTestId('station-hegra')).toBeVisible();
 await page.getByRole('button',{name:/التالي/}).click();
 await expect(page.getByTestId('station-petra')).toBeVisible();
 await page.getByRole('button',{name:/إلى الخاتمة/}).click();
 await expect(page.getByTestId('stratigraphy-epilogue')).toBeVisible();
 await expect(page.getByRole('button',{name:/التالي|إلى الخاتمة/})).toBeDisabled();
});

test('ADR-011 Case C live encyclopedia hydration and graceful fallback',async({page})=>{
 await page.route('**/api/v1/articles/hima*',async route=>{
  await route.fulfill({
   status:200,
   contentType:'application/json',
   body:JSON.stringify({
    release_id:'test-release',
    article:{
     id:'hima',
     title:'منطقة حِمى الثقافية',
     subtitle:'آلاف النقوش على بوابة القوافل الجنوبية',
     category:'التراث العالمي',
     art:'rock',
     eras:['ancient'],
     location:[44.2,17.8],
     heritage_status:'موقع تراث عالمي — اليونسكو (2021)',
     summary:'نص حي مُستعاد من واجهة موسوعة SATAC يصف منطقة حِمى الثقافية.',
     sections:[{title:'النقوش والآبار',text:'تضم آباراً عذبة ونقوشاً صخرية متعددة الخطوط.'}],
     bibliography:[{id:'u1619',title:'UNESCO #1619',url:'https://whc.unesco.org/en/list/1619/'}],
     related:['faw']
    }
   })
  });
 });

 await page.goto('/?stratigraphy_case=c');
 await page.getByRole('button',{name:'طبقات المكان'}).click();
 await page.getByRole('button',{name:/ابدأ من بئر حِمى/}).click();
 const liveBox=page.getByTestId('live-encyclopedia-block');
 await expect(liveBox).toBeVisible();
 await expect(liveBox).toContainText('متصل بالموسوعة الحية');
 await expect(liveBox).toContainText('نص حي مُستعاد من واجهة موسوعة SATAC');

 // Next station (Faw) has no mocked API -> graceful local fallback.
 await page.getByRole('button',{name:/التالي/}).click();
 await expect(page.getByTestId('station-faw')).toBeVisible();
 await expect(page.getByTestId('live-encyclopedia-block')).toContainText('وضع احتياطي محلي');
});

test('stress: malformed or incomplete live encyclopedia payload does not crash UI',async({page})=>{
 const pageErrors:string[]=[];
 page.on('pageerror',err=>pageErrors.push(err.message));

 await page.route('**/api/v1/articles/hima*',async route=>{
  await route.fulfill({
   status:200,
   contentType:'application/json',
   body:JSON.stringify({
    release_id:'malformed-release',
    article:{
     id:'hima',
     summary:'ملخص ناقص فقط بدون أقسام صالحة',
     sections:null,
     bibliography:[{title:'مرجع نصي بلا رابط',url:null},'invalid-entry']
    }
   })
  });
 });

 await page.goto('/?stratigraphy_case=c');
 await page.getByRole('button',{name:'طبقات المكان'}).click();
 await page.getByRole('button',{name:/ابدأ من بئر حِمى/}).click();

 const liveBox=page.getByTestId('live-encyclopedia-block');
 await expect(liveBox).toBeVisible();
 await expect(liveBox).toContainText('متصل بالموسوعة الحية');
 await expect(liveBox).toContainText('ملخص ناقص فقط بدون أقسام صالحة');
 await expect(liveBox).toContainText('مرجع نصي بلا رابط');
 expect(pageErrors).toEqual([]);
});

test('stress: request race condition ignores stale slow station response',async({page})=>{
 await page.route('**/api/v1/articles/hima*',async route=>{
  await new Promise(resolve=>setTimeout(resolve,600));
  await route.fulfill({
   status:200,
   contentType:'application/json',
   body:JSON.stringify({
    release_id:'race-release',
    article:{
     id:'hima',
     summary:'نص قديم متأخر لحِمى يجب تجاهله',
     sections:[],
     bibliography:[]
    }
   })
  });
 });
 await page.route('**/api/v1/articles/faw*',async route=>{
  await route.fulfill({
   status:200,
   contentType:'application/json',
   body:JSON.stringify({
    release_id:'race-release',
    article:{
     id:'faw',
     summary:'نص حديث وسريع لقرية الفاو',
     sections:[],
     bibliography:[]
    }
   })
  });
 });

 await page.goto('/?stratigraphy_case=c');
 await page.getByRole('button',{name:'طبقات المكان'}).click();
 await page.getByRole('button',{name:/ابدأ من بئر حِمى/}).click();
 // Immediately move to Faw before slow Hima response settles.
 await page.getByRole('button',{name:/التالي/}).click();
 await expect(page.getByTestId('station-faw')).toBeVisible();

 const liveBox=page.getByTestId('live-encyclopedia-block');
 await expect(liveBox).toContainText('نص حديث وسريع لقرية الفاو');
 // Wait beyond the 600ms stale delay and confirm Hima response never overwrites Faw.
 await page.waitForTimeout(800);
 await expect(liveBox).toContainText('نص حديث وسريع لقرية الفاو');
 await expect(liveBox).not.toContainText('نص قديم متأخر لحِمى يجب تجاهله');
});

test('stress: researcher notebook traps Tab and Shift+Tab focus strictly inside dialog',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'طبقات المكان'}).click();
 const notebookBtn=page.getByRole('button',{name:'دفتر الباحث'});
 await notebookBtn.click();

 const notebook=page.getByTestId('researcher-notebook');
 await expect(notebook).toBeVisible();

 const isInsideNotebook=()=>page.evaluate(()=>{
  const dlg=document.querySelector('[data-testid="researcher-notebook"]');
  return Boolean(dlg&&document.activeElement&&dlg.contains(document.activeElement));
 });

 expect(await isInsideNotebook()).toBe(true);
 // Tab forward across all focusables and wrap around.
 for(let i=0;i<18;i++){
  await page.keyboard.press('Tab');
  expect(await isInsideNotebook()).toBe(true);
 }
 // Shift+Tab backward and wrap around without escaping.
 for(let i=0;i<18;i++){
  await page.keyboard.press('Shift+Tab');
  expect(await isInsideNotebook()).toBe(true);
 }

 await page.keyboard.press('Escape');
 await expect(notebook).toBeHidden();
 await expect(notebookBtn).toBeFocused();
});

test('stress: closing Quiet Reading cleans up all stratigraphy map pins and restores atlas chrome',async({page})=>{
 await page.goto('/');
 await expect(page.getByTestId('map')).toHaveAttribute('data-ready','true',{timeout:20000});

 await page.getByRole('button',{name:'طبقات المكان'}).click();
 await page.getByRole('button',{name:/ابدأ من بئر حِمى/}).click();

 await expect(page.locator('.stratigraphy-map-pin')).toHaveCount(4);
 await expect(page.locator('.stratigraphy-echo-pin')).toHaveCount(3);

 // Close Quiet Reading back to full Atlas.
 await page.getByRole('button',{name:/إغلاق القراءة الهادئة/}).click();
 await expect(page.getByTestId('quiet-stratigraphy')).toBeHidden();
 await expect(page.locator('.stratigraphy-map-pin')).toHaveCount(0);
 await expect(page.locator('.stratigraphy-echo-pin')).toHaveCount(0);
 await expect(page.locator('main')).toHaveAttribute('data-quiet','false');
 await expect(page.locator('.toolbar')).toBeVisible();
 await expect(page.locator('.timeline')).toBeVisible();
});
