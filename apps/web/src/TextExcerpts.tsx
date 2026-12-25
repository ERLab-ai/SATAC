import type {Entity} from './api';

export default function TextExcerpts({entity}:{entity:Entity}){
 const rows=(entity.text_excerpts??[]).filter(r=>r.predicate==='TEXT_EXCERPT'&&r.subject_id===entity.entity_id&&r.language==='ar'&&typeof r.object_text==='string'&&r.object_text.trim()&&r.object_text.length<=2000);
 if(!['Work','Artifact','Manuscript'].includes(entity.kind)||!rows.length)return null;
 return <section aria-label="مقتطفات النص" data-testid="text-excerpts">
 <h3>مقتطفات النص</h3>
 <p className="muted">نصوص قصيرة من قراءات محددة، لا تمثل طبعة كاملة ولا تثبت تاريخًا أو مكانًا للإنشاء.</p>
 {rows.map(r=><article key={r.version_id} data-testid="text-excerpt">
 <blockquote lang="ar" dir="rtl" style={{whiteSpace:'pre-line'}}>{r.object_text}</blockquote>
 {r.scientific_note&&<p>{r.scientific_note}</p>}
 {!!r.references?.length&&<details><summary>مصدر المقتطف</summary><ul>{r.references.map((s,i)=><li key={s.source_version_id+':'+i}>{s.title}{s.locator&&<small>{s.locator}</small>}</li>)}</ul></details>}
 </article>)}
 {entity.text_excerpts_truncated&&<p className="muted">توجد مقتطفات إضافية؛ المعروض أول عشرة فقط.</p>}
 </section>;
}
