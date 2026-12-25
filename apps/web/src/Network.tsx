import {useMemo} from 'react';
import type {EditorialPathSelection} from './discoveryContext';
import {editorialPath} from './editorialPath';
import type {EditorialNetwork} from './api';
import RockUnitComparison from './RockUnitComparison';
export default function Network({release,data,journey,step,onJourney,onStep,onArticle,links,onLinks,dated,onClose,error,onPath,selection,onSelection,originCell,onReturnToPlace,onReturnToMagazine}:{release:string;originCell?:string;onReturnToPlace?:()=>void;onReturnToMagazine?:()=>void;selection:EditorialPathSelection;onSelection:(s:EditorialPathSelection)=>void;data:EditorialNetwork|null;journey:number|null;step:number;onJourney:(id:number|null)=>void;onStep:(i:number)=>void;onArticle:(id:string)=>void;links:boolean;onLinks:(v:boolean)=>void;dated:boolean;onClose:()=>void;error:string;onPath:(ids:string[])=>void}){
 const active=data?.journeys.find(j=>j.ordinal===journey);
 const titles=new Map(data?.articles.map(a=>[a.id,a.title]));
 const {start,end,depth}=selection;
 const options=useMemo(()=>[...(data?.articles??[])].sort((a,b)=>a.title.localeCompare(b.title,'ar')),[data]);
 const path=useMemo(()=>data&&start&&end?editorialPath(data,start,end,depth):null,[data,start,end,depth]);


 return <aside className="encyclopedia floating-panel" aria-label="العلاقات والرحلات"><button className="panel-close" aria-label="إغلاق العلاقات" onClick={onClose}>×</button><h2>العلاقات والرحلات</h2>
 {originCell&&onReturnToPlace&&<section aria-label="مكان الانطلاق" data-testid="network-place-origin"><p>مكان الانطلاق محفوظ · <small dir="ltr">{originCell}</small></p><p className="muted">الرحلات عامة للإصدار وليست تصنيفًا لشواهد الخلية؛ لا تتحرك الخريطة تلقائيًا عند تغيير المحطة.</p><button className="secondary" onClick={onReturnToPlace}>العودة إلى مكان الانطلاق</button></section>}
 {onReturnToMagazine&&<section aria-label="مشهد الانطلاق" data-testid="network-magazine-origin"><p className="muted">مشهد المجلة وعدسة المعرفة محفوظان. الرحلات موضوعية من الإصدار، ولا تُصفّى تلقائيًا بمشهد المجلة أو عدستها؛ لا تتحرك الخريطة تلقائيًا عند تغيير المحطة.</p><button className="secondary" onClick={onReturnToMagazine}>العودة إلى مشهد المجلة</button></section>}
 <p className="muted">خطوط ترابط موضوعية ومحطات استكشاف، وليست مسارات سفر تاريخية أو قياسًا للمسافات.</p>
 {dated&&<p role="status">تُخفى الخطوط المرجعية عند تحديد سنة دقيقة.</p>}{error&&<p role="alert">{error}</p>}
 <label className="article-toggle"><input type="checkbox" checked={links} onChange={e=>onLinks(e.target.checked)}/> إظهار العلاقات</label>
 <h3>العلاقات الحضارية</h3><p data-testid="link-count">{data?.links.length??0} علاقة</p>
 <ul className="items">{data?.links.map(l=><li key={l.ordinal}><strong>{l.record[2]}</strong>{l.record[3]&&<small>{l.record[3]}</small>}<div className="network-endpoints">{[l.record[0],l.record[1]].map(id=><button key={id} onClick={()=>onArticle(id)}>{titles.get(id)??id}</button>)}</div></li>)}</ul>
 <section aria-label="استكشاف شبكة الموضوعات">
 <h3>استكشف الاتصال عبر الموضوعات</h3>
 <p className="muted">ابحث عن سلسلة إحالات تحريرية منشورة بين موضوعين. ليست سلسلة سببية أو مسارًا تاريخيًا موثقًا؛ تُقرأ أدلة كل موضوع على حدة.</p>
 <label>من موضوع<select aria-label="من موضوع" value={start} onChange={e=>{onSelection({...selection,start:e.target.value});}}><option value="">اختر موضوعًا</option>{options.map(a=><option key={a.id} value={a.id}>{a.title}</option>)}</select></label>
 <label>إلى موضوع<select aria-label="إلى موضوع" value={end} onChange={e=>{onSelection({...selection,end:e.target.value});}}><option value="">اختر موضوعًا</option>{options.map(a=><option key={a.id} value={a.id}>{a.title}</option>)}</select></label>
 <label>عدد الروابط الأقصى<select aria-label="عدد الروابط الأقصى" value={depth} onChange={e=>{onSelection({...selection,depth:Number(e.target.value)});}}>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n}</option>)}</select></label>
 {start&&end&&(start===end?<p>اختر موضوعين مختلفين.</p>:path?<><p data-testid="editorial-path-count">{path.length} روابط تحريرية</p>
 <ol className="items"><li><button onClick={()=>onArticle(start)}>{titles.get(start)}</button></li>{path.map((s,i)=><li key={i}><small>{s.label} · {titles.get(s.recordFrom)} إلى {titles.get(s.recordTo)} (الإحالة الأصلية)</small><button onClick={()=>onArticle(s.to)}>{titles.get(s.to)}</button></li>)}</ol>
 <button disabled={dated} onClick={()=>onPath([start,...path.map(s=>s.to)])}>عرض سلسلة الموضوعات على الأطلس</button><button className="secondary" onClick={()=>onPath([])}>إخفاء السلسلة</button></>:<p>لا توجد سلسلة ضمن الحد المختار والموضوعات المتاحة. لا يعني ذلك غياب العلاقة التاريخية.</p>)}
 </section>
 <h3>الرحلات الموضوعية</h3><p data-testid="journey-count">{data?.journeys.length??0} رحلات</p>
 <label>اختيار الرحلة<select aria-label="اختيار الرحلة" value={journey??''} onChange={e=>onJourney(e.target.value===''?null:Number(e.target.value))}><option value="">اختر رحلة</option>{data?.journeys.map(j=><option key={j.ordinal} value={j.ordinal}>{j.record.title}</option>)}</select></label>
 {active&&step>=0&&step<active.record.ids.length&&<section><h3>{active.record.title}</h3><p>{active.record.subtitle}</p><p className="muted">ترتيب تحريري للاستكشاف؛ لا يفيد تسلسلًا تاريخيًا أو علاقة سببية. {dated?'يظل الزمن المختار محفوظًا، ولا تعرض معالم المحطات عليه.':''}</p><p data-testid="journey-progress">المحطة {step+1} من {active.record.ids.length}</p>
 <div className="network-endpoints"><button disabled={step===0} onClick={()=>onStep(step-1)}>المحطة السابقة</button><button disabled={step===active.record.ids.length-1} onClick={()=>onStep(step+1)}>المحطة التالية</button></div>
 <ol>{active.record.ids.map((id,i)=><li key={i}><button aria-pressed={step===i} onClick={()=>onStep(i)}>{titles.get(id)??id}</button></li>)}</ol>
 <button onClick={()=>onArticle(active.record.ids[step])}>قراءة مقال المحطة</button>
 {data?.release_id===release&&active.record.ids.join(',')==='qasim_formation_ordinal,hanadir_microfossils,jurassic_tuwaiq_fossils'&&<RockUnitComparison key={release+':'+active.ordinal} release={release} stations={active.record.ids} onRead={i=>{onStep(i);onArticle(active.record.ids[i]);}} onRelatedRead={onArticle}/>}</section>}
 </aside>;
}
