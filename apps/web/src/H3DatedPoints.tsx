import {useEffect,useState} from 'react';
import {loadH3DatedPoints,type H3DatedPointRecord,type H3DatedExtentRecord} from './H3Display';
import {get,type Entity,type TimeFilter} from './api';
import DatedEntityProfile from './DatedEntityProfile';
const predicates:Record<string,string>={BORN_IN:'موضع الميلاد',LIVED_IN:'موضع الإقامة',NAME:'اسم موضع أو كيان'};
type ArticleContext={article_id:string;title:string;section:string;entity_id:string;name_version_id:string};
type ContextResponse={release_id:string;claim:{claim_id:string;version_id:string;subject_id:string;predicate:string};article_contexts_role:'editorial_context_only';article_contexts:ArticleContext[]};

type PointTarget=ArticleContext&{name:string;kind:string;cell_id:string;coordinates:[number,number];temporal:string};
type PointComparison={source_cell:string;resolution:number;source_version_id:string;as_of:string|null;from:string|null;to:string|null;certainty:string;role:string;local_presence_asserted:boolean;historical_change_asserted:boolean;complete:boolean;candidate_limit:number;targets:PointTarget[]};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function ClaimPointTargets({record,release,cell,time,contexts,onCompare}:{record:H3DatedPointRecord;release:string;cell:string;time:TimeFilter;contexts:ArticleContext[];onCompare:(cell:string)=>void}){
 const [open,setOpen]=useState(false),[attempt,setAttempt]=useState(0);
 const [data,setData]=useState<PointComparison|null>(null),[error,setError]=useState(false);
 useEffect(()=>{
  if(!open)return;
  const c=new AbortController();setData(null);setError(false);
  get<ContextResponse&{point_comparison:PointComparison}>('/api/v1/claims/'+record.claim_id,{release,point_comparison_cell:cell,...time},c.signal).then(r=>{
   if(c.signal.aborted)return;
   const x=r.point_comparison;
   if(r.release_id!==release||r.claim?.claim_id!==record.claim_id||r.claim.version_id!==record.version_id||r.claim.subject_id!==record.subject_id||r.claim.predicate!=='NAME'||
      x?.source_cell!==cell||x.source_version_id!==record.version_id||x.resolution!==parseInt(cell[1],16)||x.as_of!==(time.as_of??null)||x.from!==(time.from??null)||x.to!==(time.to??null)||x.certainty!==(time.certainty??'any')||
      x.role!=='shared_editorial_context_and_dated_point_only'||x.local_presence_asserted!==false||x.historical_change_asserted!==false||typeof x.complete!=='boolean'||x.candidate_limit!==20||!Array.isArray(x.targets)||x.targets.length>x.candidate_limit||
      x.targets.some(t=>!contexts.some(y=>y.article_id===t.article_id&&y.title===t.title)||!uuid.test(t.entity_id)||!uuid.test(t.name_version_id)||t.entity_id===record.subject_id||t.name_version_id===record.version_id||
       !/^8[0-9a-f]{14}$/.test(t.cell_id)||t.cell_id===cell||t.cell_id.slice(0,2)!==cell.slice(0,2)||typeof t.name!=='string'||!t.name.trim()||typeof t.section!=='string'||!t.section.trim()||typeof t.temporal!=='string'||!t.temporal.trim()||
       !Array.isArray(t.coordinates)||t.coordinates.length!==2||!t.coordinates.every(Number.isFinite)||Math.abs(t.coordinates[0])>180||Math.abs(t.coordinates[1])>90))
     throw Error('point comparison context mismatch');
   setData(x);
  }).catch(()=>{if(!c.signal.aborted)setError(true);});
  return ()=>c.abort();
 },[open,attempt,release,cell,record.claim_id,record.version_id,record.subject_id,time.as_of,time.from,time.to,time.certainty,contexts]);
 return <section aria-label="شواهد للمقارنة من المقال المشترك" data-testid="h3-witness-comparison-targets">
 <button className="secondary" aria-expanded={open} onClick={()=>{setData(null);setError(false);setOpen(v=>!v);}}>{open?'إخفاء شواهد المقارنة':'استكشف شواهد المقارنة من المقال'}</button>
 {open&&<><p className="muted">شواهد بأسماء مسندة إلى المقال نفسه ونقطة عامة مستقلة في خلية مختلفة من المستوى نفسه، مطابقة للزمن المختار. الاشتراك التحريري ليس دليلًا على علاقة علمية. المقارنة تسترجع جميع الشواهد في الخليتين دون تغيير الزمن.</p>
 {error?<p role="alert">تعذر مطابقة شواهد المقارنة. <button onClick={()=>setAttempt(n=>n+1)}>إعادة المحاولة</button></p>:data===null?<p role="status">جارٍ استرجاع المرشحات…</p>:<>
 {!data.complete&&<p>نتيجة جزئية ضمن حد المرشحات.</p>}
 {!data.targets.length?<p role="status">لا توجد شواهد مقارنة مطابقة ضمن المرشحات المفحوصة.</p>:<ul className="items">{data.targets.map(t=><li key={t.name_version_id}><button onClick={()=>onCompare(t.cell_id)}>قارن مع {t.name}<small>{t.temporal} · {t.section}</small><small dir="ltr">{t.cell_id}</small></button></li>)}</ul>}
 </>}
 </>}
 </section>;
}

