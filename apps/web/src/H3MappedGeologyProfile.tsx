import {useEffect,useState} from 'react';
import {parseMappedGeologyShard,supportedMappedGeology,type Loaded} from './h3MappedGeologyValidation';
const num=(n:number,d=2)=>n.toLocaleString('ar',{maximumFractionDigits:d});
export default function H3MappedGeologyProfile({cell,resolution}:{cell:string;resolution:number}){
 const [attempt,setAttempt]=useState(0);
 const [state,setState]=useState<{key:string;status:'loading'|'missing'|'error'|'ready';data?:Loaded}|null>(null);
 const supported=supportedMappedGeology(cell,resolution),key=resolution+':'+cell+':'+attempt;
 const current=state?.key===key?state:null;
 useEffect(()=>{
  if(!attempt||!supported)return;
  const c=new AbortController();setState({key,status:'loading'});
  fetch('/physical/h3-mapped-geology/v1/r'+resolution+'-'+cell.slice(0,6)+'.json',{cache:'no-store',signal:c.signal}).then(async r=>{
   if(c.signal.aborted)return;
   if(r.status===403||r.status===404){setState({key,status:'missing'});return;}
   if(!r.ok)throw Error('unavailable');
   const value=await r.json();if(c.signal.aborted)return;
   const data=parseMappedGeologyShard(value,cell,resolution);setState(data?{key,status:'ready',data}:{key,status:'missing'});
  }).catch(()=>{if(!c.signal.aborted)setState({key,status:'error'});});
  return ()=>c.abort();
 },[attempt,cell,resolution,supported,key]);
 const data=current?.data,p=data?.profile;
 return <section aria-label="الوحدات الجيولوجية الممثلة خرائطيًا" data-testid="h3-mapped-geology-profile">
 <h3>الوحدات الجيولوجية وأعمارها العامة</h3>
 <p className="muted">USGS — رموز مفتاح الخريطة المصدرية GLG، لا تحديد لعمر صخر بعينه أو تركيب تفصيلي أو احتياطيات أو حالة تاريخية.</p>
 {!supported?<p>تتوفر القياسات عند H3-4 وH3-5 فقط.</p>:<>
 {!attempt&&<button className="secondary" onClick={()=>setAttempt(v=>v+1)}>استكشف الوحدات الجيولوجية</button>}
 {attempt>0&&(!current||current.status==='loading')&&<p role="status">جارٍ تحميل الوحدات الجيولوجية…</p>}
 {current?.status==='missing'&&<p>الطبقة المرجعية غير متاحة لهذه الخلية؛ لا يعني ذلك غياب التكوينات الجيولوجية.</p>}
 {current?.status==='error'&&<><p role="alert">تعذر التحقق من الوحدات الجيولوجية.</p><button className="secondary" onClick={()=>setAttempt(v=>v+1)}>إعادة المحاولة</button></>}
 {current?.status==='ready'&&data&&p&&<div data-testid="h3-mapped-geology-measurements">
 <p>المساحة الممثلة بالعينات: {num(p.sampled_area_km2)} كم² · {num(p.sample_count,0)} عينة</p>
 <p>عينات مسندة إلى وحدات: {num(p.rock_samples,0)}</p>
 <ul className="items">{[...p.code_memberships].sort((a,b)=>b.sampled_area_km2-a.sampled_area_km2||a.glg.localeCompare(b.glg)).map(m=><li key={m.glg}><span lang="en" dir="auto">{data.legend[m.glg]}</span><small dir="ltr">GLG: {m.glg}</small><small>{num(m.sampled_area_km2)} كم² ({num(m.sampled_fraction*100)}٪ من مساحة العينات) · {num(m.sample_count,0)} عينة</small></li>)}</ul>
 {!p.code_memberships.length&&<p>لا توجد عينات مسندة إلى وحدات جيولوجية في هذا المصدر؛ لا يثبت ذلك غيابها.</p>}
 <p>رمز H2O: {num(p.water_code_area_km2)} كم² · {num(p.water_code_samples,0)} عينة (ليس قياسًا للمياه الحالية).</p>
 <p>غير مسندة: {num(p.unassigned_area_km2)} كم² · {num(p.unassigned_samples,0)} عينة</p>
 <p>رمز غير معين: {num(p.unmapped_area_km2)} كم² · {num(p.unmapped_samples,0)} عينة</p>
 <p>تداخل رموز مختلفة: {num(p.ambiguous_area_km2)} كم² · {num(p.ambiguous_samples,0)} عينة</p>
 <p>تداخل الرمز نفسه (محسوب مرة واحدة): {num(p.same_code_overlap_samples,0)} عينة</p>
 <p className="muted">شبكة 0.025°؛ النسب من مساحة العينات داخل نافذة الدراسة. الأسماء والأعمار العامة كما وردت في المصدر، دون تحويل زمني عددي.</p>
 <a href="https://doi.org/10.3133/ofr97470B" target="_blank" rel="noopener noreferrer">المصدر: USGS — Pollastro, Karshbaum &amp; Viger (1999)</a> · <a href="https://doi.org/10.5066/P9GI9NS4" target="_blank" rel="noopener noreferrer">geo2bg</a>
 </div>}
 </>}
 </section>;
}
