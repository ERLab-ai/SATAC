import {expect, test} from '@playwright/test';

test('Illustrated Hex Atlas (بلاطات الزمن): temporal coherence, 3-state era logic, stratum auto-sync, and live SATAC hydration', async ({page}) => {
  test.setTimeout(90000);
  const consoleErrors: string[] = [];
  page.on('pageerror', (err) => consoleErrors.push(err.message));

  await page.route('**/api/v1/**', async (route) => {
    await route.fulfill({status: 503, contentType: 'application/json', body: '{}'});
  });

  await page.route('**/api/v1/releases*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        releases: [{release_id: 'rel-hex-001', created_at: '2026-12-25T10:00:00Z', is_current: true}],
        next_after: null
      })
    });
  });

  await page.route('**/api/v1/routes*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        release_id: 'rel-hex-001',
        nodes: [
          {id: 'hima', name: 'بئر حِمى'},
          {id: 'faw', name: 'قرية الفاو'}
        ],
        segments: [
          {
            id: 'seg-hima-faw',
            from_id: 'hima',
            to_id: 'faw',
            meters: 242000,
            coordinates: [
              [44.2, 17.8],
              [44.7, 18.8],
              [45.17, 19.77]
            ]
          }
        ]
      })
    });
  });

  await page.route('**/api/v1/articles/hegra*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        release_id: 'rel-hex-001',
        article: {
          id: 'hegra',
          title: 'الحِجر (مدائن صالح)',
          subtitle: 'العاصمة النبطية الجنوبية ومحطة سكة حديد الحجاز',
          category: 'التراث العالمي',
          art: 'tomb',
          eras: ['ancient', 'modern'],
          location: [37.9, 26.8],
          heritage_status: 'موقع تراث عالمي — اليونسكو (2008)',
          summary: 'نص حي من سجل SATAC يوثق تداخل الحاضرة النبطية ومحطة سكة حديد الحجاز في الحِجر.',
          sections: [{title: 'الواجهات والآبار', text: 'تضم أكثر من مئة واجهة نبطية وشبكة آبار عميقة.'}],
          bibliography: [{id: 'u1293', title: 'UNESCO World Heritage #1293', url: 'https://whc.unesco.org/en/list/1293/'}],
          related: ['petra', 'faw']
        },
        related_topics: [],
        related_from: []
      })
    });
  });

  await page.goto('/');

  const root = page.getByTestId('illustrated-hex-atlas');
  await expect(root).toBeVisible();
  await expect(root.locator('canvas.hx-canvas')).toBeVisible();

  // Switch through all 4 lenses in bottom-right dock
  for (const label of ['المياه والأودية', 'طرق القوافل', 'سكة ١٩٠٨', 'التضاريس']) {
    const tab = root.getByRole('tab', {name: label});
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
  }

  const openSiteViaExplorer = async (name: string) => {
    await root.getByTestId('hex-explorer-btn').click();
    const drawer = root.getByTestId('hex-explorer-drawer');
    await expect(drawer).toBeVisible();
    await drawer.getByRole('tab', {name: 'مواقع رئيسية'}).click();
    await drawer.getByTestId('hex-explorer-input').fill(name);
    await drawer.getByRole('listitem').filter({hasText: name}).first().click();
    await expect(drawer).toBeHidden();
  };

  // Navigate to Hegra via O(1) Unified Atlas Explorer and verify live SATAC hydration + strata
  await openSiteViaExplorer('الحِجر');
  const storyCard = root.getByTestId('hex-story-card');
  await expect(storyCard).toContainText('الحِجر: حيث يلتقي النحت النبطي بالحديد');

  const liveBox = root.getByTestId('hex-live-satac');
  await expect(liveBox).toBeVisible();
  await expect(liveBox).toContainText('نص حي من سجل SATAC');
  await expect(liveBox).toContainText('موقع تراث عالمي — اليونسكو (2008)');

  // Verify 3-state temporal logic: Prehistory -> Hegra is NOT yet founded (future)
  const eraRibbon = root.getByTestId('hex-era-ribbon');
  await expect(eraRibbon).toBeVisible();
  const prehistoricTab = eraRibbon.getByRole('tab', {name: /ما قبل التاريخ/});
  await prehistoricTab.click();
  await expect(prehistoricTab).toHaveAttribute('aria-selected', 'true');
  await expect(storyCard.getByTestId('hex-story-era-status')).toContainText('لم تنشأ الحاضرة بعد');

  // Verify anachronistic rail1908 layer is hidden in Prehistory; switching to Saudi States auto-activates rail1908 & Hejaz stratum
  await expect(root.getByRole('tab', {name: 'سكة ١٩٠٨'})).toHaveCount(0);
  await eraRibbon.getByRole('tab', {name: /الدولة السعودية والتوحيد/}).click();
  await expect(eraRibbon.getByRole('tab', {name: /الدولة السعودية والتوحيد/})).toHaveAttribute('aria-selected', 'true');
  await expect(root.getByRole('tab', {name: 'سكة ١٩٠٨'})).toHaveAttribute('aria-selected', 'true');
  await expect(storyCard.getByTestId('hex-story-era-status')).toContainText('نشطة في الدولة السعودية والتوحيد');
  await expect(storyCard.getByRole('tab', {name: /سكة الحجاز/})).toHaveAttribute('aria-selected', 'true');

  // Check Qaryat al-Faw in Saudi States -> accurately labeled as legacy monument from earlier era
  await openSiteViaExplorer('قرية الفاو');
  await expect(storyCard.getByTestId('hex-story-era-status')).toContainText('أثر قائم من حقبة أقدم');

  // Check Bir Hima in Prehistory -> accurately labeled as active & auto-syncs to 7,000-year stratum
  await openSiteViaExplorer('بئر حِمى');
  await prehistoricTab.click();
  await expect(storyCard.getByTestId('hex-story-era-status')).toContainText('نشطة في ما قبل التاريخ');
  await expect(storyCard.getByRole('tab', {name: /عمق ٧,٠٠٠ عام/})).toHaveAttribute('aria-selected', 'true');

  // Return to Hegra and verify corridor echo + card collapse/expand
  await openSiteViaExplorer('الحِجر');
  await storyCard.getByRole('button', {name: 'صدى درب الحج'}).click();
  await expect(storyCard.getByTestId('hex-echo-detail')).toContainText('درب الحج الشامي');

  await storyCard.getByRole('button', {name: 'طي بطاقة القصة'}).click();
  await expect(storyCard).toHaveClass(/collapsed/);
  await storyCard.getByRole('button', {name: /الحِجر/}).click();
  await expect(storyCard).not.toHaveClass(/collapsed/);

  // Semantic Zoom tier transitions (allow smooth camera lerp under headless software rendering)
  const zoomTier = root.getByTestId('hex-zoom-tier');
  await expect(zoomTier).toBeVisible();
  await zoomTier.getByRole('button', {name: 'تكبير دلالي: العمق المحلي'}).click();
  await expect(zoomTier).toContainText('العمق المحلي', {timeout: 15000});
  await zoomTier.getByRole('button', {name: 'تكبير دلالي: بانوراما الجزيرة'}).click();
  await expect(zoomTier).toContainText('بانوراما الجزيرة', {timeout: 15000});

  // Sources modal: opens, displays disclaimer + UNESCO links, closes cleanly on Escape
  const sourcesBtn = root.getByRole('button', {name: 'المصادر'});
  await sourcesBtn.click();
  const modal = root.getByTestId('hex-sources-modal');
  await expect(modal).toBeVisible();
  await expect(modal).toContainText('تصور بصري توضيحي · ليس وثيقة أثرية');
  await expect(modal.locator('a[href="https://whc.unesco.org/en/list/1293/"]').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();
  await expect(root).toBeVisible();

  // Exit cleanly to researcher / GIS atlas mode
  await root.getByRole('button', {name: 'وضع الباحث'}).click();
  await expect(root).toBeHidden();
  await expect(page.getByRole('button', {name: 'بلاطات الزمن'})).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

function buildSyntheticLivePayload(counts: {articles: number; historical: number; volcanoes: number; provinces: number}) {
  // Deterministic Halton-like spread inside Arabian Peninsula bounds (lat 16.5..30.2, lon 35.8..54.5)
  const pt = (idx: number, salt: number): [number, number] => {
    const a = ((idx * 37 + salt * 13) % 997) / 997;
    const b = ((idx * 53 + salt * 29) % 991) / 991;
    const lon = Number((36.2 + a * 17.5).toFixed(4));
    const lat = Number((16.8 + b * 13.0).toFixed(4));
    return [lon, lat];
  };
  const erasPool = [['deep'], ['ancient'], ['islamic'], ['modern'], ['ancient', 'islamic']];
  const articles = Array.from({length: counts.articles}, (_, i) => {
    const [lon, lat] = pt(i, 1);
    return {
      id: `syn-art-${i}`,
      title: `مقال معرفي ${i + 1}`,
      subtitle: 'سجل اختبار كثافة',
      category: 'الآثار والتاريخ',
      art: 'rock',
      eras: erasPool[i % erasPool.length],
      location: [lon, lat],
      summary: `ملخص اختباري للمقال رقم ${i + 1}.`,
      heritage_status: i % 10 === 0 ? 'تراث موثق' : undefined
    };
  });
  const entries = Array.from({length: counts.historical}, (_, i) => {
    const [lon, lat] = pt(i, 2);
    return {
      entity_id: `syn-dir-${i}`,
      collection: 'historical' as const,
      region_label: 'جزيرة العرب',
      record: {
        id: `DIR_${i}`,
        name: `موضع تاريخي ${i + 1}`,
        lon,
        lat,
        region: 'Jazirat al-Arab',
        kind: i % 3 === 0 ? 'towns' : 'waystations'
      },
      references: []
    };
  });
  const records = [
    ...Array.from({length: counts.provinces}, (_, i) => {
      const [lon, lat] = pt(i, 3);
      return {
        type: 'province' as const,
        reference: 'USGS',
        simplification_deg: 0.5,
        record: {
          id: i + 1,
          name: `إقليم جيولوجي ${i + 1}`,
          en: `Geo Province ${i + 1}`,
          kind: (i % 2 === 0 ? 'basin' : 'shield') as 'basin' | 'shield',
          ring: [],
          anchor: [lon, lat] as [number, number]
        }
      };
    }),
    ...Array.from({length: counts.volcanoes}, (_, i) => {
      const [lon, lat] = pt(i, 4);
      return {
        type: 'volcano' as const,
        record: {
          id: `v-${i + 1}`,
          name: `حرة بركانية ${i + 1}`,
          en: `Harrat ${i + 1}`,
          lon,
          lat,
          elevation: 1200 + (i % 6) * 120,
          period: (i % 2 === 0 ? 'holocene' : 'pleistocene') as 'holocene' | 'pleistocene',
          last: 'غير محدد',
          summary: 'حقل بركاني اختباري.'
        }
      };
    })
  ];
  return {articles, entries, geology: {release_id: 'rel-density-001', records, volcano_provinces: {}}};
}

test('Illustrated Hex Atlas: automatic local fallback when live API fails + knowledge layer toggles', async ({page}) => {
  const consoleErrors: string[] = [];
  page.on('pageerror', (err) => consoleErrors.push(err.message));

  await page.route('**/api/v1/**', async (route) => {
    await route.fulfill({status: 503, contentType: 'application/json', body: '{}'});
  });

  await page.route('**/api/v1/releases*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        releases: [{release_id: 'rel-offline-001', created_at: '2026-12-26T00:00:00Z', is_current: true}],
        next_after: null
      })
    });
  });
  // Force 503 on live knowledge endpoints so local fallback activates
  await page.route('**/api/v1/articles*', async (route) => route.fulfill({status: 503, body: '{}'}));
  await page.route('**/api/v1/directory*', async (route) => route.fulfill({status: 503, body: '{}'}));
  await page.route('**/api/v1/geology*', async (route) => route.fulfill({status: 503, body: '{}'}));
  await page.route('**/api/v1/routes*', async (route) => route.fulfill({status: 503, body: '{}'}));

  await page.goto('/');
  const root = page.getByTestId('illustrated-hex-atlas');
  await expect(root).toBeVisible();

  await expect(root).toHaveAttribute('data-source-mode', 'local');
  await root.getByRole('button', {name: 'المصادر'}).click();
  await expect(root.getByTestId('hex-source-mode')).toContainText('محلية');
  await page.keyboard.press('Escape');

  // Wait for metrics publication from render loop
  await page.waitForFunction(() => {
    const m = (window as unknown as {__SATAC_HEX_METRICS__?: {totalRecords: number; placedLabels: number}}).__SATAC_HEX_METRICS__;
    return Boolean(m && m.totalRecords >= 200 && m.placedLabels > 0);
  });

  const localMetrics = await page.evaluate(() => (window as unknown as {__SATAC_HEX_METRICS__: Record<string, unknown>}).__SATAC_HEX_METRICS__);
  expect(Number(localMetrics.totalRecords)).toBeGreaterThanOrEqual(230);
  expect(Number(localMetrics.labelOverlaps)).toBe(0);
  expect(Number(localMetrics.clusterCount)).toBeGreaterThan(0);

  // Toggle geology off and verify filteredRecords decreases
  const beforeFiltered = Number(localMetrics.filteredRecords);
  const kBar = root.getByTestId('hex-knowledge-bar');
  await kBar.getByRole('button', {name: /جيولوجيا/}).click();
  await page.waitForTimeout(300);
  const afterMetrics = await page.evaluate(() => (window as unknown as {__SATAC_HEX_METRICS__: Record<string, unknown>}).__SATAC_HEX_METRICS__);
  expect(Number(afterMetrics.filteredRecords)).toBeLessThan(beforeFiltered);
  expect(Number(afterMetrics.labelOverlaps)).toBe(0);
  expect(consoleErrors).toEqual([]);
});

