import {useEffect,useState} from 'react';

import {parseHydroBASINSShard,supportedHydroBASINS,type Loaded} from './h3HydroBASINSValidation';

const num=(n:number,d=2)=>n.toLocaleString('ar',{maximumFractionDigits:d});
export default function H3HydroBASINSProfile({cell,resolution}:{cell:string;resolution:number}){
 const [attempt,setAttempt]=useState(0);
 const [state,setState]=useState<{key:string;status:'loading'|'missing'|'error'|'ready';data?:Loaded}|null>(null);
 const supported=supportedHydroBASINS(cell,resolution);
 const key=resolution+':'+cell+':'+attempt;
 const current=state?.key===key?state:null;
 useEffect(()=>{
   if(!attempt||!supported)return;
   const c=new AbortController(),prefix=cell.slice(0,6);
   setState({key,status:'loading'});
   fetch('/physical/h3-hydrobasins/v1/r'+resolution+'-'+prefix+'.json',{cache:'no-store',signal:c.signal}).then(async r=>{
     if(c.signal.aborted)return;
     if(r.status===403||r.status===404){setState({key,status:'missing'});return;}
     if(!r.ok)throw Error('unavailable');
     const d=await r.json();
     if(c.signal.aborted)return;
     const data=parseHydroBASINSShard(d,cell,resolution);
     setState(data?{key,status:'ready',data}:{key,status:'missing'});
   }).catch(()=>{if(!c.signal.aborted)setState({key,status:'error'});});
   return ()=>c.abort();
 },[attempt,cell,resolution,supported,key]);
 const p=current?.data?.profile;
 return <section aria-label="أحواض التصريف المرجعية" data-testid="h3-hydrobasins-profile">
 <h3>أحواض التصريف</h3>
 <p className="muted">HydroBASINS v1c، المستوى الخامس. انتماء مكاني مقدر، لا يثبت وجود المياه أو جريانها أو حالة تاريخية.</p>
 {!supported?<p>تتوفر القياسات عند H3-4 وH3-5 فقط.</p>:<>
 {!attempt&&<button className="secondary" onClick={()=>setAttempt(v=>v+1)}>استكشف أحواض التصريف</button>}
 {attempt>0&&(!current||current.status==='loading')&&<p role="status">جارٍ تحميل أحواض التصريف…</p>}
 {current?.status==='missing'&&<p>القياسات غير متاحة لهذه الخلية؛ لا يعني ذلك غياب الأحواض.</p>}
 {current?.status==='error'&&<><p role="alert">تعذر التحقق من قياسات الأحواض.</p><button className="secondary" onClick={()=>setAttempt(v=>v+1)}>إعادة المحاولة</button></>}
 {current?.status==='ready'&&p&&<div data-testid="h3-hydrobasins-measurements">
 <p>المساحة الممثلة بالعينات: {num(p.sampled_area_km2)} كم² · {num(p.sample_count,0)} عينة</p>
 <p>عينات مسندة: {num(p.assigned_samples,0)} · غير مسندة: {num(p.unassigned_samples,0)} · متداخلة: {num(p.ambiguous_samples,0)}</p>
 <p>مساحة غير مسندة: {num(p.unassigned_area_km2)} كم² · مساحة متداخلة: {num(p.ambiguous_area_km2)} كم²</p>
 {!p.basin_memberships.length&&<p>لا توجد عينات مسندة إلى حوض في هذا المصدر؛ لا يعني ذلك غياب الأحواض.</p>}
 <ul className="items">{[...p.basin_memberships].sort((a,b)=>b.sampled_area_km2-a.sampled_area_km2||a.basin_id.localeCompare(b.basin_id)).map(m=><li key={m.basin_id}><span>الحوض <bdi>{m.basin_id}</bdi></span><small>{num(m.sampled_area_km2)} كم² ({num(m.sampled_fraction*100)}٪ من مساحة العينات) · {num(m.sample_count,0)} عينة</small></li>)}</ul>
 <p className="muted">شبكة 0.025°؛ النسب من مساحة العينات داخل نافذة الدراسة، لا مساحة الخلية كاملة. لا تصنيف يابسة/بحر أو جريان دائم.</p>
 <a href="https://www.hydrosheds.org/products/hydrobasins" target="_blank" rel="noopener noreferrer">المصدر: HydroSHEDS — Lehner &amp; Grill (2013)</a>
 </div>}
 </>}
 </section>;
}
