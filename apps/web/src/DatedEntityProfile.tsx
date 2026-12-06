import {useEffect,useState,type FormEvent} from 'react';
import {calendarWindowBounds,timeWindows,type DiscoveryWindow} from './DiscoveryChronology';
import {GeologicalWindowSelect,geologicalWindowBounds,geologicalWindowLabel} from './GeologicalTime';
import {get,type TimeFilter,type ConflictPage,type ConflictAlternative} from './api';
import type {H3DatedPointRecord} from './H3Display';

const dimensions:Record<string,string>={
 names:'الأسماء المؤرخة',spatial_context:'السياق المكاني',people_and_settlement:'السكان والاستيطان',
 mobility_and_connections:'الحركة والاتصال',economy_and_connections:'الاقتصاد والاتصال',
 authority_and_institutions:'السلطة والمؤسسات',founding_and_institutions:'التأسيس والمؤسسات',
 works_and_culture:'الأعمال والثقافة',knowledge_transmission:'انتقال المعرفة',
 events_and_participation:'الأحداث والمشاركة',explicit_connections:'الاتصالات الصريحة',
 attributed_influence:'التأثير المنسوب',attestations:'الشواهد',geological_age:'عمر الترسيب الجيولوجي',
};
const predicates:Record<string,string>={
 NAME:'اسم',LOCATED_IN:'يقع في',BORN_IN:'وُلد في',LIVED_IN:'أقام في',
 TRAVELED_TO:'انتقل إلى',TRADED_WITH:'تاجر مع',GOVERNED_BY:'حُكم بواسطة',
 FOUNDED:'أسس',AUTHORED:'ألّف',STUDIED_UNDER:'تتلمذ على',PARTICIPATED_IN:'شارك في',
 CONNECTED_TO:'اتصل بـ',INFLUENCED:'أثّر في (ادعاء منسوب)',ATTESTED_BY:'يشهد له',DEPOSITION_AGE:'عمر ترسيب الطبقات المدروسة',
};
const expectedDimension:Record<string,string>={
 NAME:'names',LOCATED_IN:'spatial_context',BORN_IN:'people_and_settlement',LIVED_IN:'people_and_settlement',
 TRAVELED_TO:'mobility_and_connections',TRADED_WITH:'economy_and_connections',GOVERNED_BY:'authority_and_institutions',
 FOUNDED:'founding_and_institutions',AUTHORED:'works_and_culture',STUDIED_UNDER:'knowledge_transmission',
 PARTICIPATED_IN:'events_and_participation',CONNECTED_TO:'explicit_connections',INFLUENCED:'attributed_influence',ATTESTED_BY:'attestations',DEPOSITION_AGE:'geological_age',
};
const stances:Record<string,string>={supports:'مؤيد',contradicts:'معارض',context:'سياق'};
type Scope='all'|'names'|'relations'|'influence'|'attestations';
const scopeLabels:Record<Scope,string>={all:'جميع الشواهد المؤرخة',names:'الأسماء المؤرخة',relations:'العلاقات والسياق غير السببي',influence:'ادعاءات التأثير المنسوبة',attestations:'روابط الشواهد الصريحة'};
type RecordRow=Omit<H3DatedPointRecord,'points'>&{language?:string;dimension:string;direction:'in'|'out'|'self';interpretation:string;evidence_role:string;conflict_group_id?:string};
type Page={release_id:string;entity_id:string;as_of:string|null;from:string|null;to:string|null;certainty:string;
 scope:Scope;records:RecordRow[];next_after:string|null;complete:boolean;profile_semantics:'explicit_dated_assertions_only';
 identity_classification_asserted:false;historical_change_asserted:false;causality_asserted:false;knowledge_coverage:'not_assessed'};
