import {useEffect,useState} from 'react';
import {get,type TimeFilter} from './api';
import type {H3DatedPointRecord} from './H3Display';

const dimensions:Record<string,string>={
 names:'الأسماء المؤرخة',spatial_context:'السياق المكاني',people_and_settlement:'السكان والاستيطان',
 mobility_and_connections:'الحركة والاتصال',economy_and_connections:'الاقتصاد والاتصال',
 authority_and_institutions:'السلطة والمؤسسات',founding_and_institutions:'التأسيس والمؤسسات',
 works_and_culture:'الأعمال والثقافة',knowledge_transmission:'انتقال المعرفة',
 events_and_participation:'الأحداث والمشاركة',explicit_connections:'الاتصالات الصريحة',
 attributed_influence:'التأثير المنسوب',attestations:'الشواهد',
};
const predicates:Record<string,string>={
 NAME:'اسم',LOCATED_IN:'يقع في',BORN_IN:'وُلد في',LIVED_IN:'أقام في',
 TRAVELED_TO:'انتقل إلى',TRADED_WITH:'تاجر مع',GOVERNED_BY:'حُكم بواسطة',
 FOUNDED:'أسس',AUTHORED:'ألّف',STUDIED_UNDER:'تتلمذ على',PARTICIPATED_IN:'شارك في',
 CONNECTED_TO:'اتصل بـ',INFLUENCED:'أثّر في (ادعاء منسوب)',ATTESTED_BY:'يشهد له',
};
const expectedDimension:Record<string,string>={
 NAME:'names',LOCATED_IN:'spatial_context',BORN_IN:'people_and_settlement',LIVED_IN:'people_and_settlement',
 TRAVELED_TO:'mobility_and_connections',TRADED_WITH:'economy_and_connections',GOVERNED_BY:'authority_and_institutions',
 FOUNDED:'founding_and_institutions',AUTHORED:'works_and_culture',STUDIED_UNDER:'knowledge_transmission',
 PARTICIPATED_IN:'events_and_participation',CONNECTED_TO:'explicit_connections',INFLUENCED:'attributed_influence',ATTESTED_BY:'attestations',
};
const stances:Record<string,string>={supports:'مؤيد',contradicts:'معارض',context:'سياق'};
type RecordRow=Omit<H3DatedPointRecord,'points'>&{language?:string;dimension:string;direction:'in'|'out'|'self';interpretation:string};
type Page={release_id:string;entity_id:string;as_of:string|null;from:string|null;to:string|null;certainty:string;
 records:RecordRow[];next_after:string|null;complete:boolean;profile_semantics:'explicit_dated_assertions_only';
 identity_classification_asserted:false;historical_change_asserted:false;causality_asserted:false;knowledge_coverage:'not_assessed'};
