import {useEffect,useState} from 'react';
import {get,type ArticleDetail,type TimeFilter} from './api';
import type {KnowledgeLink} from './ArticleKnowledge';
import {GeologicalWindowSelect,geologicalWindowBounds,geologicalWindowLabel} from './GeologicalTime';
import {ProfileResults} from './DatedEntityProfile';

type Response={release_id:string;article:ArticleDetail;knowledge_entities?:KnowledgeLink[]};
type Station={index:number;article:ArticleDetail;links:KnowledgeLink[]};
type Unit={link:KnowledgeLink;station:Station};
type Selection={left:string;right:string;time:TimeFilter};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Only actual released editorial associations can supply selectable units.
// Other concepts in a station remain reading context, not inferred rock edges.
export default function RockUnitComparison({release,stations,onRead}:{release:string;stations:string[];onRead:(i:number)=>void}){
 const [open,setOpen]=useState(false),[attempt,setAttempt]=useState(0);
 const [loaded,setLoaded]=useState<{release:string;stationKey:string;rows:Station[]}|null>(null),[error,setError]=useState(false);
 const [left,setLeft]=useState(''),[right,setRight]=useState(''),[window,setWindow]=useState(''),[certainty,setCertainty]=useState('any');
 const [selection,setSelection]=useState<Selection|null>(null);
 const stationKey=JSON.stringify(stations);
 const current=loaded?.release===release&&loaded.stationKey===stationKey?loaded.rows:null;
 useEffect(()=>{
  if(!open)return;
  const c=new AbortController();
  setLoaded(null);setError(false);setSelection(null);
  Promise.all((JSON.parse(stationKey) as string[]).map(async(slug,index)=>{
   const r=await get<Response>('/api/v1/articles/'+encodeURIComponent(slug),{release,include_knowledge_entities:'true'},c.signal);
   if(r.release_id!==release||r.article?.id!==slug||!Array.isArray(r.article.sections)||
      r.knowledge_entities!==undefined&&!Array.isArray(r.knowledge_entities))throw Error('article context mismatch');
   const links=(r.knowledge_entities??[]).filter(x=>uuid.test(x.entity_id)&&uuid.test(x.name_version_id)&&
    typeof x.name==='string'&&!!x.name.trim()&&r.article.sections.some(s=>s.title===x.section));
   return {index,article:r.article,links};
  })).then(rows=>{if(!c.signal.aborted)setLoaded({release,stationKey,rows});})
    .catch(()=>{if(!c.signal.aborted)setError(true);});
  return ()=>c.abort();
 },[open,release,stationKey,attempt]);
 const units:Unit[]=(current??[]).flatMap(station=>station.links.filter(link=>link.kind==='RockUnit').map(link=>({link,station})));
 // Preserve station association even if a unit appears in multiple articles.
 const key=(u:Unit)=>u.station.article.id+':'+u.link.entity_id;
 const a=units.find(u=>key(u)===left),b=units.find(u=>key(u)===right);
 const bounds=geologicalWindowBounds(window);
 const selectedA=units.find(u=>key(u)===selection?.left),selectedB=units.find(u=>key(u)===selection?.right);
 function selectFirst(value:string){
  const next=units.find(u=>key(u)===value);
  setLeft(value);
  if(next&&next.link.entity_id===b?.link.entity_id)setRight('');
  setSelection(null);
 }
 function selectSecond(value:string){
  const next=units.find(u=>key(u)===value);
  setRight(next&&next.link.entity_id===a?.link.entity_id?'':value);
  setSelection(null);
 }
 function toggle(){
  if(open){setLoaded(null);setSelection(null);setLeft('');setRight('');setWindow('');setCertainty('any');}
  setOpen(v=>!v);
 }
 return <section aria-label="مقارنة الوحدات الصخرية" data-testid="rock-unit-comparison">
 <h4>قارن الوحدات الصخرية في هذه الرحلة</h4>
 <button className="secondary" aria-expanded={open} onClick={toggle}>{open?'إغلاق مقارنة الوحدات':'قارن الوحدات الصخرية'}</button>
 {open&&<>
 <p className="muted">شواهد مؤرخة مستقلة من الإصدار نفسه وفي نافذة البحث نفسها. لا يثبت اشتراك الوحدات في نافذة زمنية تزامنها أو اتصالها الطبقي، ولا يعني الفراغ غياب الصخر.</p>
 {error?<p role="alert">تعذر تحميل إحالات محطات الرحلة. <button onClick={()=>setAttempt(n=>n+1)}>إعادة المحاولة</button></p>:!current?<p role="status">جارٍ تحميل إحالات المحطات…</p>:<>
 <p role="status">{new Set(units.map(u=>u.link.entity_id)).size} وحدة صخرية مرتبطة بمحطات الرحلة في الإصدار.</p>
 {new Set(units.map(u=>u.link.entity_id)).size<2?<p>لا توجد وحدتان مختلفتان متاحتان للمقارنة ضمن الإحالات المعروضة.</p>:<>
 <label>الوحدة الأولى<select aria-label="الوحدة الصخرية الأولى" value={left} onChange={e=>selectFirst(e.target.value)}><option value="">اختر وحدة</option>{units.map(u=><option key={key(u)} value={key(u)}>{u.link.name} · {u.station.article.title}</option>)}</select></label>
 <label>الوحدة الثانية<select aria-label="الوحدة الصخرية الثانية" value={right} onChange={e=>selectSecond(e.target.value)}><option value="">اختر وحدة</option>{units.map(u=><option key={key(u)} value={key(u)} disabled={u.link.entity_id===a?.link.entity_id}>{u.link.name} · {u.station.article.title}</option>)}</select></label>
 <GeologicalWindowSelect value={window} onChange={v=>{setWindow(v);setSelection(null);}} name="نافذة مقارنة الوحدات"/>
 <label>المطابقة<select aria-label="مطابقة مقارنة الوحدات" value={certainty} onChange={e=>{setCertainty(e.target.value);setSelection(null);}}><option value="any">مؤكد ومحتمل</option><option value="certain">مؤكد فقط</option><option value="possible">محتمل فقط</option></select></label>
 <button disabled={!a||!b||a.link.entity_id===b.link.entity_id||!bounds} onClick={()=>{if(a&&b&&a.link.entity_id!==b.link.entity_id&&bounds)setSelection({left,right,time:{...bounds,certainty}});}}>اعرض مقارنة الوحدات</button>
 {selection&&selectedA&&selectedB&&<>
 <p>نافذة البحث: {geologicalWindowLabel(selection.time.from!,selection.time.to!)}</p>
 <div className="discovery-grid">{([['أ',selectedA],['ب',selectedB]] as const).map(([side,u])=><section key={side+':'+key(u)+':'+JSON.stringify(selection.time)} data-testid={side==='أ'?'rock-comparison-left':'rock-comparison-right'} aria-label={'الوحدة '+side}>
 <h4>{u.link.name}</h4>
 <ProfileResults release={release} entity={u.link.entity_id} time={selection.time} scope="relations"/>
 <h4>سياق القراءة في محطة الرحلة</h4>
 <p className="muted">مفاهيم مرتبطة بالمقال تحريريًا، لا شواهد إضافية على عمر الوحدة أو اتصالها بالوحدات الأخرى.</p>
 {u.station.links.some(x=>x.kind==='Concept')&&<ul>{u.station.links.filter(x=>x.kind==='Concept').map(x=><li key={x.entity_id}>{x.name}<small>{x.section}</small></li>)}</ul>}
 <button className="secondary" onClick={()=>onRead(u.station.index)}>اقرأ مقال هذه الوحدة</button>
 </section>)}</div></>}
 </>}
 </>}
 </>}
 </section>;
}
