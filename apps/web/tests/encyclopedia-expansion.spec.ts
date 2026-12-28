import {test,expect} from '@playwright/test';

test('new encyclopedia: thematic browsing, sources, map anchors and related articles',async({page})=>{
 await page.goto('/?view=gis');
 const release=page.getByLabel('الإصدار المعرفي');
 await expect(release.locator('option[value="a1400000-0000-4000-8000-000000000001"]')).toHaveCount(1);
 await release.selectOption('a1400000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'الموسوعة',exact:true}).click();
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(page.getByTestId('article-count')).toHaveText('60 مقالات');
 await panel.getByLabel('المجال المعرفي').selectOption('الجيولوجيا');
 await expect(page.getByTestId('article-count')).toHaveText('3 مقالات');
 await expect(page.locator('.article-marker')).toHaveCount(3);
 await panel.getByRole('button',{name:/الدرع العربي: صخور القاعدة/}).click();
 await expect(panel.getByRole('heading',{name:'الدرع العربي: صخور القاعدة وذاكرة القارات'})).toBeVisible();
 await expect(panel.getByRole('heading',{name:'مراجع المقال'})).toBeVisible();
 await panel.getByRole('button',{name:'البحر الأحمر: انفصال الصفيحة العربية',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'البحر الأحمر: انفصال الصفيحة العربية'})).toBeVisible();
 await panel.getByRole('button',{name:'العودة إلى المقالات'}).click();
 await panel.getByLabel('المجال المعرفي').selectOption('');
 await panel.getByLabel('البحث في المقالات').fill('البحيرات');
 await panel.getByRole('button',{name:'بحث المقالات'}).click();
 await expect(panel.getByRole('button',{name:/الجزيرة العربية الخضراء/})).toBeVisible();
 await page.screenshot({path:'test-results/encyclopedia-expansion.png'});
});

test('second expansion: prehistoric topics and inbound reading links',async({page})=>{
 await page.goto('/?view=gis');
 const release=page.getByLabel('الإصدار المعرفي');
 await expect(release.locator('option[value="a1500000-0000-4000-8000-000000000001"]')).toHaveCount(1);
 await release.selectOption('a1500000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'الموسوعة',exact:true}).click();
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(page.getByTestId('article-count')).toHaveText('72 مقالات');
 await panel.getByLabel('المجال المعرفي').selectOption('ما قبل التاريخ');
 await expect(page.getByTestId('article-count')).toHaveText('2 مقالات');
 await panel.getByRole('button',{name:/الوسطى: شاهد بشري/}).click();
 await expect(panel.getByRole('heading',{name:'الوسطى: شاهد بشري من العصر الحجري القديم'})).toBeVisible();
 await panel.getByRole('button',{name:'الجزيرة العربية الخضراء: البحيرات والهجرات القديمة',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'اقرأ أيضًا',exact:true})).toBeVisible();
 await panel.getByRole('button',{name:'الوسطى: شاهد بشري من العصر الحجري القديم',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'الوسطى: شاهد بشري من العصر الحجري القديم'})).toBeVisible();
 await page.screenshot({path:'test-results/encyclopedia-prehistory.png'});
});

test('third expansion: ancient languages and connections to civilizations',async({page})=>{
 await page.goto('/?view=gis');
 const release=page.getByLabel('الإصدار المعرفي');
 await expect(release.locator('option[value="a1600000-0000-4000-8000-000000000001"]')).toHaveCount(1);
 await release.selectOption('a1600000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'الموسوعة',exact:true}).click();
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(page.getByTestId('article-count')).toHaveText('85 مقالات');
 await panel.getByLabel('المجال المعرفي').selectOption('اللغات والنقوش');
 await expect(page.getByTestId('article-count')).toHaveText('2 مقالات');
 await panel.getByRole('button',{name:/الكتابة الدادانية: أصوات الواحة/}).click();
 await expect(panel.getByRole('heading',{name:'الكتابة الدادانية: أصوات الواحة القديمة'})).toBeVisible();
 await panel.getByRole('button',{name:'دادان: الواحة التي أصبحت مركزًا حضريًا',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'دادان: الواحة التي أصبحت مركزًا حضريًا'})).toBeVisible();
 await panel.getByRole('button',{name:'لحيان: السلطة والمجتمع في شمال غرب الجزيرة',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'لحيان: السلطة والمجتمع في شمال غرب الجزيرة'})).toBeVisible();
 await page.screenshot({path:'test-results/encyclopedia-ancient-civilizations.png'});
});

