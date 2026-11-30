import {test,expect} from '@playwright/test';

test('release-pinned reading links, contents and wide mode preserve the article',async({page,request})=>{
 const release='a3700000-0000-4000-8000-000000000001';
 const response=await request.get('/api/v1/articles/zub',{params:{release}});
 expect(response.ok()).toBeTruthy();
 const {article}=await response.json();
 await page.goto('/?release='+release+'&article=zub');
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(panel.locator('.article-title')).toHaveText(article.title);
 await expect(page.getByLabel('الإصدار المعرفي')).toHaveValue(release);
 await panel.getByRole('button',{name:'قراءة موسّعة',exact:true}).click();
 await expect(panel).toHaveClass(/wide-reader/);
 await expect(panel.getByLabel('البحث في المقالات')).toBeHidden();
 await panel.getByRole('navigation',{name:'فهرس المقال'}).getByRole('button',{name:article.sections[0].title,exact:true}).click();
 await expect(panel.locator('#reader-section-0')).toBeFocused();
 await panel.getByRole('button',{name:'مشاركة المقال',exact:true}).click();
 const url=new URL(await panel.getByLabel('رابط المقال').inputValue());
 expect(url.searchParams.get('article')).toBe('zub');
 expect(url.searchParams.get('release')).toBe(release);
 await panel.getByRole('button',{name:'العودة إلى الأطلس',exact:true}).click();
 await expect(panel).not.toHaveClass(/wide-reader/);
 await expect(panel.locator('.article-title')).toHaveText(article.title);
 await page.goto(url.href);
 await expect(panel.locator('.article-title')).toHaveText(article.title);
});

test('mobile wide reader remains inside viewport',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?release=a3700000-0000-4000-8000-000000000001&article=zub');
 const panel=page.getByRole('complementary',{name:'الموسوعة'});
 await panel.getByRole('button',{name:'قراءة موسّعة',exact:true}).click();
 const box=await panel.boundingBox();
 expect(box).not.toBeNull();
 expect(box!.x).toBeGreaterThanOrEqual(0);
 expect(box!.x+box!.width).toBeLessThanOrEqual(390);
 await panel.getByRole('navigation',{name:'فهرس المقال'}).getByRole('button',{name:'المراجع',exact:true}).click();
 await expect(panel.locator('#reader-references')).toBeFocused();
});