test('Illustrated Hex Atlas: 3-tier density benchmark (50 / 240 / 620 live records) with hex clustering & zero label collisions', async ({page}) => {
  const tiers = [
    {name: 'tier-50', expected: 50, counts: {articles: 25, historical: 15, volcanoes: 5, provinces: 5}},
    {name: 'tier-240', expected: 240, counts: {articles: 60, historical: 140, volcanoes: 12, provinces: 28}},
    {name: 'tier-620', expected: 620, counts: {articles: 180, historical: 360, volcanoes: 20, provinces: 60}}
  ];

  const report: Array<Record<string, unknown>> = [];

  for (const tier of tiers) {
    const payload = buildSyntheticLivePayload(tier.counts);
    await page.unrouteAll({behavior: 'ignoreErrors'});

    await page.route('**/api/v1/releases*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          releases: [{release_id: `rel-${tier.name}`, created_at: '2026-12-26T00:00:00Z', is_current: true}],
          next_after: null
        })
      });
    });
    await page.route('**/api/v1/articles*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({release_id: `rel-${tier.name}`, articles: payload.articles})
      });
    });
    await page.route('**/api/v1/directory*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({entries: payload.entries, truncated: false})
      });
    });
    await page.route('**/api/v1/geology*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(payload.geology)
      });
    });
    await page.route('**/api/v1/routes*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({release_id: `rel-${tier.name}`, nodes: [], segments: []})
      });
    });

    await page.goto('/');
    const root = page.getByTestId('illustrated-hex-atlas');
    await expect(root).toBeVisible();

    await page.waitForFunction((exp) => {
      const m = (window as unknown as {__SATAC_HEX_METRICS__?: {totalRecords: number; sourceMode: string; placedLabels: number}}).__SATAC_HEX_METRICS__;
      return Boolean(m && m.totalRecords === exp && m.sourceMode === 'live' && m.placedLabels > 0);
    }, tier.expected);

    // Let ~15 frames settle for accurate frame timing at macro zoom
    await page.waitForTimeout(350);
    const macro = await page.evaluate(() => (window as unknown as {__SATAC_HEX_METRICS__: Record<string, unknown>}).__SATAC_HEX_METRICS__);

    expect(macro.sourceMode).toBe('live');
    expect(macro.totalRecords).toBe(tier.expected);
    expect(macro.labelOverlaps).toBe(0);
    expect(Number(macro.placedLabels)).toBeGreaterThan(0);
    expect(Number(macro.placedLabels)).toBeLessThanOrEqual(10);
    if (tier.expected >= 240) {
      expect(Number(macro.clusterCount)).toBeLessThan(tier.expected);
    }

    // Zoom into Detail tier to verify hex cluster splitting & zero collisions under zoom
    await root.getByTestId('hex-zoom-tier').getByRole('button', {name: 'تكبير دلالي: العمق المحلي'}).click();
    await page.waitForTimeout(650);
    const detail = await page.evaluate(() => (window as unknown as {__SATAC_HEX_METRICS__: Record<string, unknown>}).__SATAC_HEX_METRICS__);

    expect(detail.labelOverlaps).toBe(0);
    expect(Number(detail.clusterCount)).toBeGreaterThanOrEqual(Number(macro.clusterCount));

    report.push({
      tier: tier.name,
      records: macro.totalRecords,
      macroClusters: macro.clusterCount,
      detailClusters: detail.clusterCount,
      macroLabels: macro.placedLabels,
      detailLabels: detail.placedLabels,
      overlaps: Number(macro.labelOverlaps) + Number(detail.labelOverlaps),
      avgFrameMs: macro.avgFrameMs,
      p95FrameMs: macro.p95FrameMs
    });
  }

  console.log('DENSITY_BENCHMARK_JSON=' + JSON.stringify(report));
});