test('fourth expansion: late antiquity and early Islamic society',async({page})=>{
 await page.goto('/?view=gis');
 const release=page.getByLabel('الإصدار المعرفي');
 await expect(release.locator('option[value="a1700000-0000-4000-8000-000000000001"]')).toHaveCount(1);
 await release.selectOption('a1700000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'الموسوعة',exact:true}).click();
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(page.getByTestId('article-count')).toHaveText('100 مقالات');
 await panel.getByLabel('المجال المعرفي').selectOption('المجتمعات');
 await expect(page.getByTestId('article-count')).toHaveText('3 مقالات');
 await panel.getByRole('button',{name:/يثرب: واحة الحجاز/}).click();
 await expect(panel.getByRole('heading',{name:'يثرب: واحة الحجاز قبل الهجرة'})).toBeVisible();
 await panel.getByRole('button',{name:'صحيفة المدينة: تنظيم المجتمع بعد الهجرة',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'صحيفة المدينة: تنظيم المجتمع بعد الهجرة'})).toBeVisible();
 await panel.getByRole('button',{name:'صلح الحديبية: التفاوض والتحول في الحجاز',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'صلح الحديبية: التفاوض والتحول في الحجاز'})).toBeVisible();
 await page.screenshot({path:'test-results/encyclopedia-early-islam.png'});
});

test('fifth expansion: scientific works and knowledge transmission',async({page})=>{
 await page.goto('/?view=gis');
 const release=page.getByLabel('الإصدار المعرفي');
 await expect(release.locator('option[value="a1800000-0000-4000-8000-000000000001"]')).toHaveCount(1);
 await release.selectOption('a1800000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'الموسوعة',exact:true}).click();
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(page.getByTestId('article-count')).toHaveText('116 مقالات');
 await panel.getByLabel('المجال المعرفي').selectOption('العلوم والمعارف');
 await expect(page.getByTestId('article-count')).toHaveText('7 مقالات');
 await panel.getByRole('button',{name:/الخوارزمي: الجبر والحساب/}).click();
 await expect(panel.getByRole('heading',{name:'الخوارزمي: الجبر والحساب والجغرافيا'})).toBeVisible();
 await panel.getByRole('button',{name:'الإدريسي ونزهة المشتاق: جغرافيا العالم في صقلية',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'الإدريسي ونزهة المشتاق: جغرافيا العالم في صقلية'})).toBeVisible();
 await panel.getByRole('button',{name:'ابن جبير: الحجاز في رحلة أندلسية',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'ابن جبير: الحجاز في رحلة أندلسية'})).toBeVisible();
 await page.screenshot({path:'test-results/encyclopedia-islamic-knowledge.png'});
});

test('sixth expansion: Najd history and eastern Arabia connections',async({page})=>{
 await page.goto('/?view=gis');
 const release=page.getByLabel('الإصدار المعرفي');
 await expect(release.locator('option[value="a1900000-0000-4000-8000-000000000001"]')).toHaveCount(1);
 await release.selectOption('a1900000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'الموسوعة',exact:true}).click();
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(page.getByTestId('article-count')).toHaveText('130 مقالات');
 await panel.getByLabel('البحث في المقالات').fill('مانع المريدي');
 await panel.getByRole('button',{name:'بحث المقالات'}).click();
 await panel.getByRole('button',{name:/تأسيس الدرعية سنة 1446م/}).click();
 await expect(panel.getByRole('heading',{name:'تأسيس الدرعية سنة 1446م: مانع المريدي ووادي حنيفة'})).toBeVisible();
 await panel.getByRole('button',{name:'بنو خالد والأحساء: السلطة المحلية قبيل العصر السعودي',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'بنو خالد والأحساء: السلطة المحلية قبيل العصر السعودي'})).toBeVisible();
 await panel.getByRole('button',{name:'الدول المحلية في الأحساء: العيونيون والعصفوريون والجبريون',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'الدول المحلية في الأحساء: العيونيون والعصفوريون والجبريون'})).toBeVisible();
 await page.screenshot({path:'test-results/encyclopedia-medieval-arabia.png'});
});