type Props={release:string;entity:string;time:TimeFilter};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function validRow(r:RecordRow,entity:string){
 const out=r.subject_id===entity,inside=r.object_id===entity;
 return uuid.test(r.version_id)&&uuid.test(r.claim_id)&&uuid.test(r.subject_id)&&
  (!r.object_id||uuid.test(r.object_id))&&(out||inside)&&r.direction===(out&&inside?'self':out?'out':'in')&&
  !!expectedDimension[r.predicate]&&r.dimension===expectedDimension[r.predicate]&&
  r.interpretation===(r.predicate==='NAME'?'explicit_name_claim':r.predicate==='INFLUENCED'?'explicit_influence_claim_not_causal_proof':'explicit_relation_claim')&&
  r.evidence_role===(r.predicate==='NAME'?'dated_name':r.predicate==='INFLUENCED'?'attributed_influence':r.predicate==='ATTESTED_BY'?'explicit_attestation_link':'explicit_noncausal_relation')&&
  (!r.conflict_group_id||uuid.test(r.conflict_group_id))&&!!r.temporal;
}
function validPage(r:Page,release:string,entity:string,time:TimeFilter,after:string|null,scope:Scope='all'){
 return r.release_id===release&&r.entity_id===entity&&r.as_of===(time.as_of??null)&&r.from===(time.from??null)&&r.to===(time.to??null)&&r.certainty===(time.certainty??'any')&&
  r.profile_semantics==='explicit_dated_assertions_only'&&r.identity_classification_asserted===false&&r.historical_change_asserted===false&&r.causality_asserted===false&&
  r.knowledge_coverage==='not_assessed'&&r.scope===scope&&Array.isArray(r.records)&&r.records.length<=25&&r.records.every(v=>validRow(v,entity)&&
   (scope==='all'||scope==='names'&&v.evidence_role==='dated_name'||scope==='relations'&&v.evidence_role==='explicit_noncausal_relation'||scope==='influence'&&v.evidence_role==='attributed_influence'||scope==='attestations'&&v.evidence_role==='explicit_attestation_link'))&&
  new Set(r.records.map(v=>v.version_id)).size===r.records.length&&r.complete===(r.next_after===null)&&
  (r.complete||!!r.next_after&&uuid.test(r.next_after)&&r.next_after!==after);
}
function RegisteredAlternatives({release,row}:{release:string;row:RecordRow}){
 const [open,setOpen]=useState(false),[records,setRecords]=useState<ConflictAlternative[]>([]),[count,setCount]=useState<number|null>(null),[error,setError]=useState('');
 useEffect(()=>{
  if(!open||!row.conflict_group_id)return;
  const c=new AbortController();setRecords([]);setCount(null);setError('');
  get<ConflictPage>('/api/v1/conflicts',{release,entity_id:row.subject_id,group_id:row.conflict_group_id},c.signal).then(r=>{
   if(c.signal.aborted)return;
   const g=r.conflicts[0];
   if(r.release_id!==release||r.conflicts.length!==1||g.group_id!==row.conflict_group_id||g.alternative_count<2||
    g.alternatives.some(a=>a.subject_id!==row.subject_id||a.predicate!==row.predicate))throw Error('invalid alternatives');
   setCount(g.alternative_count);setRecords(g.alternatives);
  }).catch(e=>{if(!c.signal.aborted)setError(e instanceof Error&&e.message==='HTTP 404'?'لا تتوفر حاليًا مجموعة روايات عامة متعددة.':'تعذر تحميل الروايات المسجلة.');});
  return ()=>c.abort();
 },[open,release,row.subject_id,row.predicate,row.conflict_group_id]);
 return <div data-testid="profile-registered-alternatives">
 <button className="secondary" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'إخفاء الروايات المسجلة':'استكشف الروايات المسجلة'}</button>
 {open&&<><p className="muted">مجموعة تعارض صريحة من الإصدار نفسه؛ قد تتضمن تواريخ خارج الزمن المختار. لا يعني اختلافها أن جميع الروايات متزامنة، ولا ترجيح آلي.</p>
 {error?<p role="status">{error}</p>:count===null?<p role="status">جارٍ تحميل الروايات…</p>:<>
 <p>{records.length} من {count} رواية عامة؛ {records.length<count?'الصفحة الأولى فقط':'جميع الروايات المتاحة في المجموعة'}</p>
 <ul>{records.map(a=><li key={a.version_id}><p dir="auto">{a.object_text??a.object_id??'طرف معرفي'}</p><p>{a.temporal?.original_text??'لا تأريخ نصي معروض'}</p>{a.scientific_note&&<p>{a.scientific_note}</p>}{a.references?.map((r,i)=><p key={r.source_version_id+':'+i}>{r.title}{r.locator&&' · '+r.locator}{r.stance&&' · '+(stances[r.stance]??r.stance)}</p>)}</li>)}</ul></>}
 </>}
 </div>;
}
function Evidence({row,entity,release}:{row:RecordRow;entity:string;release:string}){
 const t=row.temporal;
 return <li data-testid="dated-profile-record" data-claim={row.claim_id} data-direction={row.direction} data-evidence-role={row.evidence_role}>
 <strong>{predicates[row.predicate]}</strong> · {row.direction==='self'?'علاقة ذاتية':row.direction==='out'?'الكيان موضوع الادعاء':'الكيان طرف العلاقة الواردة'}
 <p>موضوع الادعاء: <small dir="ltr">{row.subject_id}</small>{row.subject_id===entity?' (الكيان المختار)':''}</p>
 {row.object_id&&<p>الطرف الآخر في صياغة الادعاء: <small dir="ltr">{row.object_id}</small>{row.object_id===entity?' (الكيان المختار)':''}</p>}
 {row.object_text!==undefined&&<p dir="auto" lang={row.language}>{row.object_text}</p>}
 <p>الزمن المسجل: {t?.original_text??'لم يرد وصف زمني نصي'} {t?.precision_label&&' · '+t.precision_label}</p>
 {t&&[t.start_low,t.start_high,t.end_low,t.end_high].some(v=>v!==undefined)&&<details><summary>حدود التأريخ الفلكي المسجلة</summary>
 <p>البداية: <span dir="ltr">{t.start_low??'—'} … {t.start_high??'—'}</span></p>
 <p>النهاية: <span dir="ltr">{t.end_low??'—'} … {t.end_high??'—'}</span></p>
 <p className="muted">سنوات فلكية كما في السجل، لا تاريخ دقيق مستنتج.</p></details>}
 {row.scientific_note&&<p>{row.scientific_note}</p>}
 {row.evidence_role==='attributed_influence'&&<p className="note">هذا ادعاء تأثير صريح؛ لا يثبت السببية بمجرد تسجيله أو مطابقته للزمن.</p>}
 {row.evidence_role==='explicit_noncausal_relation'&&<p className="muted">علاقة مسجلة صراحةً، تعرض في السياق دون اعتبارها عاملًا سببيًا.</p>}
 {row.evidence_role==='explicit_attestation_link'&&<p className="muted">رابط إلى شاهد معرفي؛ لا يثبت وحده صحة التفسير.</p>}
 {!!row.references?.length&&<ul>{row.references.map((r,i)=><li key={r.source_version_id+':'+i}>{r.title}{r.locator&&<small>{r.locator}</small>}{r.stance&&<small>{stances[r.stance]??r.stance}</small>}</li>)}</ul>}
 {!row.references?.length&&<p className="muted">لا مراجع عامة معروضة لهذا السجل.</p>}
 {row.conflict_group_id&&<RegisteredAlternatives key={row.conflict_group_id} row={row} release={release}/>}
 </li>;
}
export function ProfileResults({release,entity,time,scope}:Props&{scope:Scope}){
 const [records,setRecords]=useState<RecordRow[]>([]),[cursor,setCursor]=useState<string|null>(null);
 const [request,setRequest]=useState<{after:string|null;attempt:number}>({after:null,attempt:0});
 const [loading,setLoading]=useState(true),[error,setError]=useState(false),[started,setStarted]=useState(false),[complete,setComplete]=useState(false);
 const {as_of,from,to,certainty='any'}=time;
 useEffect(()=>{
  const c=new AbortController();setLoading(true);setError(false);
  get<Page>('/api/v1/entities/'+encodeURIComponent(entity)+'/dated-profile',{release,as_of,from,to,certainty,scope,after:request.after??undefined},c.signal).then(r=>{
   if(c.signal.aborted)return;
   if(!validPage(r,release,entity,{as_of,from,to,certainty},request.after,scope))throw Error('profile context mismatch');
   setRecords(prev=>[...prev,...r.records.filter(v=>!prev.some(p=>p.version_id===v.version_id))]);
   setCursor(r.next_after);setComplete(r.complete);setStarted(true);
  }).catch(()=>{if(!c.signal.aborted)setError(true)}).finally(()=>{if(!c.signal.aborted)setLoading(false)});
  return ()=>c.abort();
 },[release,entity,as_of,from,to,certainty,scope,request]);
 return <>
 <p>الكيان: <small dir="ltr">{entity}</small></p>
 <p>المطابقة الزمنية: {certainty==='certain'?'مؤكدة ضمن الحدود المسجلة':certainty==='possible'?'محتملة ضمن الحدود المسجلة':'مؤكدة أو محتملة ضمن الحدود المسجلة'}</p>
 {started&&<p role="status" data-testid="dated-profile-status">{records.length} شاهدًا · {complete?'انتهت صفحات الشواهد المطابقة':'نتيجة جزئية'}</p>}
 {complete&&!records.length&&<p>لا توجد شواهد مطابقة ضمن هذه الفئة والإصدار؛ لا يعني ذلك غياب الكيان أو الظاهرة.</p>}
 {Object.entries(dimensions).map(([key,label])=>{
  const group=records.filter(r=>r.dimension===key);
  return group.length>0&&<section key={key} data-dimension={key}><h4>{label}</h4><ul className="items">{group.map(row=><Evidence key={row.version_id} row={row} entity={entity} release={release}/>)}</ul></section>;
 })}
 {started&&<p className="muted">الأبعاد غير المعروضة لم تظهر فيها شواهد في الصفحات المحملة؛ لا تصنيف ثابت ولا درجة هوية أو استنتاج تحول.</p>}
 {error&&<p role="alert">تعذر تحميل ملف الشواهد المؤرخة أو مطابقة سياقه.</p>}
 {loading&&<p role="status">جارٍ تحميل شواهد الكيان…</p>}
 {!complete&&!loading&&<button className="secondary" onClick={()=>setRequest(p=>({after:cursor,attempt:p.attempt+1}))}>{error?'إعادة تحميل شواهد الكيان':'المزيد من شواهد الكيان'}</button>}
 </>;
}
type Comparison={release_id:string;entity_id:string;left:Page;right:Page;shared_observed_version_ids:string[];
 left_only_observed_version_ids:string[];right_only_observed_version_ids:string[];limit_per_side:number;complete:boolean;
 comparison_semantics:'observed_dated_claim_versions_only';identity_classification_asserted:false;historical_change_asserted:false;
 continuity_asserted:false;causality_asserted:false;knowledge_coverage:'not_assessed'};
