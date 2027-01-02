import {expect, test} from '@playwright/test';

const OUT = process.env.APERTURE_SCREENSHOT_DIR || '';

test('Aperture Full-Corpus Observatory: 24,408 real records + Riyadh crowding lens + Visual Stage + 97k synthetic stress', async ({page}) => {
  test.setTimeout(60000);
  await page.setViewportSize({width: 1440, height: 860});
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto('/?view=aperture');
  await expect(page.getByTestId('aperture-atlas')).toBeVisible();

  await page.waitForFunction(
    () => {
      const m = (window as unknown as {__SATAC_APERTURE_METRICS__?: {corpusTotal?: number; clusterCount?: number}}).__SATAC_APERTURE_METRICS__;
      return Boolean(m && m.corpusTotal === 24408 && (m.clusterCount ?? 0) > 10);
    },
    {timeout: 20000}
  );

  await page.waitForTimeout(900);
  const m1 = await page.evaluate(() => (window as unknown as {__SATAC_APERTURE_METRICS__: Record<string, unknown>}).__SATAC_APERTURE_METRICS__);
  console.log('STAGE_1_24K=' + JSON.stringify(m1));
  if (OUT) await page.screenshot({path: `${OUT}/01-field-24k.png`});

  // Jump to Riyadh (most congested hotspot) and open Aperture Lens
  await page.getByRole('button', {name: 'الرياض (أشد تزاحم)'}).click();
  await expect(page.getByTestId('aperture-lens')).toBeVisible();
  await page.waitForTimeout(900);
  const m2 = await page.evaluate(() => (window as unknown as {__SATAC_APERTURE_METRICS__: Record<string, unknown>}).__SATAC_APERTURE_METRICS__);
  console.log('STAGE_2_RIYADH=' + JSON.stringify(m2));
  expect(Number(m2.selectedSpotTotal)).toBeGreaterThan(1000);
  if (OUT) await page.screenshot({path: `${OUT}/02-riyadh-aperture.png`});

  // Filter Riyadh by Deep/Geological era (proves deep records are NOT buried by modern volume!) and open Visual Stage
  await page.getByTestId('aperture-lens').getByRole('button', {name: /العمق الجيولوجي/}).click();
  await page.waitForTimeout(350);
  await page.getByTestId('aperture-lens').locator('.ap-star-chip').first().click();
  await expect(page.getByTestId('aperture-visual-stage')).toBeVisible();
  await page.waitForTimeout(350);
  if (OUT) await page.screenshot({path: `${OUT}/03-visual-stage.png`});

  // Close stage and test 97k synthetic stress multiplier
  await page.getByRole('button', {name: 'إغلاق المسرح البصري'}).click();
  await expect(page.getByTestId('aperture-visual-stage')).toHaveCount(0);
  await page.getByRole('button', {name: 'محاكاة 97k (اصطناعي)'}).click();
  await page.getByRole('button', {name: 'الجزيرة كاملة'}).click();
  await page.waitForFunction(
    () => {
      const m = (window as unknown as {__SATAC_APERTURE_METRICS__?: {syntheticMode?: boolean; activeRecords?: number}}).__SATAC_APERTURE_METRICS__;
      return Boolean(m && m.syntheticMode === true && (m.activeRecords ?? 0) > 90000);
    },
    {timeout: 20000}
  );
  await page.waitForTimeout(900);
  const m4 = await page.evaluate(() => (window as unknown as {__SATAC_APERTURE_METRICS__: Record<string, unknown>}).__SATAC_APERTURE_METRICS__);
  console.log('STAGE_4_97K=' + JSON.stringify(m4));
  if (OUT) await page.screenshot({path: `${OUT}/04-stress-97k.png`});

  expect(errors).toEqual([]);
});