test('URL view routing: discovery, H3, article, and invalid context links bypass Hex Atlas shell immediately', async ({page}) => {
  await page.route(/\/api\/v1\//, async (route) => {
    await route.fulfill({status: 503, contentType: 'application/json', body: '{}'});
  });
  await page.route(/\/api\/v1\/releases/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        releases: [{release_id: 'rel-route-001', created_at: '2026-12-26T00:00:00Z', is_current: true}],
        next_after: null
      })
    });
  });

  // Invalid H3 discovery context must surface role="alert" directly in GIS shell (not hidden under Hex Atlas)
  await page.goto('/?view=h3&release=rel-route-001&cell=invalid');
  await expect(page.getByTestId('illustrated-hex-atlas')).toHaveCount(0);
  await expect(page.locator('#atlas-search').getByRole('alert')).toContainText('رابط سياق الاكتشاف غير صالح');

  // Discovery link mounts main-map at full viewport width immediately (no 400x300 hidden fallback)
  await page.goto('/?view=discovery&release=rel-route-001&scene=all');
  await expect(page.getByTestId('illustrated-hex-atlas')).toHaveCount(0);
  const mapWidth = await page.locator('section.main-map').evaluate((el) => el.getBoundingClientRect().width);
  expect(mapWidth).toBeGreaterThan(600);

  // Article deep link also opens GIS/reader shell directly
  await page.goto('/?release=rel-route-001&article=invalid..slug');
  await expect(page.getByTestId('illustrated-hex-atlas')).toHaveCount(0);
  await expect(page.locator('#atlas-search').getByRole('alert')).toContainText('رابط المقال غير صالح');
});

