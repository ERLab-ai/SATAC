import {useEffect,useState} from 'react';
import {loadH3Place,loadH3Natural,type H3NaturalPoint,type H3Place} from './H3Display';
import {placeDefinitions} from './placeDefinitions';
import {eraLabels,thematicEras} from './legacyVisuals';
import H3DatedPoints from './H3DatedPoints';
import H3DatedExtents from './H3DatedExtents';
import H3DatedComparison from './H3DatedComparison';
import type {ComparisonTarget} from './discoveryContext';
import H3Neighborhood from './H3Neighborhood';
import type {H3Neighbor} from './H3Display';
import H3PhysicalProfile from './H3PhysicalProfile';
import H3WaterProfile from './H3WaterProfile';
import H3GradientProfile from './H3GradientProfile';
import H3GeologyProfile from './H3GeologyProfile';
import H3MappedGeologyProfile from './H3MappedGeologyProfile';
import H3ClimateProfile from './H3ClimateProfile';
function NaturalPoints({cell,release}:{cell:string;release:string}){
 const [points,setPoints]=useState<H3NaturalPoint[]>([]),[cursor,setCursor]=useState<string|null>(null);
 const [complete,setComplete]=useState(false),[started,setStarted]=useState(false),[loading,setLoading]=useState(false),[error,setError]=useState('');
 const [request,setRequest]=useState<{after:string|null;attempt:number}|null>(null);
 const [scanned,setScanned]=useState(0);
 useEffect(()=>{
   if(!request)return;
   const c=new AbortController();
   setLoading(true);setError('');
   loadH3Natural(cell,release,request.after,c.signal).then(page=>{
     if(c.signal.aborted)return;
     if(page.release_id!==release||page.cell_id!==cell||page.role!=='reference_point_only'||(!page.complete&&(!page.next_after||page.next_after===request.after)))throw Error('invalid page');
     setPoints(prev=>[...prev,...page.points]);setScanned(prev=>prev+page.scanned_source_points);
     setCursor(page.next_after);setComplete(page.complete);setStarted(true);
   }).catch(()=>{if(!c.signal.aborted)setError('تعذر تحميل المعالم الطبيعية.');}).finally(()=>{if(!c.signal.aborted)setLoading(false);});
   return ()=>c.abort();
 },[cell,release,request]);
 function next(){setLoading(true);setRequest(prev=>({after:cursor,attempt:(prev?.attempt??0)+1}));}
 return <section aria-label="المعالم الطبيعية من GeoNames" data-testid="h3-natural-features">
 <h3>المعالم الطبيعية والمائية</h3>
 <p className="muted">نقاط مرجعية من GeoNames، لا حدود للظواهر ولا إثبات لوجودها في سنة تاريخية. ترخيص CC BY 4.0.</p>
 {started&&<p role="status">{points.length} معلمًا في الخلية{complete?' · اكتمل الفحص':' · نتيجة جزئية'} (فُحص {scanned} مرشحًا مكانيًا)</p>}
 {error&&<p role="alert">{error}</p>}
 {complete&&!points.length&&<p>لا توجد نقاط من هذا المصدر في الإصدار المختار؛ لا يعني ذلك غياب المعرفة.</p>}
 <ul className="items">{points.map(p=><li key={p.version_id}><span lang={p.language} dir="auto">{p.name}</span><small>{p.scientific_note}</small><small dir="ltr">{p.location.map(n=>n.toFixed(4)).join(', ')}</small><a href={p.source_url} target="_blank" rel="noopener noreferrer">المصدر: GeoNames</a></li>)}</ul>
 {!complete&&<button className="secondary" disabled={loading} onClick={next}>{loading?'جارٍ الفحص…':error?'إعادة المحاولة':started?'متابعة فحص المعالم':'استكشف المعالم الطبيعية'}</button>}
 </section>;
}
export default function H3PlaceCard({cell,release,active,theme,onTheme,dated,timeLabel,asOf,from,to,certainty,lens,onLens,onArticle,onClose,onNavigate,comparisonTarget,onComparison,onJourneys}:{cell:string;onJourneys?:()=>void;release:string;active:boolean;theme:string;onTheme?:(s:string)=>void;dated:boolean;timeLabel?:string;asOf?:string;from?:string;to?:string;certainty:string;lens:string;onLens:(s:string)=>void;onArticle:(id:string)=>void;onClose:()=>void;onNavigate?:(target:H3Neighbor,fromResolution:number)=>void;comparisonTarget?:ComparisonTarget;onComparison?:(target:ComparisonTarget|undefined)=>void}){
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
 <p>{dated?(timeLabel||'زمن محدد')+' · لا تُسند المقالات الموضوعية تلقائيًا إلى الزمن المختار':eraLabels[theme]??theme}</p>
 {!dated&&onTheme&&<label>مشاهد المكان عبر العصور<select aria-label="مشهد المكان الموضوعي" value={theme} onChange={e=>onTheme(e.target.value)}>{thematicEras.map(v=><option key={v} value={v}>{eraLabels[v]}</option>)}</select></label>}
 <label>عدسة المعرفة<select aria-label="عدسة معرفة H3" value={lens} onChange={e=>onLens(e.target.value)}><option value="all">جميع المجالات</option>{placeDefinitions.domains.map(d=><option key={d.id} value={d.id}>{d.label}</option>)}</select></label>
 <p>معالم مرجعية داخل الخلية، لا إثبات للحضور التاريخي أو تصنيف اليابسة والبحر.</p>
 {active&&release&&onJourneys&&<section aria-label="رحلات الاكتشاف من المكان"><p className="muted">تابع الرحلات والإحالات التحريرية العامة دون تغيير موضعك وزمنك. لا يعني فتح الرحلات أن جميع محطاتها تنتمي إلى هذه الخلية.</p><button className="secondary" onClick={onJourneys}>استكشف الرحلات مع حفظ المكان</button></section>}
 {active&&release&&onNavigate&&<H3Neighborhood key={[cell,release,theme,dated].join(':')} cell={cell} release={release} theme={theme} dated={dated} lens={lens} onNavigate={onNavigate}/>}
 {dated&&active&&release&&(asOf!==undefined||from!==undefined&&to!==undefined)&&<>
 <H3DatedPoints key={[cell,release,asOf,from,to,certainty].join(':')} cell={cell} release={release} asOf={asOf} from={from} to={to} certainty={certainty} onArticle={onArticle} onCompare={onComparison?target=>onComparison({compare_cell:target}):undefined}/>
 <H3DatedExtents key={['extent',cell,release,asOf,from,to,certainty].join(':')} cell={cell} release={release} asOf={asOf} from={from} to={to} certainty={certainty}/>
 {onComparison&&<H3DatedComparison key={['comparison',cell,release,asOf,from,to,certainty].join(':')} cell={cell} release={release} asOf={asOf} from={from} to={to} certainty={certainty} target={comparisonTarget} onTarget={onComparison}/>}
 </>}
 {dated&&<><button className="secondary" aria-pressed={contextual} onClick={()=>setContext(v=>!v)}>{contextual?'إخفاء السياق المرجعي':from?'استكشف السياق المرجعي دون تغيير الفترة':'استكشف السياق المرجعي دون تغيير السنة'}</button>{contextual&&<p className="muted" data-testid="h3-context-note">المقالات التالية من جميع الحقب الموضوعية، للقراءة السياقية فقط. لا تثبت مطابقة الزمن المختار ولا تضيف معالم إلى الخريطة التاريخية.</p>}</>}
 {dated&&!contextual?<p>يمكن قراءة السياق المرجعي مع بقاء الزمن التاريخي المختار.</p>:!release?<p>لا يوجد إصدار متاح.</p>:error?<p role="alert">{error}</p>:!row?<p role="status">جارٍ تحميل القصص…</p>:<>
 <p>المستوى {row.resolution} · {row.area_km2.toLocaleString('ar',{maximumSignificantDigits:5})} كم² (مساحة H3 المرجعية)</p>
 <section aria-label="قصص المكان" data-testid="h3-discovery-topics">
 <h3>ماذا يمكنك أن تكتشف هنا؟</h3>
 <p className="muted">مواد تشير معالمها المرجعية إلى هذه الخلية؛ لا تعني وجود جميع موضوعاتها داخلها أو في سنة محددة.</p>
 {row.truncated&&<p role="status">نتيجة جزئية: فُحصت أول 500 مادة مطابقة للحقبة فقط.</p>}
 <p data-testid="h3-topic-count">{rows.length} موضوعًا مرجعيًا</p>
 {!rows.length&&<p>لا توجد نتائج مرجعية ضمن المواد المفحوصة. لا يعني ذلك غياب المعرفة أو الظواهر.</p>}
 <ul className="items">{rows.map(a=><li key={a.id}><button onClick={()=>onArticle(a.id)}>{a.title}<small>{a.category}</small></button><p className="discovery-place-summary">{a.summary}</p></li>)}</ul>
 </section>
 <h3>الأرض والبيئة · خصائص مرجعية</h3>
 <H3PhysicalProfile key={release+':'+cell} cell={cell} resolution={row.resolution}/>
 <H3GradientProfile key={release+':'+cell} cell={cell} resolution={row.resolution}/>
 <H3WaterProfile key={release+':'+cell} cell={cell} resolution={row.resolution}/>
 <H3GeologyProfile key={release+':'+cell} cell={cell} resolution={row.resolution}/>
 <H3MappedGeologyProfile key={release+':'+cell} cell={cell} resolution={row.resolution}/>
 <H3ClimateProfile key={release+':'+cell} cell={cell} resolution={row.resolution}/>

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
 <NaturalPoints key={release+':'+cell} cell={cell} release={release}/>
 </>}
 </aside>;
}