// Lazy lookup: no requests for unopened cards. Only exact released NAME versions
// can resolve to the registered section; this is reading context, not cell evidence.
function ClaimArticleContext({record,release,onArticle,cell,time,onCompare}:{record:H3DatedPointRecord;release:string;onArticle:(id:string)=>void;cell?:string;time?:TimeFilter;onCompare?:(cell:string)=>void}){
 const [open,setOpen]=useState(false),[attempt,setAttempt]=useState(0);
 const [rows,setRows]=useState<ArticleContext[]|null>(null),[error,setError]=useState(false);
 useEffect(()=>{
  if(!open)return;
  const c=new AbortController();setRows(null);setError(false);
  get<ContextResponse>('/api/v1/claims/'+record.claim_id,{release,include_article_contexts:'true'},c.signal).then(r=>{
   if(c.signal.aborted)return;
   if(r.release_id!==release||r.claim?.claim_id!==record.claim_id||r.claim.version_id!==record.version_id||
      r.claim.subject_id!==record.subject_id||r.claim.predicate!=='NAME'||r.article_contexts_role!=='editorial_context_only'||
      !Array.isArray(r.article_contexts)||r.article_contexts.some(x=>x.entity_id!==record.subject_id||x.name_version_id!==record.version_id||
      !/^[a-z0-9_]{1,80}$/.test(x.article_id)||typeof x.title!=='string'||!x.title.trim()||typeof x.section!=='string'||!x.section.trim()))
    throw Error('article context mismatch');
   setRows(r.article_contexts);
  }).catch(()=>{if(!c.signal.aborted)setError(true);});
  return ()=>c.abort();
 },[open,attempt,release,record.claim_id,record.version_id,record.subject_id]);
 return <section aria-label="السياق الموسوعي للشاهد" data-testid="h3-witness-articles">
 <button className="secondary" aria-expanded={open} onClick={()=>{setRows(null);setError(false);setOpen(v=>!v);}}>{open?'إخفاء السياق الموسوعي':'استكشف مقالات هذا الشاهد'}</button>
 {open&&<><p className="muted">إحالات تحريرية إلى نسخة الشاهد نفسها في الإصدار. المقال للقراءة السياقية؛ لا يعني وجود معلمه في الخلية أو مطابقته للزمن المختار.</p>
 {error?<p role="alert">تعذر تحميل السياق الموسوعي أو مطابقة نسخته. <button onClick={()=>setAttempt(n=>n+1)}>إعادة المحاولة</button></p>:rows===null?<p role="status">جارٍ تحميل الإحالات…</p>:rows.length===0?<p>لا توجد إحالات تحريرية مطابقة لهذه النسخة.</p>:<ul className="items">{rows.map(x=><li key={x.article_id+':'+x.section}><button onClick={()=>onArticle(x.article_id)}>{x.title}<small>{x.section}</small></button></li>)}</ul>}
 {!!rows?.length&&cell&&time&&onCompare&&<ClaimPointTargets record={record} release={release} cell={cell} time={time} contexts={rows} onCompare={onCompare}/>}
 </>}
 </section>;
}