test('seventh expansion: Saudi state history and modern institutions',async({page})=>{
 await page.goto('/?view=gis');
 const release=page.getByLabel('الإصدار المعرفي');
 await expect(release.locator('option[value="a2000000-0000-4000-8000-000000000001"]')).toHaveCount(1);
 await release.selectOption('a2000000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'الموسوعة',exact:true}).click();
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(page.getByTestId('article-count')).toHaveText('148 مقالات');
 await panel.getByLabel('البحث في المقالات').fill('قصر سلوى');
 await panel.getByRole('button',{name:'بحث المقالات'}).click();
 await panel.getByRole('button',{name:/قصر سلوى: مقر الحكم/}).click();
 await expect(panel.getByRole('heading',{name:'قصر سلوى: مقر الحكم في الطريف'})).toBeVisible();
 await panel.getByRole('button',{name:'الدولة السعودية الأولى: التأسيس والتوسع',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'الدولة السعودية الأولى: التأسيس والتوسع'})).toBeVisible();
 await panel.getByRole('button',{name:'الدولة السعودية الثانية: الرياض مركزًا للحكم',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'الدولة السعودية الثانية: الرياض مركزًا للحكم'})).toBeVisible();
 await page.screenshot({path:'test-results/encyclopedia-saudi-state-history.png'});
});

test('eighth expansion: contemporary Saudi knowledge and infrastructure',async({page})=>{
 await page.goto('/?view=gis');
 const release=page.getByLabel('الإصدار المعرفي');
 await expect(release.locator('option[value="a2100000-0000-4000-8000-000000000001"]')).toHaveCount(1);
 await release.selectOption('a2100000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'الموسوعة',exact:true}).click();
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(page.getByTestId('article-count')).toHaveText('174 مقالات');
 await panel.getByLabel('البحث في المقالات').fill('الطاقة المتجددة');
 await panel.getByRole('button',{name:'بحث المقالات'}).click();
 await panel.getByRole('button',{name:/الطاقة المتجددة: سكاكا ودومة الجندل/}).click();
 await expect(panel.getByRole('heading',{name:'الطاقة المتجددة: سكاكا ودومة الجندل'})).toBeVisible();
 await panel.getByRole('button',{name:'الكهرباء في السعودية: من التوليد المحلي إلى الشبكات',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'الكهرباء في السعودية: من التوليد المحلي إلى الشبكات'})).toBeVisible();
 await panel.getByRole('button',{name:'تحلية المياه: من الكنداسة إلى شبكات الإمداد',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'تحلية المياه: من الكنداسة إلى شبكات الإمداد'})).toBeVisible();
 await page.screenshot({path:'test-results/encyclopedia-contemporary-saudi.png'});
});

test('ninth expansion: regional atlas beyond 200 articles',async({page})=>{
 await page.goto('/?view=gis');
 const release=page.getByLabel('الإصدار المعرفي');
 await expect(release.locator('option[value="a2200000-0000-4000-8000-000000000001"]')).toHaveCount(1);
 await release.selectOption('a2200000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'الموسوعة',exact:true}).click();
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(page.getByTestId('article-count')).toHaveText('201 مقالات');
 await panel.getByLabel('المجال المعرفي').selectOption('المناطق الإدارية');
 await expect(page.getByTestId('article-count')).toHaveText('13 مقالات');
 await panel.getByRole('button',{name:/منطقة القصيم: الواحات والزراعة والأسواق/}).click();
 await expect(panel.getByRole('heading',{name:'منطقة القصيم: الواحات والزراعة والأسواق'})).toBeVisible();
 await panel.getByRole('button',{name:'الرس: العمران والتبادل في جنوب القصيم',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'الرس: العمران والتبادل في جنوب القصيم'})).toBeVisible();
 await panel.getByRole('button',{name:'منطقة القصيم: الواحات والزراعة والأسواق',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'منطقة القصيم: الواحات والزراعة والأسواق'})).toBeVisible();
 await page.screenshot({path:'test-results/encyclopedia-regional-atlas.png'});
});

