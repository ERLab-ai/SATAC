import {useEffect,useState} from 'react';
import {loadH3Place,type H3Place} from './H3Display';
import {placeDefinitions} from './placeDefinitions';
import {eraLabels} from './legacyVisuals';
export default function H3PlaceCard({cell,release,active,theme,dated,lens,onLens,onArticle,onClose}:{cell:string;release:string;active:boolean;theme:string;dated:boolean;lens:string;onLens:(s:string)=>void;onArticle:(id:string)=>void;onClose:()=>void}){
 const [data,setData]=useState<{key:string;value:H3Place}|null>(null),[error,setError]=useState('');
 const [context,setContext]=useState(false);
 const contextual=dated&&context;
 const queryEra=contextual?'all':theme;
 const key=[cell,release,queryEra].join(':');
 useEffect(()=>{setContext(false);},[cell,release,dated]);
 useEffect(()=>{
   setData(null);setError('');
   if(!active||!release||(dated&&!contextual))return;
   const c=new AbortController();
   loadH3Place(cell,release,queryEra,c.signal).then(r=>{
     if(c.signal.aborted)return;
     if(r.release_id!==release||r.cell_id!==cell||r.article_role!=='reference_anchor_only'){setError('تعذر مطابقة سياق المكان.');return;}
     setData({key,value:r});
   }).catch(()=>{if(!c.signal.aborted)setError('تعذر تحميل معرفة المكان.');});
   return ()=>c.abort();
 },[active,cell,release,queryEra,dated,contextual,key]);
 const row=(!dated||contextual)&&data?.key===key?data.value:null;
 const rows=row?.articles.filter(a=>lens==='all'||(placeDefinitions.category_roots[a.category]??[]).includes(lens))??[];
 return <aside className="encyclopedia floating-panel" aria-label="بطاقة خلية H3" data-testid="h3-place-card">
 <button className="panel-close" aria-label="إغلاق بطاقة H3" onClick={onClose}>×</button>
 <h2>استكشف المكان</h2><p dir="ltr" data-testid="h3-cell-id">{cell}</p>
 <p>{dated?'سنة محددة · لا تُسند المقالات الموضوعية إلى سنة بعينها':eraLabels[theme]??theme}</p>
 <label>عدسة المعرفة<select aria-label="عدسة معرفة H3" value={lens} onChange={e=>onLens(e.target.value)}><option value="all">جميع المجالات</option>{placeDefinitions.domains.map(d=><option key={d.id} value={d.id}>{d.label}</option>)}</select></label>
 <p>معالم مرجعية داخل الخلية، لا إثبات للحضور التاريخي أو تصنيف اليابسة والبحر.</p>
 {dated&&<><button className="secondary" aria-pressed={contextual} onClick={()=>setContext(v=>!v)}>{contextual?'إخفاء السياق المرجعي':'استكشف السياق المرجعي دون تغيير السنة'}</button>{contextual&&<p className="muted" data-testid="h3-context-note">المقالات التالية من جميع الحقب الموضوعية، للقراءة السياقية فقط. لا تثبت مطابقة السنة المختارة ولا تضيف معالم إلى الخريطة التاريخية.</p>}</>}
 {dated&&!contextual?<p>يمكن قراءة السياق المرجعي مع بقاء السنة التاريخية المختارة.</p>:!release?<p>لا يوجد إصدار متاح.</p>:error?<p role="alert">{error}</p>:!row?<p role="status">جارٍ تحميل القصص…</p>:<>
 <p>المستوى {row.resolution} · {row.area_km2.toLocaleString('ar',{maximumSignificantDigits:5})} كم² (مساحة H3 المرجعية)</p>
 {row.truncated&&<p role="status">نتيجة جزئية: فُحصت أول 500 مادة مطابقة للحقبة فقط.</p>}
 <p data-testid="h3-topic-count">{rows.length} موضوعًا مرجعيًا</p>
 {!rows.length&&<p>لا توجد نتائج مرجعية ضمن المواد المفحوصة. لا يعني ذلك غياب المعرفة أو الظواهر.</p>}
 <ul className="items">{rows.map(a=><li key={a.id}><button onClick={()=>onArticle(a.id)}>{a.title}<small>{a.category}</small></button></li>)}</ul>
 <section aria-label="المعالم الجغرافية المرجعية" data-testid="h3-reference-points">
 <h3>معالم الخريطة الأخرى</h3>
 <p className="muted">سياق مكاني مستقل عن عدسة المقالات والحقبة؛ لا يثبت وجود المعلم في التاريخ المختار.</p>
 {row.reference_points_truncated&&<p role="status">نتائج مرجعية جزئية.</p>}
 {row.reference_points_role==='reference_point_only'&&<>
 <p>{row.reference_points?.length??0} معلمًا مرجعيًا</p>
 {Object.entries({modern_directory:'المدن والقرى',historical_directory:'المواضع التاريخية',volcano:'البراكين',geosite:'المعالم الطبيعية والجيولوجية'}).map(([kind,label])=>{
   const points=(row.reference_points??[]).filter(p=>p.kind===kind);
   return points.length>0&&<div key={kind}><h4>{label} ({points.length})</h4><ul className="items">{points.map(p=><li key={p.kind+':'+p.id}>{p.name}<small dir="ltr">{p.location.map(n=>n.toFixed(3)).join(', ')}</small></li>)}</ul></div>;
 })}
 </>}
 </section>
 </>}
 </aside>;
}
