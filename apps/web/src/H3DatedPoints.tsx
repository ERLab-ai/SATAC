import {useEffect,useState} from 'react';
import {loadH3DatedPoints,type H3DatedPointRecord,type H3DatedExtentRecord} from './H3Display';
import {get,type Entity,type TimeFilter} from './api';
import DatedEntityProfile from './DatedEntityProfile';
const predicates:Record<string,string>={BORN_IN:'موضع الميلاد',LIVED_IN:'موضع الإقامة',NAME:'اسم موضع أو كيان'};
const roles:Record<string,string>={location:'موضع',sovereignty:'سيادة',administration:'إدارة',influence:'نفوذ',claim:'مطالبة',trade:'تجارة',distribution:'توزع'};
export function NamedClaim({record,release,time}:{record:H3DatedPointRecord|H3DatedExtentRecord;release:string;time?:TimeFilter}){
 const [profileEntity,setProfileEntity]=useState<string|null>(null);
 const [name,setName]=useState(''),[object,setObject]=useState('');
 useEffect(()=>{
  const c=new AbortController();
  const resolve=(id:string,assign:(s:string)=>void)=>get<Entity>('/api/v1/entities/'+id,{release},c.signal).then(e=>{
   if(!c.signal.aborted&&e.release_id===release&&e.entity_id===id)assign(e.names.find(n=>n.lang==='ar')?.name??e.names[0]?.name??'');
  }).catch(()=>{});
  void resolve(record.subject_id,setName);if(record.object_id)void resolve(record.object_id,setObject);
  return ()=>c.abort();
 },[record,release]);
 return <li data-testid={'points' in record?'h3-dated-record':'h3-dated-extent'} data-claim={record.claim_id}>
 <strong>{name||'كيان معرفي'} · {predicates[record.predicate]??record.predicate}{object||record.object_text?' · '+(object||record.object_text):''}</strong>
 {record.temporal?.original_text&&<p>{record.temporal.original_text} · {record.temporal.precision_label}</p>}
 {record.scientific_note&&<p>{record.scientific_note}</p>}
 {'points' in record?<ul>{record.points.map((p,i)=><li key={i}>نقطة موضع مرتبطة بالسجل · {p.precision}{p.uncertainty_m!==undefined?' · '+p.uncertainty_m+' م':''}<small dir="ltr">{p.geometry.coordinates.join(', ')}</small></li>)}</ul>:<ul>{record.extents.map((g,i)=><li key={i}>{g.geometry_type.includes('Polygon')?'نطاق مساحي':'مسار خطي'} · {roles[g.role]??g.role} · {g.precision}{g.uncertainty_m!==undefined?' · '+g.uncertainty_m+' م':''}<small>تقاطع مرجعي قد يقتصر على الحد.</small></li>)}</ul>}
 {!!record.references?.length&&<p>المراجع المتاحة: {record.references.map(r=>r.title+(r.locator?' · '+r.locator:'')).join('؛ ')}</p>}
 {time&&<div><button className="secondary" aria-pressed={profileEntity===record.subject_id} onClick={()=>setProfileEntity(v=>v===record.subject_id?null:record.subject_id)}>ملف موضوع الشاهد</button>{record.object_id&&record.object_id!==record.subject_id&&<button className="secondary" aria-pressed={profileEntity===record.object_id} onClick={()=>setProfileEntity(v=>v===record.object_id?null:record.object_id!)}>ملف الطرف المرتبط</button>}{profileEntity&&<DatedEntityProfile key={profileEntity} release={release} entity={profileEntity} time={time}/>}</div>}
 </li>;
}
export default function H3DatedPoints({cell,release,asOf,from,to,certainty}:{cell:string;release:string;asOf?:string;from?:string;to?:string;certainty:string}){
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
 <ul className="items">{records.map(r=><NamedClaim key={r.version_id} record={r} release={release} time={{as_of:asOf,from,to,certainty}}/>)}</ul>
 {loading&&<p role="status">جارٍ تحميل الشواهد المؤرخة…</p>}
 {!complete&&!loading&&<button className="secondary" onClick={()=>setRequest(prev=>({after:cursor,attempt:prev.attempt+1}))}>{error?'إعادة المحاولة':'متابعة فحص الشواهد'}</button>}
 </section>;
}
