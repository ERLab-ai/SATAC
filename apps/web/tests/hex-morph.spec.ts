import {expect, test} from '@playwright/test';

const OUT = process.env.MORPH_SCREENSHOT_DIR || '';

test('Hex Morph Atlas (usaciv + Strata + GeoGlobeTales): 5 Morph phases on 24,408 real records', async ({page}) => {
  test.setTimeout(60000);
  await page.setViewportSize({width: 1440, height: 860});
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto('/?view=morph');
  await expect(page.getByTestId('hex-morph-atlas')).toBeVisible();

  await page.waitForFunction(
    () => {
      const m = (window as unknown as {__SATAC_MORPH_METRICS__?: {corpusTotal?: number; clusterCount?: number}}).__SATAC_MORPH_METRICS__;
      return Boolean(m && m.corpusTotal === 24408 && (m.clusterCount ?? 0) > 10);
    },
    {timeout: 20000}
  );
  await page.waitForTimeout(900);
  const m1 = await page.evaluate(() => (window as unknown as {__SATAC_MORPH_METRICS__: Record<string, unknown>}).__SATAC_MORPH_METRICS__);
  console.log('MORPH_1_GEO=' + JSON.stringify(m1));
  if (OUT) await page.screenshot({path: `${OUT}/m1-geography-24k.png`});

  // 2. Smooth Chromatic Yielding: Density Lens (terrain yields to warm sepia/parchment!)
  await page.getByRole('button', {name: /عدسة الكثافة/}).click();
  await page.waitForTimeout(650);
  const m2 = await page.evaluate(() => (window as unknown as {__SATAC_MORPH_METRICS__: Record<string, unknown>}).__SATAC_MORPH_METRICS__);
  console.log('MORPH_2_DENSITY=' + JSON.stringify(m2));
  if (OUT) await page.screenshot({path: `${OUT}/m2-density-yield.png`});

  // Return to Living Earth + Crack Riyadh (most crowded spot!) + Peel Modern stratum off!
  await page.getByRole('button', {name: /الأرض الحية/}).click();
  await page.getByRole('button', {name: 'الرياض (أشد تزاحم)'}).click();
  await expect(page.getByTestId('hex-peel-dock')).toBeVisible();
  await page.waitForTimeout(750);
  // Peel Modern stratum so deep/ancient/islamic/saudi-states surface clearly on the 7 cracked hexes!
  await page.getByTestId('hex-peel-dock').getByRole('button', {name: /المملكة المعاصرة/}).click();
  await page.waitForTimeout(550);
  const m3 = await page.evaluate(() => (window as unknown as {__SATAC_MORPH_METRICS__: Record<string, unknown>}).__SATAC_MORPH_METRICS__);
  console.log('MORPH_3_CRACK_PEEL=' + JSON.stringify(m3));
  expect(Number(m3.unpeeledTotal)).toBeLessThan(Number(m3.crackedTotal));
  if (OUT) await page.screenshot({path: `${OUT}/m3-riyadh-crack-peel.png`});

  // 4. Open In-Canvas Warm Parchment Cutaway (63% live hex map stays open!)
  await page.getByTestId('hex-peel-dock').locator('.hm-petal-btn').first().click();
  await expect(page.getByTestId('hex-morph-cutaway')).toBeVisible();
  await page.waitForTimeout(600);
  const m4 = await page.evaluate(() => (window as unknown as {__SATAC_MORPH_METRICS__: Record<string, unknown>}).__SATAC_MORPH_METRICS__);
  console.log('MORPH_4_CUTAWAY=' + JSON.stringify(m4));
  if (OUT) await page.screenshot({path: `${OUT}/m4-cutaway-morph.png`});

  // 5. Launch On-Map Dynamic GeoGlobeTales Story Morph (Cutaway folds away, 100% open map + story ribbon!)
  await page.getByTestId('hex-morph-cutaway').getByRole('button', {name: /شاهد قصة/}).click();
  await expect(page.getByTestId('hex-morph-story')).toBeVisible();
  await expect(page.getByTestId('hex-morph-cutaway')).toHaveCount(0);
  await page.waitForTimeout(900);
  // Advance to beat 4 (spatial hop across the Peninsula) so the sweeping golden trajectory is visible!
  const nextBtn = page.getByTestId('hex-morph-story').getByRole('button', {name: 'التالي'});
  await nextBtn.click();
  await page.waitForTimeout(250);
  await nextBtn.click();
  await page.waitForTimeout(250);
  await nextBtn.click();
  await page.waitForTimeout(1050);
  const m5 = await page.evaluate(() => (window as unknown as {__SATAC_MORPH_METRICS__: Record<string, unknown>}).__SATAC_MORPH_METRICS__);
  console.log('MORPH_5_STORY=' + JSON.stringify(m5));
  expect(Number(m5.storyBeats)).toBeGreaterThanOrEqual(4);
  if (OUT) await page.screenshot({path: `${OUT}/m5-onmap-story.png`});

  expect(errors).toEqual([]);
});