type Props={release:string;entity:string;time:TimeFilter};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function validRow(r:RecordRow,entity:string){
 const out=r.subject_id===entity,inside=r.object_id===entity;
 return uuid.test(r.version_id)&&uuid.test(r.claim_id)&&uuid.test(r.subject_id)&&
  (!r.object_id||uuid.test(r.object_id))&&(out||inside)&&r.direction===(out&&inside?'self':out?'out':'in')&&
  !!expectedDimension[r.predicate]&&r.dimension===expectedDimension[r.predicate]&&
  r.interpretation===(r.predicate==='NAME'?'explicit_name_claim':r.predicate==='INFLUENCED'?'explicit_influence_claim_not_causal_proof':'explicit_relation_claim')&&!!r.temporal;
}
function Evidence({row,entity}:{row:RecordRow;entity:string}){
 const t=row.temporal;
 return <li data-testid="dated-profile-record" data-claim={row.claim_id} data-direction={row.direction}>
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
 {row.predicate==='INFLUENCED'&&<p className="note">هذا ادعاء تأثير صريح؛ لا يثبت السببية بمجرد تسجيله أو مطابقته للزمن.</p>}
 {!!row.references?.length&&<ul>{row.references.map((r,i)=><li key={r.source_version_id+':'+i}>{r.title}{r.locator&&<small>{r.locator}</small>}{r.stance&&<small>{stances[r.stance]??r.stance}</small>}</li>)}</ul>}
 {!row.references?.length&&<p className="muted">لا مراجع عامة معروضة لهذا السجل.</p>}
 </li>;
}
function ProfileResults({release,entity,time}:Props){
 const [records,setRecords]=useState<RecordRow[]>([]),[cursor,setCursor]=useState<string|null>(null);
 const [request,setRequest]=useState<{after:string|null;attempt:number}>({after:null,attempt:0});
 const [loading,setLoading]=useState(true),[error,setError]=useState(false),[started,setStarted]=useState(false),[complete,setComplete]=useState(false);
 const {as_of,from,to,certainty='any'}=time;
 useEffect(()=>{
  const c=new AbortController();setLoading(true);setError(false);
  get<Page>('/api/v1/entities/'+encodeURIComponent(entity)+'/dated-profile',{release,as_of,from,to,certainty,after:request.after??undefined},c.signal).then(r=>{
   if(c.signal.aborted)return;
   if(r.release_id!==release||r.entity_id!==entity||r.as_of!==(as_of??null)||r.from!==(from??null)||r.to!==(to??null)||r.certainty!==certainty||
    r.profile_semantics!=='explicit_dated_assertions_only'||r.identity_classification_asserted!==false||r.historical_change_asserted!==false||r.causality_asserted!==false||
    r.knowledge_coverage!=='not_assessed'||!Array.isArray(r.records)||r.records.length>25||r.records.some(v=>!validRow(v,entity))||
    new Set(r.records.map(v=>v.version_id)).size!==r.records.length||r.complete!==(r.next_after===null)||
    (!r.complete&&(!r.next_after||!uuid.test(r.next_after)||r.next_after===request.after)))throw Error('profile context mismatch');
   setRecords(prev=>[...prev,...r.records.filter(v=>!prev.some(p=>p.version_id===v.version_id))]);
   setCursor(r.next_after);setComplete(r.complete);setStarted(true);
  }).catch(()=>{if(!c.signal.aborted)setError(true)}).finally(()=>{if(!c.signal.aborted)setLoading(false)});
  return ()=>c.abort();
 },[release,entity,as_of,from,to,certainty,request]);
 return <>
 <p>الكيان: <small dir="ltr">{entity}</small></p>
 <p>المطابقة الزمنية: {certainty==='certain'?'مؤكدة ضمن الحدود المسجلة':certainty==='possible'?'محتملة ضمن الحدود المسجلة':'مؤكدة أو محتملة ضمن الحدود المسجلة'}</p>
 {started&&<p role="status" data-testid="dated-profile-status">{records.length} شاهدًا · {complete?'انتهت صفحات الشواهد المطابقة':'نتيجة جزئية'}</p>}
 {complete&&!records.length&&<p>لا توجد شواهد مطابقة ضمن هذه الفئة والإصدار؛ لا يعني ذلك غياب الكيان أو الظاهرة.</p>}
 {Object.entries(dimensions).map(([key,label])=>{
  const group=records.filter(r=>r.dimension===key);
  return group.length>0&&<section key={key} data-dimension={key}><h4>{label}</h4><ul className="items">{group.map(row=><Evidence key={row.version_id} row={row} entity={entity}/>)}</ul></section>;
 })}
 {started&&<p className="muted">الأبعاد غير المعروضة لم تظهر فيها شواهد في الصفحات المحملة؛ لا تصنيف ثابت ولا درجة هوية أو استنتاج تحول.</p>}
 {error&&<p role="alert">تعذر تحميل ملف الشواهد المؤرخة أو مطابقة سياقه.</p>}
 {loading&&<p role="status">جارٍ تحميل شواهد الكيان…</p>}
 {!complete&&!loading&&<button className="secondary" onClick={()=>setRequest(p=>({after:cursor,attempt:p.attempt+1}))}>{error?'إعادة تحميل شواهد الكيان':'المزيد من شواهد الكيان'}</button>}
 </>;
}
export default function DatedEntityProfile(props:Props){
 const [open,setOpen]=useState(false);
 return <section aria-label="ملف شواهد الكيان المؤرخة" data-testid="dated-entity-profile">
 <h3>ملف الهوية عبر الشواهد المؤرخة</h3>
 <p className="muted">ادعاءات صريحة مرتبطة بالكيان، وليست جميعها عن موضع الخلية أو حضور الكيان فيها. لا تُنسب الأسماء غير المؤرخة إلى الزمن، ولا تدل مطابقة الفترة على الاستمرار طوالها. هذا العرض ليس حكمًا على الهوية ولا إثباتًا للسبب.</p>
 <button className="secondary" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'إخفاء ملف الشواهد المؤرخة':'استكشف ملف الشواهد المؤرخة'}</button>
 {open&&<ProfileResults key={JSON.stringify([props.release,props.entity,props.time])} {...props}/>}
 </section>;
}