const roles:Record<string,string>={location:'موضع',sovereignty:'سيادة',administration:'إدارة',influence:'نفوذ',claim:'مطالبة',trade:'تجارة',distribution:'توزع'};
export function NamedClaim({record,release,time,onArticle,cell,onCompare,preferPointWitnessName=false}:{record:H3DatedPointRecord|H3DatedExtentRecord;release:string;time?:TimeFilter;onArticle?:(id:string)=>void;cell?:string;onCompare?:(cell:string)=>void;preferPointWitnessName?:boolean}){
 const [profileEntity,setProfileEntity]=useState<string|null>(null);
 const [name,setName]=useState(''),[object,setObject]=useState('');
 // The comparison shows an exact public claim version, not the current
 // preferred name of the entity. Its literal NAME needs no second lookup.
 // Do not apply this to relation subjects, extents or missing/invalid literals.
 const witnessName=preferPointWitnessName&&'points' in record&&record.predicate==='NAME'&&!record.object_id&&
  typeof record.object_text==='string'&&record.object_text.trim()?record.object_text:null;
 useEffect(()=>{
  if(witnessName!==null)return;
  const c=new AbortController();
  const resolve=(id:string,assign:(s:string)=>void)=>get<Entity>('/api/v1/entities/'+id,{release},c.signal).then(e=>{
   if(!c.signal.aborted&&e.release_id===release&&e.entity_id===id)assign(e.names.find(n=>n.lang==='ar')?.name??e.names[0]?.name??'');
  }).catch(()=>{});
  void resolve(record.subject_id,setName);if(record.object_id)void resolve(record.object_id,setObject);
  return ()=>c.abort();
 },[record,release,witnessName]);
 return <li data-testid={'points' in record?'h3-dated-record':'h3-dated-extent'} data-claim={record.claim_id}>
 {witnessName!==null?<strong>الاسم المسند إلى هذا الشاهد · <span dir="auto" data-testid="h3-claim-attested-name">{witnessName}</span></strong>:<strong>{name||'كيان معرفي'} · {predicates[record.predicate]??record.predicate}{object||record.object_text?' · '+(object||record.object_text):''}</strong>}
 {record.temporal?.original_text&&<p>{record.temporal.original_text} · {record.temporal.precision_label}</p>}
 {record.scientific_note&&<p>{record.scientific_note}</p>}
 {'points' in record?<ul>{record.points.map((p,i)=><li key={i}>نقطة موضع مرتبطة بالسجل · {p.precision}{p.uncertainty_m!==undefined?' · '+p.uncertainty_m+' م':''}<small dir="ltr">{p.geometry.coordinates.join(', ')}</small></li>)}</ul>:<ul>{record.extents.map((g,i)=><li key={i}>{g.geometry_type.includes('Polygon')?'نطاق مساحي':'مسار خطي'} · {roles[g.role]??g.role} · {g.precision}{g.uncertainty_m!==undefined?' · '+g.uncertainty_m+' م':''}<small>تقاطع مرجعي قد يقتصر على الحد.</small></li>)}</ul>}
 {!!record.references?.length&&<p>المراجع المتاحة: {record.references.map(r=>r.title+(r.locator?' · '+r.locator:'')).join('؛ ')}</p>}
 {onArticle&&'points' in record&&record.predicate==='NAME'&&<ClaimArticleContext key={release+':'+record.version_id} record={record} release={release} onArticle={onArticle} cell={cell} time={time} onCompare={onCompare}/>}
 {time&&<div><button className="secondary" aria-pressed={profileEntity===record.subject_id} onClick={()=>setProfileEntity(v=>v===record.subject_id?null:record.subject_id)}>ملف موضوع الشاهد</button>{record.object_id&&record.object_id!==record.subject_id&&<button className="secondary" aria-pressed={profileEntity===record.object_id} onClick={()=>setProfileEntity(v=>v===record.object_id?null:record.object_id!)}>ملف الطرف المرتبط</button>}{profileEntity&&<DatedEntityProfile key={profileEntity} release={release} entity={profileEntity} time={time}/>}</div>}
 </li>;
}
export default function H3DatedPoints({cell,release,asOf,from,to,certainty,onArticle,onCompare}:{cell:string;release:string;asOf?:string;from?:string;to?:string;certainty:string;onArticle?:(id:string)=>void;onCompare?:(cell:string)=>void}){
 const [records,setRecords]=useState<H3DatedPointRecord[]>([]),[cursor,setCursor]=useState<string|null>(null);
 const [request,setRequest]=useState<{after:string|null;attempt:number}>({after:null,attempt:0});
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[complete,setComplete]=useState(false),[started,setStarted]=useState(false);
 useEffect(()=>{
  const c=new AbortController();setLoading(true);setError('');
  loadH3DatedPoints(cell,release,{as_of:asOf,from,to,certainty},request.after,c.signal).then(r=>{
   if(c.signal.aborted)return;
   if(r.release_id!==release||r.cell_id!==cell||r.as_of!==(asOf??null)||r.from!==(from??null)||r.to!==(to??null)||r.certainty!==certainty||r.role!=='dated_claim_location_point'||r.coverage!=='location_points_only'||r.local_presence_asserted!==false||r.complete!==(r.next_after===null)||(!r.complete&&r.next_after===request.after))throw Error('context mismatch');
   setRecords(prev=>[...prev,...r.records]);setCursor(r.next_after);setComplete(r.complete);setStarted(true);
  }).catch(()=>{if(!c.signal.aborted)setError('تعذر تحميل الشواهد المؤرخة.');}).finally(()=>{if(!c.signal.aborted)setLoading(false);});
  return ()=>c.abort();
 },[cell,release,asOf,from,to,certainty,request]);
 return <section aria-label="شواهد المكان في الزمن المختار" data-testid="h3-dated-points">
 <h3>ماذا نعرف عن المكان في هذا الزمن؟</h3>
 <p className="muted">سجلات معرفية مؤرخة لها نقطة موضع داخل الخلية؛ المطابقة تخص السجل ونقطته فقط، ولا تثبت استمرار الكيان أو امتداده. تشمل جميع المجالات، مستقلة عن عدسة المقالات. لا تشمل المساحات أو المسارات. {from&&to?'مطابقة الفترة لا تعني استمرار الظاهرة طوالها.':''}</p>
 <p>المطابقة الزمنية: {certainty==='certain'?'مؤكدة ضمن الحدود المسجلة':certainty==='possible'?'محتملة ضمن الحدود المسجلة':'مؤكدة أو محتملة ضمن الحدود المسجلة'}</p>
 {started&&<p role="status">{records.length} سجلًا مطابقًا · {complete?'اكتمل فحص هذه الفئة':'نتيجة جزئية'}</p>}
 {complete&&!records.length&&<p>لا توجد سجلات مطابقة ضمن هذه الفئة والإصدار؛ لا يعني ذلك غياب الظواهر أو المعرفة الأخرى.</p>}
 {error&&<p role="alert">{error}</p>}
 <ul className="items">{records.map(r=><NamedClaim key={r.version_id} record={r} release={release} time={{as_of:asOf,from,to,certainty}} onArticle={onArticle} cell={cell} onCompare={onCompare}/>)}</ul>
 {loading&&<p role="status">جارٍ تحميل الشواهد المؤرخة…</p>}
 {!complete&&!loading&&<button className="secondary" onClick={()=>setRequest(prev=>({after:cursor,attempt:prev.attempt+1}))}>{error?'إعادة المحاولة':'متابعة فحص الشواهد'}</button>}
 </section>;
}
