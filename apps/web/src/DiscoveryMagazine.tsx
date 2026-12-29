import {useEffect,useMemo,useState} from 'react';
import {get,type ArticleSummary,type Release} from './api';
import {eraLabels} from './legacyVisuals';
import {placeDefinitions} from './placeDefinitions';
import DiscoveryChronology,{timeWindows,calendarWindowBounds,type DiscoveryWindow} from './DiscoveryChronology';

// Editorial entry points only: no embedded article facts or historical geometry.
// All displayed titles, summaries and IDs come from the selected public release.
const questions:Record<string,string>={
 badr_local:'كيف تتصل جغرافية الواحة بذاكرة المكان؟',
 mustatils_landscape:'لماذا شيّد الإنسان منشآت حجرية قبل المدن؟',
 lakhmid_hira:'كيف التقت ثقافات البادية والمدن؟',
 himyar_aksum:'كيف ارتبطت ضفتا البحر الأحمر؟',
 early_arabic_writing:'كيف تطورت وسائل حفظ المعرفة بالكتابة؟',
 hajr_yamama:'كيف نقرأ أسماء المواضع والأقاليم عبر الزمن؟',
};
const preferred=Object.keys(questions);
export type DiscoveryScene='all'|'deep'|'ancient'|'islamic'|'states'|'modern';
const scenes:DiscoveryScene[]=['all','deep','ancient','islamic','states','modern'];
const PAGE=12;

