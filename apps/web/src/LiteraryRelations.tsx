import {useEffect,useState} from 'react';
import {get,type Claim,type Entity} from './api';

export const literaryKindLabels:Record<string,string>={Person:'شخصية',Work:'عمل معرفي أو أدبي',Artifact:'شاهد مادي',Concept:'مفهوم',Manuscript:'مخطوط',Institution:'مؤسسة',Taxon:'وحدة تصنيف حيوية',Place:'موضع جغرافي',RockUnit:'وحدة صخرية طبقية',Community:'جماعة',Event:'حدث',Route:'طريق تاريخي'};
type Predicate='AUTHORED'|'ATTESTED_BY'|'TAXON_PARENT'|'TAXON_RECORDED_IN'|'TAXON_USES_HABITAT'|'DEPOSITION_AGE'|'PARTICIPATED_IN';
type Relation=Claim&{claim_id:string;version_id:string;subject_id:string;object_id:string;predicate:Predicate;temporal?:{original_text?:string}};
type Page={release_id:string;claims:Relation[];next_after:string|null};
type Row={relation:Relation;target:Entity|null};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const predicates:Record<string,Predicate[]>={Person:['AUTHORED','ATTESTED_BY'],Work:['AUTHORED','ATTESTED_BY'],Artifact:['ATTESTED_BY'],Manuscript:['ATTESTED_BY'],Taxon:['TAXON_PARENT','TAXON_RECORDED_IN','TAXON_USES_HABITAT'],RockUnit:['DEPOSITION_AGE'],Community:['PARTICIPATED_IN'],Event:['PARTICIPATED_IN','ATTESTED_BY'],Route:['ATTESTED_BY']};
function label(r:Relation,id:string){
 if(r.predicate==='PARTICIPATED_IN')return r.subject_id===id?'شارك في':'شارك فيه';
 if(r.predicate==='DEPOSITION_AGE')return r.subject_id===id?'عمر ترسيب الطبقات المدروسة':'طبقات منسوبة إلى هذا العمر';
 if(r.predicate==='TAXON_USES_HABITAT')return r.subject_id===id?'يستخدم نوع الموئل':'يستخدمه نوع حيوي';
 if(r.predicate==='TAXON_RECORDED_IN')return r.subject_id===id?'سُجل ضمن نطاق دراسة':'سُجل في نطاق الدراسة';
 if(r.predicate==='TAXON_PARENT')return r.subject_id===id?'يندرج تصنيفيًا ضمن':'يضم تصنيفيًا';
 return r.predicate==='AUTHORED'?(r.subject_id===id?'ألّف':'المؤلف'):
  (r.subject_id===id?'يشهد عليه':'يشهد على');
}
function RelationList({entity,predicate,onEntity}:{entity:Entity;predicate:Predicate;onEntity:(id:string)=>void}){
 const {release_id:release,entity_id:id}=entity;
 const [rows,setRows]=useState<Row[]>([]),[next,setNext]=useState<string|null>(null),[request,setRequest]=useState<{after:string|null;attempt:number}>({after:null,attempt:0});
 const [loading,setLoading]=useState(true),[error,setError]=useState(false),[loaded,setLoaded]=useState(false);
 useEffect(()=>{
  const c=new AbortController();setLoading(true);setError(false);
  (async()=>{
   const p=await get<Page>('/api/v1/relations',{release,entity_id:id,direction:'both',predicate,limit:'10',after:request.after??undefined},c.signal);
   if(p.release_id!==release||!Array.isArray(p.claims)||p.claims.length>10||p.claims.some(r=>r.predicate!==predicate||!uuid.test(r.claim_id)||!uuid.test(r.version_id)||!uuid.test(r.subject_id)||!uuid.test(r.object_id)||(r.subject_id!==id&&r.object_id!==id))||
    new Set(p.claims.map(r=>r.version_id)).size!==p.claims.length||
    (p.next_after!==null&&(!uuid.test(p.next_after)||p.next_after===request.after||p.claims.at(-1)?.version_id!==p.next_after)))throw Error('relation context mismatch');
   const targets=new Map<string,Promise<Entity|null>>();
   const page=await Promise.all(p.claims.map(async relation=>{
    const targetId=relation.subject_id===id?relation.object_id:relation.subject_id;
    if(!targets.has(targetId))targets.set(targetId,get<Entity>('/api/v1/entities/'+targetId,{release},c.signal).then(e=>{
     if(e.release_id!==release||e.entity_id!==targetId||!e.names.length)throw Error('target context mismatch');
     return e;
    }).catch(e=>{if(e instanceof Error&&e.message==='HTTP 404')return null;throw e;}));
    return {relation,target:await targets.get(targetId)!};
   }));
   if(!c.signal.aborted){setRows(prev=>[...prev,...page.filter(r=>!prev.some(v=>v.relation.version_id===r.relation.version_id))]);setNext(p.next_after);setLoaded(true);}
  })().catch(()=>{if(!c.signal.aborted)setError(true)}).finally(()=>{if(!c.signal.aborted)setLoading(false)});
  return ()=>c.abort();
 },[release,id,predicate,request]);
 return <section aria-label={predicate==='AUTHORED'?'علاقات التأليف':predicate==='TAXON_PARENT'?'علاقات التصنيف الحيوي':predicate==='TAXON_RECORDED_IN'?'شواهد الوجود الحيوي':predicate==='TAXON_USES_HABITAT'?'علاقات الموائل':predicate==='DEPOSITION_AGE'?'عمر الترسيب':predicate==='PARTICIPATED_IN'?'علاقات المشاركة':'علاقات الشواهد'}>
 <h4>{predicate==='AUTHORED'?'التأليف':predicate==='TAXON_PARENT'?'التصنيف الحيوي بحسب المصدر':predicate==='TAXON_RECORDED_IN'?'شواهد الوجود بحسب الدراسة':predicate==='TAXON_USES_HABITAT'?'استخدام الموائل بحسب المصدر':predicate==='DEPOSITION_AGE'?'تأريخ الطبقات بحسب المصدر':predicate==='PARTICIPATED_IN'?'المشاركة بحسب المصدر':'الشواهد'}</h4>
 {loaded&&!rows.length&&<p>لا توجد علاقات من هذا النوع في النتائج المتاحة.</p>}
 <ul className="items">{rows.map(({relation:r,target})=>{
  const name=target?.names.find(n=>n.lang==='ar')?.name??target?.names[0]?.name;
  return <li key={r.version_id} data-testid="literary-relation">
   <p><strong>{label(r,id)}</strong></p>
   {target&&name?<button onClick={()=>onEntity(target.entity_id)}>{name}</button>:<p className="muted">الطرف المرتبط غير متاح في هذا الإصدار.</p>}
   <p className="muted">{r.temporal?.original_text??'لا تأريخ نصي مسجل للعلاقة'}</p>
   {(r.scientific_note||!!r.references?.length)&&<details><summary>السياق والمراجع</summary>
    {r.scientific_note&&<p>{r.scientific_note}</p>}
    <ul>{r.references?.map((ref,i)=><li key={ref.source_version_id+':'+i}>{ref.title}{ref.locator&&<small>{ref.locator}</small>}{ref.stance&&<small>{{supports:'مؤيد',contradicts:'معارض',context:'سياق'}[ref.stance]}</small>}</li>)}</ul>
   </details>}
  </li>;
 })}</ul>
 {loading&&<p role="status">جارٍ تحميل العلاقات…</p>}
 {error&&<p role="alert">تعذر تحميل العلاقات في الإصدار المحدد.</p>}
 {!loading&&(error||next)&&<button className="secondary" onClick={()=>setRequest(p=>({after:error?p.after:next,attempt:p.attempt+1}))}>{error?'إعادة المحاولة':'المزيد من العلاقات'}</button>}
 </section>;
}
export default function LiteraryRelations({entity,onEntity}:{entity:Entity;onEntity:(id:string)=>void}){
 const [open,setOpen]=useState(false);
 const supported=predicates[entity.kind];
 if(!supported)return null;
 return <section data-testid="literary-relations"><h3>{entity.kind==='Taxon'?'التصنيف الحيوي وشواهد الوجود والموائل':entity.kind==='RockUnit'?'التأريخ الجيولوجي':'الأعمال والشواهد المرتبطة'}</h3>
 <button className="secondary" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'إخفاء العلاقات المعرفية':'استكشف العلاقات المعرفية'}</button>
 {open&&<><p className="muted">علاقات صريحة في الإصدار المختار، دون افتراض موقع أو زمن من مجرد الارتباط.</p>{supported.map(predicate=><RelationList key={predicate} entity={entity} predicate={predicate} onEntity={onEntity}/>)}</>}
 </section>;
}