test('tenth expansion: explore protected landscapes and biodiversity',async({page})=>{
 await page.goto('/?view=gis');
 const release=page.getByLabel('الإصدار المعرفي');
 await expect(release.locator('option[value="a2300000-0000-4000-8000-000000000001"]')).toHaveCount(1);
 await release.selectOption('a2300000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'الموسوعة',exact:true}).click();
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(page.getByTestId('article-count')).toHaveText('220 مقالات');
 await panel.getByRole('button',{name:'استكشف المحميات على الأطلس'}).click();
 await expect(panel.getByLabel('المجال المعرفي')).toHaveValue('المحميات الطبيعية');
 await expect(page.getByTestId('article-count')).toHaveText('8 مقالات');
 await expect(panel.getByRole('checkbox',{name:'معالم الموسوعة'})).toBeChecked();
 await panel.getByRole('button',{name:/محمية جرف ريدة/}).click();
 await expect(panel.getByRole('heading',{name:'محمية جرف ريدة: غابات الضباب في عسير'})).toBeVisible();
 await panel.getByRole('button',{name:'غابات السروات: العرعر والعتم وتدرج الارتفاع',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'غابات السروات: العرعر والعتم وتدرج الارتفاع'})).toBeVisible();
 await page.screenshot({path:'test-results/encyclopedia-biodiversity.png'});
});

test('eleventh expansion: living heritage, crafts and architecture',async({page})=>{
 await page.goto('/?view=gis');
 const release=page.getByLabel('الإصدار المعرفي');
 await expect(release.locator('option[value="a2400000-0000-4000-8000-000000000001"]')).toHaveCount(1);
 await release.selectOption('a2400000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'الموسوعة',exact:true}).click();
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(page.getByTestId('article-count')).toHaveText('240 مقالات');
 await panel.getByRole('button',{name:'استكشف التراث الحي'}).click();
 await expect(panel.getByLabel('المجال المعرفي')).toHaveValue('التراث الحي');
 await expect(page.getByTestId('article-count')).toHaveText('10 مقالات');
 await expect(panel.getByRole('checkbox',{name:'معالم الموسوعة'})).toBeChecked();
 await panel.getByRole('button',{name:/القط العسيري: زخرفة داخلية/}).click();
 await expect(panel.getByRole('heading',{name:'القط العسيري: زخرفة داخلية ومعرفة نسائية'})).toBeVisible();
 await panel.getByRole('button',{name:'البيت النجدي التقليدي: الفناء والطين',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'البيت النجدي التقليدي: الفناء والطين'})).toBeVisible();
 await panel.getByRole('button',{name:'الأبواب التراثية: النجارة والنقوش المحلية',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'الأبواب التراثية: النجارة والنقوش المحلية'})).toBeVisible();
 await page.screenshot({path:'test-results/encyclopedia-cultural-heritage.png'});
});

test('twelfth expansion: geologic provinces and aquifers',async({page})=>{
 await page.goto('/?view=gis');
 const release=page.getByLabel('الإصدار المعرفي');
 await expect(release.locator('option[value="a2500000-0000-4000-8000-000000000001"]')).toHaveCount(1);
 await release.selectOption('a2500000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'الموسوعة',exact:true}).click();
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(page.getByTestId('article-count')).toHaveText('256 مقالات');
 await panel.getByRole('button',{name:'استكشف الأقاليم الجيولوجية'}).click();
 await expect(panel.getByLabel('المجال المعرفي')).toHaveValue('الأقاليم الجيولوجية');
 await expect(page.getByTestId('article-count')).toHaveText('6 مقالات');
 await panel.getByRole('button',{name:/حوض وادي السرحان: الجيولوجيا/}).click();
 await expect(panel.getByRole('heading',{name:'حوض وادي السرحان: الجيولوجيا تحت الواحات'})).toBeVisible();
 await panel.getByRole('button',{name:'خزان الساق الرملي: المياه في صخور الشمال',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'خزان الساق الرملي: المياه في صخور الشمال'})).toBeVisible();
 await panel.getByRole('button',{name:'خزانا البياض والوسيع: المياه في الطبقات الرسوبية',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'خزانا البياض والوسيع: المياه في الطبقات الرسوبية'})).toBeVisible();
});