// Interleave categories after the editorial selection; not a claim of importance.
function ordered(rows:ArticleSummary[]){
 const byId=new Map(rows.map(row=>[row.id,row]));
 const selected=preferred.flatMap(id=>byId.has(id)?[byId.get(id)!]:[]);
 const buckets=new Map<string,ArticleSummary[]>();
 for(const row of rows)if(!preferred.includes(row.id)){
   const bucket=buckets.get(row.category)??[];bucket.push(row);buckets.set(row.category,bucket);
 }
 const queues=[...buckets.values()];
 const rest:ArticleSummary[]=[];
 for(let i=0;queues.some(q=>i<q.length);i++)for(const q of queues)if(q[i])rest.push(q[i]);
 return [...selected,...rest];
}
type State={status:'loading'|'error'|'ready';rows:ArticleSummary[]};
export default function DiscoveryMagazine({release,releases,onRelease,scene,onScene,lens,onLens,window,onWindow,onYear,onPeriod,onJourneys,onArticle,onAtlas,onClose}:{release:string;onJourneys?:()=>void;releases:Release[];onRelease:(id:string)=>void;scene:DiscoveryScene;onScene:(scene:DiscoveryScene)=>void;lens:string;onLens:(lens:string)=>void;window:DiscoveryWindow;onWindow:(window:DiscoveryWindow)=>void;onYear:(year:number)=>void;onPeriod:(window:DiscoveryWindow)=>void;onArticle:(id:string)=>void;onAtlas:()=>void;onClose:()=>void}){
 const [state,setState]=useState<State>({status:'loading',rows:[]});
 const [retry,setRetry]=useState(0),[limit,setLimit]=useState(PAGE);
 useEffect(()=>{
   setState({status:'loading',rows:[]});
   if(!release||window)return;
   const c=new AbortController();
   get<{release_id:string;articles:ArticleSummary[]}>('/api/v1/articles',{release,era:'all'},c.signal).then(result=>{
     if(result.release_id!==release||!Array.isArray(result.articles))throw new Error('unexpected release');
     if(!c.signal.aborted)setState({status:'ready',rows:result.articles});
   }).catch(()=>{if(!c.signal.aborted)setState({status:'error',rows:[]});});
   return ()=>c.abort();
 },[release,retry,window]);
 useEffect(()=>{setLimit(PAGE);},[scene,lens,window]);
 // Same published category mapping as the H3 reference card; no extra read.
 const sceneRows=useMemo(()=>state.rows.filter(row=>scene==='all'||row.eras.includes(scene)),[state.rows,scene]);
 const rows=useMemo(()=>ordered(sceneRows.filter(row=>lens==='all'||(placeDefinitions.category_roots[row.category]??[]).includes(lens))),[sceneRows,lens]);
 const lensLabel=placeDefinitions.domains.find(d=>d.id===lens)?.label;
 return <aside className="discovery-magazine floating-panel" aria-label="مجلة الاكتشاف">
  <button className="panel-close" aria-label="إغلاق المجلة" onClick={onClose}>×</button>
  <h2 id="discovery-heading" tabIndex={-1}>مجلة الاكتشاف</h2>
  <label>إصدار المجلة <select value={release} onChange={e=>onRelease(e.target.value)}>{releases.map(row=><option key={row.release_id} value={row.release_id}>{row.is_current?'الإصدار الحالي':row.created_at.slice(0,10)} · {row.release_id.slice(0,8)}</option>)}</select></label>
  <p className="eyebrow">السعودية عبر الزمن، عبر القارات</p>
  <h3 className="discovery-lead">كم من المعرفة ينتظر أن تكتشفه؟</h3>
  <p>ابدأ بقصة أو موضوع، أو اختر مشهدًا من مشاهد المعرفة. لا تحتاج إلى البحث عن اسم.</p>
  <nav aria-label="مشاهد المجلة" className="discovery-scenes">{scenes.map(value=><button key={value} aria-pressed={!window&&scene===value} onClick={()=>onScene(value)}>{eraLabels[value]}</button>)}</nav>
  <p className="muted">المشاهد تصنيفات تحريرية، وليست فترات وقوع تاريخية دقيقة.</p>
  {!window&&<label>عدسة المعرفة في المشهد<select aria-label="عدسة معرفة المجلة" value={lens} onChange={e=>onLens(e.target.value)}><option value="all">جميع المجالات</option>{placeDefinitions.domains.map(d=><option key={d.id} value={d.id}>{d.label}</option>)}</select></label>}
  {window&&lens!=='all'&&<p className="muted">تبقى عدسة {lensLabel} محفوظة للمشاهد الموضوعية وبطاقة المكان؛ لا تصفّي الشواهد الزمنية هنا.</p>}
  <label className="discovery-time-control">استكشف الشواهد عبر الزمن<select aria-label="نافذة الاكتشاف الزمنية" value={window} onChange={e=>onWindow(e.target.value as DiscoveryWindow)}><option value="">المشاهد الموضوعية</option>{timeWindows.map(w=><option key={w.id} value={w.id}>{w.label}</option>)}</select></label>
  <button className="secondary" onClick={onAtlas}>اكتشف المكان على الأطلس</button>
  {onJourneys&&<button className="secondary" disabled={!release} onClick={onJourneys}>استكشف الرحلات الموضوعية</button>}
  {calendarWindowBounds(window)&&<button className="secondary" disabled={!release} onClick={()=>onPeriod(window)}>استكشف الفترة المختارة على الأطلس</button>}
  {window&&timeWindows.find(w=>w.id===window)?.scale==='deep'&&<p className="muted">الأعمار العميقة تبقى على مقياسها البحثي؛ لا تُحوّل هنا إلى سنوات تقويمية.</p>}
  {window?<DiscoveryChronology key={release} release={release} window={window} onArticle={onArticle} onYear={onYear}/>:<>
  {state.status==='loading'&&<p role="status">جارٍ استرجاع المعرفة المتاحة في الإصدار…</p>}
  {state.status==='error'&&<div role="alert"><p>تعذر تحميل مواد المجلة.</p><button onClick={()=>setRetry(v=>v+1)}>إعادة المحاولة</button></div>}
  {state.status==='ready'&&<>
    <p role="status" data-testid="magazine-topic-count">{rows.length} موضوعًا من المواد المسترجعة</p>
    {!rows.length&&<p>لا توجد مواد مطابقة في العينة المتاحة لهذا المشهد والعدسة؛ لا يعني ذلك غياب المعرفة.</p>}
    <div className="discovery-grid">{rows.slice(0,limit).map(row=><article key={row.id} data-testid={'discovery-'+row.id}>
      <p className="eyebrow">{row.category}</p>
      {questions[row.id]&&<h3>{questions[row.id]}</h3>}
      <h3 className="discovery-title">{row.title}</h3>
      <p>{row.summary}</p>
      <p className="muted" data-testid="magazine-discovery-reason">{questions[row.id]?'مدخل تحريري مختار':lens==='all'?'تنويع موضوعات المشهد':'تصنيف مرتبط بعدسة '+lensLabel}{scene!=='all'?' · '+eraLabels[scene]:''}{lens!=='all'&&questions[row.id]?' · '+lensLabel:''}</p>
      <button onClick={()=>onArticle(row.id)}>اكتشف المزيد<span className="discovery-sr">: {row.title}</span></button>
    </article>)}</div>
    {rows.length>limit&&<button onClick={()=>setLimit(v=>v+PAGE)}>اكتشف مواد أخرى</button>}
    {state.rows.length>=500&&<p className="muted">يعرض هذا المدخل حتى 500 مادة من الإصدار؛ ليس جردًا كاملًا.</p>}
  </>}
 </>}
 </aside>;
}
