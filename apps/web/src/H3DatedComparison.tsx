import {useEffect,useState,type FormEvent} from 'react';
import {loadH3Comparison,loadH3Neighborhood,type H3Comparison,type H3ComparisonPage,type H3Neighbor} from './H3Display';
import type {ComparisonTarget} from './discoveryContext';
import {NamedClaim} from './H3DatedPoints';
import {GridBusyError} from './api';
import {calendarWindowBounds,timeWindows,type DiscoveryWindow} from './DiscoveryChronology';
type Props={cell:string;release:string;asOf?:string;from?:string;to?:string;certainty:string;target?:ComparisonTarget;onTarget:(t:ComparisonTarget|undefined)=>void};
function label(value:string){const n=BigInt(value);return n<=0n?(1n-n).toString()+' ق.م':n.toString()+' م';}
function dateLabel(p:H3ComparisonPage){return p.as_of!==null?label(p.as_of):p.from!==null&&p.to!==null?label(p.from)+' – '+label(p.to):'';}
function Results({cell,release,asOf,from,to,certainty,target}:Props&{target:ComparisonTarget}){
 const [data,setData]=useState<H3Comparison|null>(null),[error,setError]=useState<'busy'|'other'|null>(null),[retry,setRetry]=useState(0);
 useEffect(()=>{
  const c=new AbortController();setData(null);setError(null);
  const primary={as_of:asOf,from,to,certainty};
  const second=target.compare_cell?primary:{as_of:target.compare_as_of,from:target.compare_from,to:target.compare_to,certainty};
  const extents=target.compare_kind==='extents';
  function valid(p:H3ComparisonPage,id:string,t:typeof primary){
   const model=extents?p.role==='dated_claim_reference_extent'&&p.geometry_model==='regional_spherical_intersection_v1'&&p.coverage==='supported_regional_lines_and_areas_only'&&Number.isInteger(p.unsupported_extents)&&p.unsupported_extents>=0:p.role==='dated_claim_location_point'&&p.coverage==='location_points_only';
   return model&&p.release_id===release&&p.cell_id===id&&p.as_of===(t.as_of??null)&&p.from===(t.from??null)&&p.to===(t.to??null)&&p.certainty===certainty&&p.local_presence_asserted===false&&p.complete===(p.next_after===null);
  }
  loadH3Comparison(cell,release,primary,target,c.signal).then(r=>{
   if(c.signal.aborted)return;
   if(r.release_id!==release||r.mode!==(target.compare_cell?'place':'time')||r.evidence_kind!==(extents?'extents':'points')||r.comparison_semantics!==(extents?'observed_extent_claim_versions_only':'observed_point_claim_versions_only')||r.historical_change_asserted!==false||r.local_presence_asserted!==false||!valid(r.left,cell,primary)||!valid(r.right,target.compare_cell??cell,second)||r.left.resolution!==r.right.resolution||r.complete!==(r.left.complete&&r.right.complete))throw Error('invalid comparison');
   setData(r);
  }).catch(e=>{if(!c.signal.aborted)setError(e instanceof GridBusyError?'busy':'other')});
  return ()=>c.abort();
 },[cell,release,asOf,from,to,certainty,target,retry]);
 if(error)return <div role="alert">{error==='busy'?'خدمة المقارنة المكانية مشغولة مؤقتًا. يمكنك إعادة المحاولة دون تغيير الإصدار أو الخلايا أو الزمن.':'تعذر إجراء المقارنة. تحقق من صلاحية الخلايا والزمن والإصدار؛ نموذج النطاقات إقليمي ولا يدعم جميع الخلايا.'} <button onClick={()=>setRetry(n=>n+1)}>إعادة المحاولة</button></div>;
 if(!data)return <p role="status">جارٍ استرجاع جانبي المقارنة…</p>;
 return <>
 <p role="status" data-testid="h3-comparison-status">{data.complete?'اكتمل فحص المرشحين في هذه الفئة':'مقارنة جزئية؛ لم تُفحص جميع المرشحات'} · {data.shared_observed_version_ids.length} نسخة سجل مشتركة بين النتائج المعروضة.</p>
 <p className="muted">الاشتراك هو تطابق معرف نسخة السجل، لا إثبات استمراره أو وحدة هوية الظاهرة. عدم التطابق ليس دليلًا على الغياب أو الزوال. الحد {data.candidate_limit_per_side} مرشحًا لكل جانب؛ لا تشمل المقارنة المقالات ولا تُقيد بعدسة المقالات.</p>
 <p data-testid="h3-comparison-kind">{data.evidence_kind==='extents'?'النطاقات والمسارات · نموذج تقاطع كروي إقليمي تجريبي':'شواهد المواضع النقطية فقط'}</p>
 {data.evidence_kind==='extents'&&<p className="muted">تطابق نسخة السجل لا يعني تطابق هندسته أو دوره في الجانبين. قد يقتصر التقاطع على الحد؛ لا يقيس المساحة أو طول المسار ولا يثبت السيادة أو الحضور. لا يشمل الهندسات خارج حدود النموذج.</p>}
 <div className="discovery-grid">{([['أ',data.left],['ب',data.right]] as const).map(([side,p])=><section key={side} aria-label={'جانب المقارنة '+side} data-testid={side==='أ'?'h3-comparison-left':'h3-comparison-right'}>
 <h4>الجانب {side} · {dateLabel(p)}</h4><small dir="ltr">{p.cell_id}</small>
 <p>{p.records.length} سجلًا مطابقًا من {p.scanned_candidates} مرشحًا{p.complete?' · انتهى الفحص':' · فحص جزئي'}</p>
 {p.role==='dated_claim_reference_extent'&&<p data-testid="h3-comparison-unsupported">هندسات مستبعدة خارج حدود النموذج: {p.unsupported_extents}</p>}
 {!p.records.length&&<p>لا توجد شواهد مطابقة في الجزء المفحوص من هذه الفئة.</p>}
 <ul className="items">{p.records.map(r=><li key={r.version_id} data-shared={data.shared_observed_version_ids.includes(r.version_id)?'true':'false'}>{data.shared_observed_version_ids.includes(r.version_id)&&<small>نسخة سجل مشتركة في الجانبين</small>}<ul><NamedClaim record={r} release={release} preferPointWitnessName={data.evidence_kind==='points'} time={{as_of:p.as_of??undefined,from:p.from??undefined,to:p.to??undefined,certainty:p.certainty}}/></ul></li>)}</ul>
 </section>)}</div>
 </>;
}
function Selector({cell,release,asOf,from,to,onTarget}:Props){
 const [kind,setKind]=useState<'points'|'extents'>('points');
 const [mode,setMode]=useState<'year'|'period'|'place'>('year'),[year,setYear]=useState(''),[era,setEra]=useState('CE'),[window,setWindow]=useState<DiscoveryWindow>(''),[neighbor,setNeighbor]=useState(''),[neighbors,setNeighbors]=useState<H3Neighbor[]>([]),[error,setError]=useState(''),[loading,setLoading]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{
  if(mode!=='place')return;
  const c=new AbortController();setLoading(true);setError('');setNeighbors([]);
  loadH3Neighborhood(cell,release,'all',false,c.signal).then(r=>{
   if(c.signal.aborted)return;
   if(r.release_id!==release||r.cell_id!==cell||r.reference_included!==false||r.local_presence_asserted!==false)throw Error('invalid neighbors');
   setNeighbors(r.cells.filter(x=>x.relation==='neighbor'&&x.resolution===r.resolution));
  }).catch(()=>{if(!c.signal.aborted)setError('تعذر تحميل الخلايا المجاورة.');}).finally(()=>{if(!c.signal.aborted)setLoading(false);});
  return ()=>c.abort();
 },[mode,cell,release,retry]);
 function submit(e:FormEvent){
  e.preventDefault();setError('');
  try{
   if(mode==='place'){if(!neighbors.some(n=>n.cell_id===neighbor))throw Error('اختر خلية مجاورة.');onTarget(kind==='extents'?{compare_cell:neighbor,compare_kind:'extents'}:{compare_cell:neighbor});return;}
   let t:ComparisonTarget;
   if(mode==='period'){const bounds=calendarWindowBounds(window);if(!bounds)throw Error('اختر فترة تقويمية.');t={compare_from:bounds.from,compare_to:bounds.to};}
   else{
    const s=year.trim().replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776));
    if(!/^[0-9]{1,31}$/.test(s)||BigInt(s)===0n)throw Error('أدخل سنة تاريخية صحيحة.');
    const n=era==='BCE'?1n-BigInt(s):BigInt(s);if(n>10n**30n||n<-(10n**30n))throw Error('السنة خارج نطاق التخزين.');
    t={compare_as_of:n.toString()};
   }
   if((asOf??from)===(t.compare_as_of??t.compare_from)&&(asOf??to)===(t.compare_as_of??t.compare_to))throw Error('اختر زمنًا مختلفًا.');
   onTarget(kind==='extents'?{...t,compare_kind:'extents'}:t);
  }catch(e){setError((e as Error).message);}
 }
 return <form onSubmit={submit}>
 <label>نوع الشواهد<select aria-label="نوع شواهد المقارنة" value={kind} onChange={e=>setKind(e.target.value as typeof kind)}><option value="points">المواضع النقطية</option><option value="extents">النطاقات والمسارات الإقليمية</option></select></label>
 {kind==='extents'&&<p className="muted">النموذج تجريبي للمستويات 4–15 ضمن النطاق الإقليمي المدعوم؛ لا يحول التقاطع إلى حضور تاريخي.</p>}
 <label>بعد المقارنة<select aria-label="بعد المقارنة" value={mode} onChange={e=>{setMode(e.target.value as typeof mode);setError('');}}><option value="year">المكان نفسه في سنة أخرى</option><option value="period">المكان نفسه في فترة أخرى</option><option value="place">خلية مجاورة في الزمن نفسه</option></select></label>
 {mode==='year'&&<><label>سنة المقارنة<input aria-label="سنة المقارنة" value={year} onChange={e=>setYear(e.target.value)} inputMode="numeric" maxLength={31}/></label><label>تقويم المقارنة<select aria-label="تقويم المقارنة" value={era} onChange={e=>setEra(e.target.value)}><option value="CE">ميلادي</option><option value="BCE">قبل الميلاد</option></select></label></>}
 {mode==='period'&&<label>فترة المقارنة<select aria-label="فترة المقارنة" value={window} onChange={e=>setWindow(e.target.value as DiscoveryWindow)}><option value="">اختر فترة</option>{timeWindows.filter(w=>w.scale!=='deep').map(w=><option key={w.id} value={w.id}>{w.label}</option>)}</select></label>}
 {mode==='place'&&<label>خلية المقارنة<select aria-label="خلية المقارنة" value={neighbor} onChange={e=>setNeighbor(e.target.value)} disabled={loading}><option value="">اختر خلية</option>{neighbors.map((n,i)=><option key={n.cell_id} value={n.cell_id}>{i+1} · {n.cell_id}</option>)}</select></label>}
 {error&&<p role="alert">{error}</p>}{mode==='place'&&error&&<button type="button" onClick={()=>setRetry(n=>n+1)}>إعادة تحميل الجوار</button>}
 <button disabled={loading}>قارن الشواهد المؤرخة</button>
 </form>;
}
export default function H3DatedComparison(props:Props){
 const [open,setOpen]=useState(false);
 return <section aria-label="مقارنة الشواهد المؤرخة" data-testid="h3-dated-comparison">
 <h3>قارن المكان عبر الزمن أو مع جواره</h3>
 <p>قارن نوعًا واحدًا من الشواهد العامة داخل الإصدار نفسه، دون استنتاج تحول تاريخي تلقائيًا.</p>
 {props.target?<><button className="secondary" onClick={()=>{props.onTarget(undefined);setOpen(true);}}>غيّر المقارنة</button><button className="secondary" onClick={()=>{props.onTarget(undefined);setOpen(false);}}>إغلاق المقارنة</button><Results key={JSON.stringify(props.target)} {...props} target={props.target}/></>:<><button className="secondary" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'إخفاء خيارات المقارنة':'استكشف المقارنة المؤرخة'}</button>{open&&<Selector {...props}/>}</>}
 </section>;
}