test('thirteenth expansion: cross-continental ports and exchange',async({page})=>{
 await page.goto('/?view=gis');
 const release=page.getByLabel('الإصدار المعرفي');
 await expect(release.locator('option[value="a2600000-0000-4000-8000-000000000001"]')).toHaveCount(1);
 await release.selectOption('a2600000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'الموسوعة',exact:true}).click();
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(page.getByTestId('article-count')).toHaveText('271 مقالات');
 await panel.getByRole('button',{name:'استكشف الموانئ عبر القارات'}).click();
 await expect(panel.getByLabel('المجال المعرفي')).toHaveValue('الموانئ التاريخية');
 await expect(page.getByTestId('article-count')).toHaveText('10 مقالات');
 await expect(panel.getByRole('checkbox',{name:'معالم الموسوعة'})).toBeChecked();
 await panel.getByRole('button',{name:/دارين: مرفأ العطور/}).click();
 await expect(panel.getByRole('heading',{name:'دارين: مرفأ العطور واللؤلؤ'})).toBeVisible();
 await panel.getByRole('button',{name:'سيراف: ميناء الخليج وتجارة الخزف',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'سيراف: ميناء الخليج وتجارة الخزف'})).toBeVisible();
 await panel.getByRole('button',{name:'الخزف الصيني في غرب آسيا: شواهد انتقال التقنية',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'الخزف الصيني في غرب آسيا: شواهد انتقال التقنية'})).toBeVisible();
 await page.screenshot({path:'test-results/encyclopedia-cross-continental.png'});
});