function timeLabel(time:TimeFilter){
 if(time.from!==undefined&&time.to!==undefined){const geological=geologicalWindowLabel(time.from,time.to);if(geological)return geological;}
 const label=(s:string)=>{const n=BigInt(s);return n<=0n?(1n-n).toString()+' ق.م':n.toString()+' م';};
 return time.as_of!==undefined?label(time.as_of):time.from!==undefined&&time.to!==undefined?label(time.from)+' – '+label(time.to):'';
}
function ComparisonResults({release,entity,time,other}:Props&{other:TimeFilter}){
 const [data,setData]=useState<Comparison|null>(null),[error,setError]=useState(false),[retry,setRetry]=useState(0);
 const {as_of,from,to,certainty='any'}=time;
 const {as_of:secondYear,from:secondFrom,to:secondTo}=other;
 useEffect(()=>{
  const c=new AbortController();setData(null);setError(false);
  get<Comparison>('/api/v1/entities/'+encodeURIComponent(entity)+'/dated-profile-comparison',
   {release,as_of,from,to,certainty,compare_as_of:secondYear,compare_from:secondFrom,compare_to:secondTo},c.signal).then(r=>{
   if(c.signal.aborted)return;
   if(r.release_id!==release||r.entity_id!==entity||r.comparison_semantics!=='observed_dated_claim_versions_only'||
    r.identity_classification_asserted!==false||r.historical_change_asserted!==false||r.continuity_asserted!==false||
    r.causality_asserted!==false||r.knowledge_coverage!=='not_assessed'||r.limit_per_side!==25||
    !validPage(r.left,release,entity,{as_of,from,to,certainty},null)||
    !validPage(r.right,release,entity,{as_of:secondYear,from:secondFrom,to:secondTo,certainty},null)||
    r.complete!==(r.left.complete&&r.right.complete))throw Error('invalid profile comparison');
   const a=new Set(r.left.records.map(v=>v.version_id)),b=new Set(r.right.records.map(v=>v.version_id));
   const exact=(actual:string[],expected:string[])=>Array.isArray(actual)&&JSON.stringify([...actual].sort())===JSON.stringify(expected.sort());
   if(!exact(r.shared_observed_version_ids,[...a].filter(v=>b.has(v)))||
    !exact(r.left_only_observed_version_ids,[...a].filter(v=>!b.has(v)))||
    !exact(r.right_only_observed_version_ids,[...b].filter(v=>!a.has(v))))throw Error('invalid observed sets');
   setData(r);
  }).catch(()=>{if(!c.signal.aborted)setError(true)});
  return ()=>c.abort();
 },[release,entity,as_of,from,to,certainty,secondYear,secondFrom,secondTo,retry]);
 if(error)return <p role="alert">تعذر تحميل المقارنة المؤرخة. <button onClick={()=>setRetry(n=>n+1)}>إعادة المقارنة</button></p>;
 if(!data)return <p role="status">جارٍ تحميل جانبي ملف الكيان…</p>;
 return <>
 <p data-testid="entity-comparison-status" role="status">{data.shared_observed_version_ids.length} نسخة سجل مشتركة · {data.complete?'انتهت الصفحتان المطابقتان':'مقارنة جزئية؛ توجد صفحات أخرى'}</p>
 <p className="muted">اختلاف النسخ المعروضة ليس إثباتًا لتغير الهوية أو زوال العلاقة، والاشتراك لا يثبت الاستمرار بين الزمنين. الحد 25 شاهدًا لكل جانب؛ لا تعميم من الصفحات الأولى.</p>
 <div className="discovery-grid">{([['أ',data.left,time],['ب',data.right,other]] as const).map(([label,p,t])=><section key={label} data-testid={label==='أ'?'entity-comparison-left':'entity-comparison-right'} aria-label={'ملف الكيان الجانب '+label}>
 <h4>الجانب {label} · {timeLabel(t)}</h4><p>{p.records.length} شاهدًا معروضًا{p.complete?' · انتهت الصفحات المطابقة':' · صفحة أولى جزئية'}</p>
 {!p.records.length&&<p>لا توجد شواهد مطابقة في الجانب المعروض؛ لا يعني ذلك غياب الكيان.</p>}
 {Object.entries(dimensions).map(([id,title])=>{
  const records=p.records.filter(v=>v.dimension===id);
  return records.length>0&&<section key={id} data-dimension={id}><h5>{title}</h5><ul className="items">{records.map(row=><li key={row.version_id} data-shared={data.shared_observed_version_ids.includes(row.version_id)?'true':'false'}><small>{data.shared_observed_version_ids.includes(row.version_id)?'نسخة سجل مشتركة':'شوهد في هذا الجانب المعروض فقط'}</small><ul><Evidence row={row} entity={entity} release={release}/></ul></li>)}</ul></section>;
 })}
 </section>)}</div>
 </>;
}
function EntityComparison(props:Props){
 const [target,setTarget]=useState<TimeFilter|null>(null),[open,setOpen]=useState(false),[mode,setMode]=useState<'year'|'period'|'geological'>('year');
 const [year,setYear]=useState(''),[era,setEra]=useState('CE'),[window,setWindow]=useState<DiscoveryWindow>(''),[geoWindow,setGeoWindow]=useState(''),[error,setError]=useState('');
 function submit(e:FormEvent){
  e.preventDefault();setError('');
  try{
   let t:TimeFilter;
   if(mode==='geological'){
    const bounds=geologicalWindowBounds(geoWindow);if(!bounds)throw Error('اختر نافذة جيولوجية.');
    t=bounds;
   }else if(mode==='period'){
    const bounds=calendarWindowBounds(window);if(!bounds)throw Error('اختر فترة تقويمية.');
    t=bounds;
   }else{
    const s=year.trim().replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776));
    if(!/^[0-9]{1,31}$/.test(s)||BigInt(s)===0n)throw Error('أدخل سنة تاريخية صحيحة.');
    const n=era==='BCE'?1n-BigInt(s):BigInt(s);if(n>10n**30n||n<-(10n**30n))throw Error('السنة خارج نطاق التخزين.');
    t={as_of:n.toString()};
   }
   if((props.time.as_of??props.time.from)===(t.as_of??t.from)&&(props.time.as_of??props.time.to)===(t.as_of??t.to))throw Error('اختر زمنًا مختلفًا.');
   setTarget(t);
  }catch(e){setError((e as Error).message);}
 }
 return <section aria-label="مقارنة ملف الكيان عبر الزمن" data-testid="entity-profile-comparison">
 <h4>قارن شواهد الكيان في زمن آخر</h4>
 <p>الزمن الأول: {timeLabel(props.time)} · الإصدار واليقين نفسيهما.</p>
 {target?<><button className="secondary" onClick={()=>setTarget(null)}>غيّر زمن ملف الكيان</button><button className="secondary" onClick={()=>{setTarget(null);setOpen(false);}}>إغلاق مقارنة ملف الكيان</button><ComparisonResults key={JSON.stringify(target)} {...props} other={target}/></>:<>
 <button className="secondary" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'إخفاء خيارات ملف الكيان':'قارن ملف الكيان عبر الزمن'}</button>
 {open&&<form onSubmit={submit}><label>نوع الزمن الثاني<select aria-label="نوع زمن ملف الكيان" value={mode} onChange={e=>{setMode(e.target.value as typeof mode);setError('');}}><option value="year">سنة</option><option value="period">فترة تقويمية</option><option value="geological">نافذة جيولوجية تقريبية</option></select></label>
 {mode==='year'?<><label>سنة ملف الكيان<input aria-label="سنة ملف الكيان" inputMode="numeric" maxLength={31} value={year} onChange={e=>setYear(e.target.value)}/></label><label>تقويم ملف الكيان<select aria-label="تقويم ملف الكيان" value={era} onChange={e=>setEra(e.target.value)}><option value="CE">ميلادي</option><option value="BCE">قبل الميلاد</option></select></label></>:mode==='geological'?<><GeologicalWindowSelect name="نافذة مقارنة ملف الكيان" value={geoWindow} onChange={setGeoWindow}/><p className="muted">المقارنة تخص الشواهد المطابقة للنوافذ، لا تثبت الاستمرار أو الزوال.</p></>:<label>فترة ملف الكيان<select aria-label="فترة ملف الكيان" value={window} onChange={e=>setWindow(e.target.value as DiscoveryWindow)}><option value="">اختر فترة</option>{timeWindows.filter(w=>w.scale!=='deep').map(w=><option key={w.id} value={w.id}>{w.label}</option>)}</select></label>}
 {error&&<p role="alert">{error}</p>}<button>اعرض مقارنة ملف الكيان</button></form>}</>}
 </section>;
}
export default function DatedEntityProfile(props:Props){
 const [open,setOpen]=useState(false),[scope,setScope]=useState<Scope>('all');
 return <section aria-label="ملف شواهد الكيان المؤرخة" data-testid="dated-entity-profile">
 <h3>ملف الهوية عبر الشواهد المؤرخة</h3>
 <p className="muted">ادعاءات صريحة مرتبطة بالكيان، وليست جميعها عن موضع الخلية أو حضور الكيان فيها. لا تُنسب الأسماء غير المؤرخة إلى الزمن، ولا تدل مطابقة الفترة على الاستمرار طوالها. هذا العرض ليس حكمًا على الهوية ولا إثباتًا للسبب.</p>
 <button className="secondary" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'إخفاء ملف الشواهد المؤرخة':'استكشف ملف الشواهد المؤرخة'}</button>
 {open&&<><label>عدسة الشواهد والعوامل<select aria-label="عدسة الشواهد والعوامل" value={scope} onChange={e=>setScope(e.target.value as Scope)}>{Object.entries(scopeLabels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><p className="muted">العدسة تستعمل نوع الادعاء المسجل، لا تستنتج تفسيرًا أو فرضية من النص أو من موقف المرجع. المقارنة الزمنية تشمل جميع أنواع الشواهد.</p><ProfileResults key={JSON.stringify([props.release,props.entity,props.time,scope])} {...props} scope={scope}/><EntityComparison key={'compare:'+JSON.stringify([props.release,props.entity,props.time])} {...props}/></>}
 </section>;
}
