import {test,expect} from '@playwright/test';
import {containsReferenceAnchor,referenceTopics} from '../src/PlaceCard';
import type {ArticleSummary,CellMetric} from '../src/api';

test('reference anchor is an exact hex hit, not a nearest-cell guess',()=>{
 const cell:CellMetric={id:'583,145',c:583,t:145,radius:.72,area_km2:1900,water_km:0,province_ids:[]};
 const r=cell.radius*.36,x=cell.c*1.5*r-180,y=90-(cell.t+.5)*Math.sqrt(3)*r;
 const article:ArticleSummary={id:'fixture',title:'fixture',subtitle:'',summary:'',category:'الدولة السعودية',art:'fort',eras:['states'],location:[x,y]};
 expect(containsReferenceAnchor(cell,article.location)).toBe(true);
 expect(containsReferenceAnchor(cell,[x+r,y+r])).toBe(false);
 expect(containsReferenceAnchor(cell,null)).toBe(false);
 expect(referenceTopics([article],cell,'civilization','states')).toHaveLength(1);
 expect(referenceTopics([article],cell,'water','states')).toHaveLength(0);
 expect(referenceTopics([article],cell,'civilization','modern')).toHaveLength(0);
});

test('cell exploration uses published catalogue and returns to the same place and lens',async({page})=>{
 await page.goto('/?view=gis');
 await page.getByTestId('map').waitFor();
 await page.getByRole('button',{name:'التحليل',exact:true}).click();
 await expect(page.getByTestId('cell-count')).toHaveText('2480 خلية');
 await page.getByLabel('معرف الخلية').selectOption('583,145');
 const card=page.getByTestId('place-card');
 await expect(card).toBeVisible();
 await card.getByLabel('عدسة المعرفة').selectOption('civilization');
 const title='الرياض: إعادة التأسيس';
 await expect(card.getByRole('button',{name:title,exact:false})).toBeVisible();
 await card.getByRole('button',{name:title,exact:false}).click();
 const reader=page.getByRole('complementary',{name:'الموسوعة'});
 await expect(reader.getByRole('heading',{name:title,exact:true})).toBeVisible();
 await reader.getByRole('button',{name:'العودة إلى المكان',exact:true}).click();
 await expect(page.getByLabel('معرف الخلية')).toHaveValue('583,145');
 await expect(card.getByLabel('عدسة المعرفة')).toHaveValue('civilization');
 await expect(card.getByRole('button',{name:title,exact:false})).toBeVisible();
});
