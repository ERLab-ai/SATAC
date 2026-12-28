import {test,expect} from '@playwright/test';
import type {EditorialNetwork} from '../src/api';
import {editorialPath} from '../src/editorialPath';

test('bounded editorial paths use only released nodes and preserve source direction',()=>{
 const node=(id:string,related:string[])=>({id,title:id,art:'port',location:[0,0] as [number,number],eras:['islamic'],related});
 const data:EditorialNetwork={release_id:'fixture',geometry_semantics:'editorial_connections_not_routes',
 articles:[node('a',['b','hidden']),node('b',['c']),node('c',['a','d']),node('d',[])],links:[],journeys:[]};
 expect(editorialPath(data,'a','d',1)).toBeNull();
 expect(editorialPath(data,'a','d',2)?.map(x=>x.to)).toEqual(['c','d']);
 expect(editorialPath(data,'a','d',2)?.[0]).toMatchObject({recordFrom:'c',recordTo:'a',from:'a',to:'c'});
 expect(editorialPath(data,'a','hidden')).toBeNull();
 expect(editorialPath(data,'a','a')).toBeNull();
 expect(editorialPath(data,'a','d',6)).toBeNull();
 const restricted={...data,articles:data.articles.filter(x=>x.id!=='c')};
 expect(editorialPath(restricted,'a','d')).toBeNull();
});

test('released maritime cross references support navigation beyond the Arabian Peninsula',async({page,request})=>{
 const release='a3700000-0000-4000-8000-000000000001';
 const response=await request.get('/api/v1/editorial-network',{params:{release}});
 expect(response.ok()).toBeTruthy();
 const data:EditorialNetwork=await response.json();
 expect(data.articles.find(a=>a.id==='darin_port')?.related).toContain('siraf_port');
 expect(editorialPath(data,'darin_port','quanzhou_port',3)).not.toBeNull();
 await page.goto('/?view=gis');
 await expect(page.getByTestId('map')).toHaveAttribute('data-ready','true',{timeout:20000});
 await page.getByLabel('الإصدار المعرفي').selectOption(release);
 await page.getByRole('button',{name:'العلاقات',exact:true}).click();
 const panel=page.getByRole('complementary',{name:'العلاقات والرحلات'});
 await expect(panel.getByLabel('من موضوع').locator('option[value="darin_port"]')).toHaveCount(1);
 await panel.getByLabel('من موضوع').selectOption('darin_port');
 await panel.getByLabel('إلى موضوع').selectOption('quanzhou_port');
 await expect(panel.getByTestId('editorial-path-count')).toBeVisible();
 await panel.getByRole('button',{name:'عرض سلسلة الموضوعات على الأطلس'}).click();
 await expect(page.getByTestId('editorial-legend')).toContainText('سلسلة إحالات تحريرية');
 await panel.getByLabel('إظهار العلاقات').uncheck();
 await panel.getByRole('button',{name:'إخفاء السلسلة'}).click();
 await expect(page.getByTestId('editorial-legend')).toHaveCount(0);
});