test('Illustrated Hex Atlas: retains transcontinental world articles without label overlaps', async ({page}) => {
  await page.route('**/api/v1/releases*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        releases: [{release_id: 'rel-world-001', created_at: '2026-12-29T00:00:00Z', is_current: true}],
        next_after: null
      })
    });
  });
  await page.route('**/api/v1/articles*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        release_id: 'rel-world-001',
        articles: [
          {
            id: 'riyadh_anchor',
            title: 'الرياض',
            subtitle: 'نجد',
            category: 'المدن التاريخية',
            art: 'fort',
            eras: ['modern'],
            location: [46.72, 24.69],
            summary: 'مرجع داخل الجزيرة العربية.'
          },
          {
            id: 'san_francisco_port',
            title: 'سان فرانسيسكو',
            subtitle: 'أمريكا الشمالية',
            category: 'الموانئ التاريخية',
            art: 'port',
            eras: ['modern'],
            location: [-122.4, 37.77],
            summary: 'سجل عابر للقارات في نصف الكرة الغربي.'
          },
          {
            id: 'malacca_strait',
            title: 'ملقا',
            subtitle: 'جنوب شرق آسيا',
            category: 'الموانئ التاريخية',
            art: 'port',
            eras: ['islamic'],
            location: [102.26, 2.19],
            summary: 'سجل عابر للقارات على طريق التوابل.'
          }
        ]
      })
    });
  });
  await page.route('**/api/v1/directory*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        entries: [
          {
            entity_id: 'world-dir-1',
            collection: 'historical',
            region_label: 'نجد',
            record: {id: 'DIR_W1', name: 'الدرعية', lon: 46.57, lat: 24.73, region: 'Najd', kind: 'towns'},
            references: []
          }
        ],
        truncated: false
      })
    });
  });
  await page.route('**/api/v1/geology*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        release_id: 'rel-world-001',
        records: [
          {
            type: 'volcano',
            record: {
              id: 'v-world-1',
              name: 'حرة رهط',
              en: 'Harrat Rahat',
              lon: 39.78,
              lat: 23.08,
              elevation: 1744,
              period: 'holocene',
              last: '1256 CE',
              summary: 'حقل بركاني.'
            }
          }
        ],
        volcano_provinces: {}
      })
    });
  });
  await page.route('**/api/v1/routes*', async (route) => {
    await route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({release_id: 'rel-world-001', nodes: [], segments: []})});
  });

  await page.goto('/');
  const root = page.getByTestId('illustrated-hex-atlas');
  await expect(root).toBeVisible();

  await page.waitForFunction(() => {
    const m = (window as unknown as {__SATAC_HEX_METRICS__?: {totalRecords: number; sourceMode: string; breakdown?: {article: number}}}).__SATAC_HEX_METRICS__;
    return Boolean(m && m.sourceMode === 'live' && m.totalRecords === 5 && m.breakdown?.article === 3);
  });

  const metrics = await page.evaluate(() => (window as unknown as {__SATAC_HEX_METRICS__: {totalRecords: number; clusterCount: number; labelOverlaps: number; breakdown: {article: number}}}).__SATAC_HEX_METRICS__);
  expect(metrics.totalRecords).toBe(5);
  expect(metrics.breakdown.article).toBe(3);
  expect(metrics.clusterCount).toBeGreaterThanOrEqual(4);
  expect(metrics.labelOverlaps).toBe(0);
});
