import {useEffect,useState} from 'react';
import {parseGeologyShard,supportedGeology,type Loaded} from './h3GeologyProfileValidation';
const num=(n:number,d=2)=>n.toLocaleString('ar',{maximumFractionDigits:d});
export default function H3GeologyProfile({cell,resolution}:{cell:string;resolution:number}){
 const [attempt,setAttempt]=useState(0);
 const [state,setState]=useState<{key:string;status:'loading'|'missing'|'error'|'ready';data?:Loaded}|null>(null);
 const supported=supportedGeology(cell,resolution),key=resolution+':'+cell+':'+attempt;
 const current=state?.key===key?state:null;
 useEffect(()=>{
   if(!attempt||!supported)return;
   const c=new AbortController();
   setState({key,status:'loading'});
   fetch('/physical/h3-geologic-provinces/v1/r'+resolution+'-'+cell.slice(0,6)+'.json',{cache:'no-store',signal:c.signal}).then(async r=>{
     if(c.signal.aborted)return;
     if(r.status===403||r.status===404){setState({key,status:'missing'});return;}
     if(!r.ok)throw Error('unavailable');
     const v=await r.json();if(c.signal.aborted)return;
     const data=parseGeologyShard(v,cell,resolution);
     setState(data?{key,status:'ready',data}:{key,status:'missing'});
   }).catch(()=>{if(!c.signal.aborted)setState({key,status:'error'});});
   return ()=>c.abort();
 },[attempt,cell,resolution,supported,key]);
 const data=current?.data,p=data?.profile;
 return <section aria-label="الأقاليم الجيولوجية المرجعية" data-testid="h3-geology-profile">
 <h3>الأقاليم الجيولوجية</h3>
 <p className="muted">USGS — أقاليم جيولوجية إقليمية تفسيرية، وليست أنواع الصخور أو أعمارها أو تقديرًا للاحتياطيات. لا تمثل سنة تاريخية.</p>
 {!supported?<p>تتوفر القياسات عند H3-4 وH3-5 فقط.</p>:<>
 {!attempt&&<button className="secondary" onClick={()=>setAttempt(v=>v+1)}>استكشف الأقاليم الجيولوجية</button>}
 {attempt>0&&(!current||current.status==='loading')&&<p role="status">جارٍ تحميل الأقاليم الجيولوجية…</p>}
 {current?.status==='missing'&&<p>الطبقة المرجعية غير متاحة لهذه الخلية؛ لا يعني ذلك غياب المعرفة الجيولوجية.</p>}
 {current?.status==='error'&&<><p role="alert">تعذر التحقق من القياسات الجيولوجية.</p><button className="secondary" onClick={()=>setAttempt(v=>v+1)}>إعادة المحاولة</button></>}
 {current?.status==='ready'&&data&&p&&<div data-testid="h3-geology-measurements">
 <p>المساحة الممثلة بالعينات: {num(p.sampled_area_km2)} كم² · {num(p.sample_count,0)} عينة</p>
 <p>عينات مسندة: {num(p.assigned_samples,0)} · غير مسندة: {num(p.unassigned_samples,0)} · متداخلة: {num(p.ambiguous_samples,0)}</p>
 <p>مساحة غير مسندة: {num(p.unassigned_area_km2)} كم² · مساحة متداخلة: {num(p.ambiguous_area_km2)} كم²</p>
 {!p.province_memberships.length&&<p>لم تقع مراكز العينات في أقاليم هذا المصدر؛ لا يدل ذلك على غياب التكوينات الجيولوجية.</p>}
 <ul className="items">{[...p.province_memberships].sort((a,b)=>b.sampled_area_km2-a.sampled_area_km2||a.source_object_id-b.source_object_id).map(m=><li key={m.source_object_id}><span lang="en" dir="auto">{data.provinces[String(m.source_object_id)].name}</span><small dir="ltr">OBJECTID: {m.source_object_id} · PNUM: {data.provinces[String(m.source_object_id)].pnum??'—'}</small><small>{num(m.sampled_area_km2)} كم² ({num(m.sampled_fraction*100)}٪ من مساحة العينات) · {num(m.sample_count,0)} عينة</small></li>)}</ul>
 <p className="muted">شبكة 0.025°؛ النسب من مساحة العينات داخل نافذة الدراسة، لا مساحة الخلية كاملة. أسماء ومعرفات السجلات كما وردت في المصدر المثبت.</p>
 <a href="https://doi.org/10.3133/ofr97470B" target="_blank" rel="noopener noreferrer">المصدر: USGS — Pollastro, Karshbaum &amp; Viger (1999)</a>
 </div>}
 </>}
 </section>;
}