test('fourteenth expansion: archaeology and cross-category map anchors',async({page})=>{
 await page.goto('/?view=gis');
 const release=page.getByLabel('الإصدار المعرفي');
 await expect(release.locator('option[value="a2700000-0000-4000-8000-000000000001"]')).toHaveCount(1);
 await release.selectOption('a2700000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'الموسوعة',exact:true}).click();
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(page.getByTestId('article-count')).toHaveText('301 مقالات');
 await panel.getByLabel('المجال المعرفي').selectOption('الآثار والاستيطان');
 await expect(page.getByTestId('article-count')).toHaveText('13 مقالات');
 await panel.getByRole('button',{name:/جرش الأثرية: عمران جنوب غرب الجزيرة/}).click();
 await expect(panel.getByRole('heading',{name:'جرش الأثرية: عمران جنوب غرب الجزيرة'})).toBeVisible();
 await panel.getByRole('button',{name:'عرض معلم المقال على الأطلس'}).click();
 await expect(panel.getByRole('checkbox',{name:'معالم الموسوعة'})).toBeChecked();
 await panel.getByRole('button',{name:/منطقة عسير: من السراة/}).click();
 await expect(panel.getByRole('heading',{name:/منطقة عسير: من السراة/})).toBeVisible();
 await expect(panel.getByLabel('المجال المعرفي')).toHaveValue('الآثار والاستيطان');
 await expect(page.locator('.article-marker').and(page.getByRole('button',{name:/مقال منطقة عسير: من السراة/}))).toHaveCount(1);
 await page.screenshot({path:'test-results/encyclopedia-heritage-connections.png'});
});

test('article visuals and focused map network use released article anchors',async({page})=>{
 await page.goto('/?view=gis');
 await page.getByLabel('الإصدار المعرفي').selectOption('a2700000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'الموسوعة',exact:true}).click();
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(page.getByTestId('article-count')).toHaveText('301 مقالات');
 await panel.getByLabel('البحث في المقالات').fill('خزان الساق الرملي');
 await panel.getByRole('button',{name:'بحث المقالات'}).click();
 await panel.getByRole('button',{name:/خزان الساق الرملي: المياه في صخور الشمال/}).click();
 await expect(panel.getByTestId('article-topic-visual')).toBeVisible();
 await expect(panel.getByRole('img',{name:'مقطع تعليمي لخزان رملي'})).toBeVisible();
 await expect(panel.getByTestId('article-artwork')).toBeVisible();
 await panel.getByRole('button',{name:'عرض شبكة المقال على الأطلس'}).click();
 await expect(panel.getByTestId('article-network-count')).toContainText('6 معالم');
 await expect(page.locator('.article-marker')).toHaveCount(6);
 await expect(page.locator('.article-marker').and(page.getByRole('button',{name:/مقال حوض وادي السرحان/}))).toHaveCount(1);
 await panel.getByRole('button',{name:'العودة إلى معالم التصنيف'}).click();
 await expect(panel.getByTestId('article-network-count')).toHaveCount(0);
 await page.screenshot({path:'test-results/encyclopedia-visual-reader.png'});
});

test('chronological reading filters milestones and opens their released articles',async({page})=>{
 await page.goto('/?view=gis');
 await page.getByLabel('الإصدار المعرفي').selectOption('a2700000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'الموسوعة',exact:true}).click();
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(panel.getByTestId('article-count')).toHaveText('301 مقالات');
 await panel.getByRole('button',{name:'استكشف الخط الزمني'}).click();
 await expect(panel.getByTestId('timeline-count')).toHaveText('70 محطة زمنية');
 await panel.getByLabel('الفترة الزمنية').selectOption('states');
 await panel.getByLabel('موضوع المحطة').selectOption('الدولة السعودية');
 await expect(panel.getByRole('button',{name:/1727م — تأسيس الدولة السعودية الأولى/})).toBeVisible();
 await expect(panel.getByRole('button',{name:/1932م — إعلان اسم المملكة/})).toHaveCount(0);
 await panel.getByRole('button',{name:/1727م — تأسيس الدولة السعودية الأولى/}).click();
 await expect(panel.getByRole('heading',{name:"الدولة السعودية الأولى: التأسيس والتوسع",exact:true})).toBeVisible();
 await expect(panel.getByRole('checkbox',{name:'معالم الموسوعة'})).toBeChecked();
 await panel.getByRole('button',{name:'العودة إلى الخط الزمني'}).click();
 await expect(panel.getByLabel('الفترة الزمنية')).toHaveValue('states');
 await panel.getByRole('button',{name:'عرض قائمة المقالات'}).click();
 await expect(panel.getByTestId('article-count')).toHaveText('301 مقالات');
});

test('deep chronology separates ages, calendar periods and uncertain dating',async({page})=>{
 await page.goto('/?view=gis');
 await page.getByLabel('الإصدار المعرفي').selectOption('a2700000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'الموسوعة',exact:true}).click();
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(panel.getByTestId('article-count')).toHaveText('301 مقالات');
 await panel.getByRole('button',{name:'استكشف الخط الزمني'}).click();
 await expect(panel.getByTestId('timeline-count')).toHaveText('70 محطة زمنية');
 await panel.getByRole('button',{name:'استكشف الفترات الممتدة'}).click();
 await expect(panel.getByTestId('period-count')).toHaveText('8 فترة أو تقدير زمني');
 await expect(panel.getByRole('button',{name:/نحو 30 مليون سنة مضت/})).toBeVisible();
 await panel.getByLabel('المقياس الزمني').selectOption('bce');
 await expect(panel.getByTestId('period-count')).toHaveText('5 فترة أو تقدير زمني');
 await panel.getByRole('button',{name:/تقدير تأسيس بلدة النطاة/}).click();
 await expect(panel.getByRole('heading',{name:"النطاة في خيبر: بلدة من العصر البرونزي",exact:true})).toBeVisible();
 await expect(panel.getByRole('checkbox',{name:'معالم الموسوعة'})).toBeChecked();
 await panel.getByRole('button',{name:'العودة إلى الخط الزمني'}).click();
 await expect(panel.getByLabel('المقياس الزمني')).toHaveValue('bce');
 await panel.getByLabel('المقياس الزمني').selectOption('ce');
 await expect(panel.getByTestId('period-count')).toHaveText('24 فترة أو تقدير زمني');
 await panel.getByRole('button',{name:'عرض المحطات السنوية'}).click();
 await expect(panel.getByTestId('timeline-count')).toHaveText('70 محطة زمنية');
});

test('deep history expansion extends the age scale and opens fossil articles',async({page})=>{
 await page.goto('/?view=gis');
 await page.getByLabel('الإصدار المعرفي').selectOption('a2800000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'الموسوعة',exact:true}).click();
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(panel.getByTestId('article-count')).toHaveText('316 مقالات');
 await panel.getByRole('button',{name:'استكشف الخط الزمني'}).click();
 await panel.getByRole('button',{name:'استكشف الفترات الممتدة'}).click();
 await expect(panel.getByTestId('period-count')).toHaveText('13 فترة أو تقدير زمني');
 await panel.getByRole('button',{name:/نحو 75 مليون سنة مضت/}).click();
 await expect(panel.getByRole('heading',{name:'ديناصورات السعودية: شواهد من العصر الطباشيري',exact:true})).toBeVisible();
 await panel.getByRole('button',{name:'العودة إلى الخط الزمني'}).click();
 await panel.getByLabel('المقياس الزمني').selectOption('bce');
 await expect(panel.getByTestId('period-count')).toHaveText('9 فترة أو تقدير زمني');
});

test('Bronze Age oasis water management and chronology',async({page})=>{
 await page.goto('/?view=gis');
 await page.getByLabel('الإصدار المعرفي').selectOption('a2900000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'الموسوعة',exact:true}).click();
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(panel.getByTestId('article-count')).toHaveText('330 مقالات');
 await panel.getByRole('button',{name:'استكشف الخط الزمني'}).click();
 await panel.getByRole('button',{name:'استكشف الفترات الممتدة'}).click();
 await panel.getByLabel('المقياس الزمني').selectOption('bce');
 await expect(panel.getByTestId('period-count')).toHaveText('17 فترة أو تقدير زمني');
 await panel.getByRole('button',{name:/منظومة حصاد المياه في قرية/}).click();
 await expect(panel.getByRole('heading',{name:'هندسة المياه في قرية: حصاد السيول في العصر البرونزي',exact:true})).toBeVisible();
 await panel.getByRole('button',{name:'أسوار خيبر: تحصين الواحة في العصر البرونزي',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'أسوار خيبر: تحصين الواحة في العصر البرونزي',exact:true})).toBeVisible();
});

test('ancient polities connect Arabia and neighboring civilizations',async({page})=>{
 await page.goto('/?view=gis');
 await page.getByLabel('الإصدار المعرفي').selectOption('a3000000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'الموسوعة',exact:true}).click();
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(panel.getByTestId('article-count')).toHaveText('351 مقالات');
 await panel.getByRole('button',{name:'استكشف الخط الزمني'}).click();
 await panel.getByRole('button',{name:'استكشف الفترات الممتدة'}).click();
 await panel.getByLabel('المقياس الزمني').selectOption('bce');
 await expect(panel.getByTestId('period-count')).toHaveText('21 فترة أو تقدير زمني');
 await panel.getByRole('button',{name:/شواهد ملكات العرب في النصوص الآشورية/}).click();
 await expect(panel.getByRole('heading',{name:'ملكات العرب في النصوص الآشورية',exact:true})).toBeVisible();
 await panel.getByRole('button',{name:'قيدار: التنظيم السياسي في شمال الجزيرة',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'قيدار: التنظيم السياسي في شمال الجزيرة',exact:true})).toBeVisible();
});

test('watersheds and coasts connect scientific topics',async({page})=>{
 await page.goto('/?view=gis');
 await page.getByLabel('الإصدار المعرفي').selectOption('a3200000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'الموسوعة',exact:true}).click();
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(panel.getByTestId('article-count')).toHaveText('376 مقالات');
 await panel.getByLabel('البحث في المقالات').fill('منصة الوجه الكربوناتية');
 await panel.getByRole('button',{name:'بحث المقالات'}).click();
 await panel.getByRole('button',{name:/بحيرة منصة الوجه الكربوناتية/}).click();
 await expect(panel.getByRole('heading',{name:'بحيرة منصة الوجه الكربوناتية',exact:true})).toBeVisible();
 await panel.getByRole('button',{name:'شيبارة: الستروماتوليت الحي في نطاق المد والجزر',exact:true}).click();
 await expect(panel.getByRole('heading',{name:'شيبارة: الستروماتوليت الحي في نطاق المد والجزر',exact:true})).toBeVisible();
});
