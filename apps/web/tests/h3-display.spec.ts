import {test,expect} from '@playwright/test';
import {normalizeDisplayBounds} from '../src/H3Display';
test('wide world and wrapped extents stay within the geometry API domain',()=>{
 expect(normalizeDisplayBounds([-250,-90,250,90])).toEqual([-180,-90,180,90]);
 expect(normalizeDisplayBounds([170,-20,-170,20])).toEqual([170,-20,190,20]);
});

test('optional H3 reference overlay starts off and follows map extent',async({page})=>{
 await page.goto('/');
 await expect(page.getByTestId('map')).toHaveAttribute('data-ready','true',{timeout:20000});
 const toggle=page.getByRole('button',{name:'الشبكة متعددة المقاييس (تجريبية)',exact:true});
 if(!await toggle.isVisible())await page.getByRole('button',{name:'أدوات الخريطة',exact:true}).click();
 await expect(toggle).toHaveAttribute('aria-pressed','false');
 await expect(page.getByTestId('h3-legend')).toHaveCount(0);
 const response=page.waitForResponse(r=>r.url().includes('/api/v1/h3/viewport')&&r.status()===200);
 await toggle.click();
 const first=await (await response).json();
 expect(first.drawn_count).toBeGreaterThan(0);
 await expect(page.getByTestId('h3-legend')).toContainText('تغطية تجريبية غير مكتملة');
 const next=page.waitForResponse(r=>r.url().includes('/api/v1/h3/viewport')&&r.status()===200);
 await page.getByRole('button',{name:'العالم',exact:true}).click();
 await next;
 await expect(page.getByTestId('h3-legend')).toContainText('تغطية تجريبية غير مكتملة');
 await toggle.click();
 await expect(page.getByTestId('h3-legend')).toHaveCount(0);
});
