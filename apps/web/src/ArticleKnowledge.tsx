import {useEffect,useRef,useState} from 'react';
import {get,type Entity,type Claim,type Name} from './api';
import LiteraryRelations,{literaryKindLabels} from './LiteraryRelations';
import TextExcerpts from './TextExcerpts';
import TextReadings from './TextReadings';
import RockUnitTimeExplorer from './RockUnitTimeExplorer';

export type KnowledgeLink={entity_id:string;kind:string;name:string;name_version_id:string;section:string};
type NameClaim=Claim & {claim_id:string;version_id:string;subject_id:string;predicate:string};
const stanceLabels:Record<string,string>={supports:'يدعم الادعاء',contradicts:'يعارض الادعاء',context:'يوفر سياقًا للادعاء'};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const kinds=new Set(['Person','Work','Artifact','Concept','Manuscript','Institution','Taxon','Place','RockUnit','Community','Event','Route']);
export default function ArticleKnowledge({release,links,sections,dated}:{release:string;links:KnowledgeLink[];sections:string[];dated:boolean}){
 const [selected,setSelected]=useState<string|null>(null),[loaded,setLoaded]=useState<{entity:Entity;name:Name;claim:NameClaim;section:string|null}|null>(null),[error,setError]=useState(false),[attempt,setAttempt]=useState(0);
 const heading=useRef<HTMLHeadingElement>(null),origin=useRef<HTMLButtonElement|null>(null);
 const visible=links.filter(l=>uuid.test(l.entity_id)&&uuid.test(l.name_version_id)&&kinds.has(l.kind)&&sections.includes(l.section)&&typeof l.name==='string'&&l.name.length>0);
 const entity=loaded?.entity.release_id===release&&loaded.entity.entity_id===selected?loaded.entity:null;
 useEffect(()=>{
  setLoaded(null);setError(false);if(!selected)return;
  const c=new AbortController();
  (async()=>{
   const e=await get<Entity>('/api/v1/entities/'+selected,{release,include_text_excerpts:'true',include_text_readings:'true'},c.signal);
   if(e.release_id!==release||e.entity_id!==selected||!kinds.has(e.kind)||!e.names.length)throw Error('entity context mismatch');
   const link=visible.find(l=>l.entity_id===selected);
   const n=link?e.names.find(n=>n.version_id===link.name_version_id&&n.name===link.name):(e.names.find(n=>n.lang==='ar')??e.names[0]);
   if(!n||!uuid.test(n.claim_id)||!uuid.test(n.version_id)||(link&&e.kind!==link.kind))throw Error('association no longer available');
   const d=await get<{release_id:string;claim:NameClaim}>('/api/v1/claims/'+n.claim_id,{release},c.signal);
   if(d.release_id!==release||d.claim?.claim_id!==n.claim_id||d.claim.version_id!==n.version_id||d.claim.subject_id!==selected||d.claim.predicate!=='NAME')throw Error('claim context mismatch');
   if(!c.signal.aborted)setLoaded({entity:e,name:n,claim:d.claim,section:link?.section??null});
  })().catch(()=>{if(!c.signal.aborted)setError(true)});
  return ()=>c.abort();
 // Links and sections belong to the same immutable article response; parent key changes with release/article.
 },[release,selected,attempt,links]);
 useEffect(()=>{if(entity)heading.current?.focus({preventScroll:true});},[entity]);
 if(!visible.length)return null;
 return <section aria-label="كيانات المقال المعرفية" data-testid="article-knowledge">
 <h3>استكشف المعرفة في هذا المقال</h3>
 <p className="muted">إحالات تحريرية من الأقسام المعروضة؛ لا تعني وجود الكيان في موضع المقال أو زمنه.{dated?' هذه قراءة سياقية خارج المطابقة الزمنية.':''}</p>
 <ul className="items">{visible.map(l=><li key={l.entity_id}><button aria-pressed={selected===l.entity_id} onClick={e=>{origin.current=e.currentTarget;setSelected(l.entity_id)}}>{l.name}<small>{literaryKindLabels[l.kind]} · {l.section}</small></button></li>)}</ul>
 {selected&&<section aria-label="بطاقة الكيان داخل المقال">
 <button className="secondary" onClick={()=>{setSelected(null);origin.current?.focus();}}>العودة إلى قراءة المقال</button>
 {error?<p role="alert">الكيان غير متاح في هذا الإصدار. <button onClick={()=>setAttempt(x=>x+1)}>إعادة المحاولة</button></p>:!entity?<p role="status">جارٍ تحميل الكيان…</p>:<>
 <h4 tabIndex={-1} ref={heading}>{loaded?.name.name}</h4>
 <p className="muted">{literaryKindLabels[entity.kind]}{loaded?.section?' · '+loaded.section:''}</p>
 {loaded?.claim.scientific_note&&<section aria-label="السياق العلمي" data-testid="article-knowledge-note"><h5>السياق العلمي وحدود الدلالة</h5><p>{loaded.claim.scientific_note}</p></section>}
 {!!loaded?.claim.references?.length&&<details><summary>مراجع الكيان</summary><ul>{loaded.claim.references.map((r,i)=><li key={r.source_version_id+':'+i}>{r.title}{r.locator&&<small>{r.locator}</small>}{r.stance&&Object.prototype.hasOwnProperty.call(stanceLabels,r.stance)&&<small>صلة المرجع: {stanceLabels[r.stance]}</small>}</li>)}</ul></details>}
 <TextExcerpts entity={entity}/>
 <TextReadings entity={entity}/>
 <LiteraryRelations key={release+':'+entity.entity_id} entity={entity} onEntity={setSelected}/>
 {entity.kind==='RockUnit'&&<RockUnitTimeExplorer key={release+':'+entity.entity_id} release={release} entity={entity.entity_id}/>}
 </>}
 </section>}
 </section>;
}
