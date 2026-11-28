import {test,expect} from '@playwright/test';

test('new encyclopedia: thematic browsing, sources, map anchors and related articles',async({page})=>{
 await page.goto('/');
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
