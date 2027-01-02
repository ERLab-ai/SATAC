import {expect, test} from '@playwright/test';

const OUT = process.env.MORPH_SCREENSHOT_DIR || '';

test('Experience-First SATAC Atlas: Clean Map, Makkah Folio, Independent Stories (Elephant vs Winter/Summer), Standalone Zamzam Plate, and Opt-In Archive Lens', async ({
  page
}) => {
  test.setTimeout(60000);
  await page.setViewportSize({width: 1440, height: 860});
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto('/?view=morph');
  await expect(page.getByTestId('hex-morph-atlas')).toBeVisible();

  await page.waitForFunction(
    () => {
      const m = (window as unknown as {__SATAC_EXPERIENCE_METRICS__?: {corpusLoaded?: number}}).__SATAC_EXPERIENCE_METRICS__;
      return Boolean(m && (m.corpusLoaded ?? 0) === 24408);
    },
    {timeout: 20000}
  );
  await page.waitForTimeout(900);
  const m1 = await page.evaluate(() => (window as unknown as {__SATAC_EXPERIENCE_METRICS__: Record<string, unknown>}).__SATAC_EXPERIENCE_METRICS__);
  console.log('EXP_1_CLEAN_ATLAS=' + JSON.stringify(m1));
  if (OUT) await page.screenshot({path: `${OUT}/s1-clean-atlas.png`});

  // 2. Open Makkah Hub via search or direct story/hub click: use search to open Makkah Folio cleanly!
  const search = page.getByRole('searchbox');
  await search.fill('مكة المكرمة');
  await page.locator('.hm-search-drop button', {hasText: 'مكة المكرمة'}).first().click();
  await expect(page.getByTestId('hub-experience-folio')).toBeVisible();
  await page.waitForTimeout(900);
  const m2 = await page.evaluate(() => (window as unknown as {__SATAC_EXPERIENCE_METRICS__: Record<string, unknown>}).__SATAC_EXPERIENCE_METRICS__);
  console.log('EXP_2_MAKKAH_FOLIO=' + JSON.stringify(m2));
  expect(m2.selectedHubId).toBe('makkah');
  expect(Number(m2.hubArchiveTotal)).toBeGreaterThan(200);
  if (OUT) await page.screenshot({path: `${OUT}/s2-makkah-folio.png`});

  // 3. Enter self-contained Story 1: "أصحاب الفيل" ONLY (Sana'a -> Sarawat -> Taif -> Al-Mughammas -> Makkah!)
  await page.getByTestId('hub-experience-folio').getByRole('button', {name: /أصحاب الفيل/}).click();
  await expect(page.getByTestId('story-theatre-bar')).toBeVisible();
  await expect(page.getByTestId('hub-experience-folio')).toHaveCount(0);
  // Advance to Scene 4 (التوقف عند المُغَمَّس) so the full campaign arc across Sarawat is drawn!
  const nextBtn = page.getByTestId('story-theatre-bar').getByRole('button', {name: 'التالي'});
  await nextBtn.click();
  await page.waitForTimeout(220);
  await nextBtn.click();
  await page.waitForTimeout(220);
  await nextBtn.click();
  await page.waitForTimeout(1000);
  const m3 = await page.evaluate(() => (window as unknown as {__SATAC_EXPERIENCE_METRICS__: Record<string, unknown>}).__SATAC_EXPERIENCE_METRICS__);
  console.log('EXP_3_ELEPHANT_STORY=' + JSON.stringify(m3));
  expect(m3.activeStoryId).toBe('year_of_elephant');
  if (OUT) await page.screenshot({path: `${OUT}/s3-elephant-story.png`});

  // Return to Makkah Folio -> Enter completely SEPARATE Story 2: "رحلة الشتاء والصيف" (Dual Winter/Summer seasonal arcs!)
  await page.getByTestId('story-theatre-bar').getByRole('button', {name: /بلاطة مكة/}).click();
  await expect(page.getByTestId('hub-experience-folio')).toBeVisible();
  await page.getByTestId('hub-experience-folio').getByRole('button', {name: /رحلة الشتاء والصيف/}).click();
  await expect(page.getByTestId('story-theatre-bar')).toBeVisible();
  const nextWs = page.getByTestId('story-theatre-bar').getByRole('button', {name: 'التالي'});
  await nextWs.click();
  await page.waitForTimeout(220);
  await nextWs.click();
  await page.waitForTimeout(1050);
  const m4 = await page.evaluate(() => (window as unknown as {__SATAC_EXPERIENCE_METRICS__: Record<string, unknown>}).__SATAC_EXPERIENCE_METRICS__);
  console.log('EXP_4_WINTER_SUMMER=' + JSON.stringify(m4));
  expect(m4.activeStoryId).toBe('winter_summer_caravans');
  if (OUT) await page.screenshot({path: `${OUT}/s4-winter-summer-story.png`});

  // 5. Return to Makkah Folio -> Open standalone Landmark "بئر زمزم" (Intimate Hydrological Plate — NO fake story!)
  await page.getByTestId('story-theatre-bar').getByRole('button', {name: /بلاطة مكة/}).click();
  await expect(page.getByTestId('hub-experience-folio')).toBeVisible();
  await page.getByTestId('hub-experience-folio').getByRole('button', {name: /بئر زمزم/}).click();
  await expect(page.getByTestId('landmark-museum-plate')).toBeVisible();
  await page.waitForTimeout(850);
  const m5 = await page.evaluate(() => (window as unknown as {__SATAC_EXPERIENCE_METRICS__: Record<string, unknown>}).__SATAC_EXPERIENCE_METRICS__);
  console.log('EXP_5_ZAMZAM_PLATE=' + JSON.stringify(m5));
  expect(m5.activeLandmarkId).toBe('zamzam_landmark');
  if (OUT) await page.screenshot({path: `${OUT}/s5-zamzam-plate.png`});

  // 6. Toggle Opt-In Archive & Density Lens (Full 24,408 Corpus Sepia View cleanly behind ONE calm switch!)
  await page.getByRole('button', {name: /عدسة الكثافة والأرشيف/}).click();
  await page.waitForTimeout(950);
  const m6 = await page.evaluate(() => (window as unknown as {__SATAC_EXPERIENCE_METRICS__: Record<string, unknown>}).__SATAC_EXPERIENCE_METRICS__);
  console.log('EXP_6_ARCHIVE_LENS=' + JSON.stringify(m6));
  expect(m6.lens).toBe('archive');
  expect(Number(m6.archiveClusters)).toBeGreaterThan(20);
  if (OUT) await page.screenshot({path: `${OUT}/s6-archive-lens.png`});

  expect(errors).toEqual([]);
});
