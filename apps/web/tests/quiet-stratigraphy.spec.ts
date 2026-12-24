import {expect,test} from '@playwright/test';

test('ADR-011 quiet reading, vertical stratigraphy, corridor echo, camera padding, and researcher notebook',async({page})=>{
 await page.setViewportSize({width:1280,height:800});
 await page.goto('/');
 await expect(page.getByTestId('map')).toHaveAttribute('data-ready','true',{timeout:20000});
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

 // Prologue: single start button (no duplicate) and corridor echo pins hidden on map.
 await expect(page.getByTestId('stratigraphy-prologue')).toBeVisible();
 await expect(shell.getByRole('button',{name:/ابدأ/})).toHaveCount(1);
 await expect(page.locator('.stratigraphy-echo-pin')).toHaveCount(0);

 // Prologue -> first station (Hima).
 await page.getByRole('button',{name:/ابدأ من بئر حِمى/}).click();
 await expect(page.getByTestId('station-hima')).toBeVisible();
 await expect(shell).toHaveAttribute('data-era-tone','caravan');
 await expect(page.locator('.stratigraphy-echo-pin')).toHaveCount(3);

 // Desktop camera padding keeps active station pin in unobstructed left map area.
 const activePin=page.locator('.stratigraphy-map-pin.is-active');
 await expect(activePin).toBeVisible();
 const colBox=await page.locator('.quiet-reading-column').boundingBox();
 const pinBox=await activePin.boundingBox();
 expect(colBox).not.toBeNull();
 expect(pinBox).not.toBeNull();
 expect(pinBox!.x+pinBox!.width).toBeLessThanOrEqual(colBox!.x+12);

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

 // Researcher's Notebook drawer: modern borders off by default, UNESCO links, Escape returns focus.
 const notebookBtn=page.getByRole('button',{name:'دفتر الباحث'});
 await notebookBtn.click();
 const notebook=page.getByTestId('researcher-notebook');
 await expect(notebook).toBeVisible();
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

test('ADR-011 mobile camera padding keeps active station pin above reading sheet',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/');
 await expect(page.getByTestId('map')).toHaveAttribute('data-ready','true',{timeout:20000});
 await page.getByRole('button',{name:'طبقات المكان'}).click();
 await expect(page.locator('.stratigraphy-echo-pin')).toHaveCount(0);
 await page.getByRole('button',{name:/ابدأ من بئر حِمى/}).click();
 await expect(page.getByTestId('station-hima')).toBeVisible();

 const activePin=page.locator('.stratigraphy-map-pin.is-active');
 await expect(activePin).toBeVisible();
 const colBox=await page.locator('.quiet-reading-column').boundingBox();
 const pinBox=await activePin.boundingBox();
 expect(colBox).not.toBeNull();
 expect(pinBox).not.toBeNull();
 expect(pinBox!.y+pinBox!.height).toBeLessThanOrEqual(colBox!.y+12);
});
