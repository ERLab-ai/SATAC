import type {Entity} from './api';

export default function TextReadings({entity}:{entity:Entity}){
 const rows=(entity.text_readings??[]).filter(r=>r.predicate==='TEXT_READING'&&r.subject_id===entity.entity_id&&r.language==='ar'&&typeof r.object_text==='string'&&r.object_text.trim()&&r.object_text.length<=16000);
 if(entity.kind!=='Work'||!rows.length)return null;
 return <section aria-label="قراءات النص" data-testid="text-readings">
 <h3>قراءات النص</h3>
 <p className="muted">كل قراءة مرتبطة بنسخة مصدر محددة؛ لا تعني اتفاق الروايات.</p>
 {rows.map(r=><details key={r.version_id} data-testid="text-reading">
 <summary>اقرأ المتن — {r.references?.[0]?.title??'قراءة نصية'}</summary>
 {r.scientific_note&&<p>{r.scientific_note}</p>}
 <ol lang="ar" dir="rtl" className="items">{r.object_text.split('\n\n').map((verse,i)=><li key={i} data-testid="reading-verse" style={{whiteSpace:'pre-line',textAlign:'center'}}>{verse}</li>)}</ol>
 {!!r.references?.length&&<details><summary>مصدر القراءة</summary><ul>{r.references.map((s,i)=><li key={s.source_version_id+':'+i}>{s.title}{s.locator&&<small>{s.locator}</small>}</li>)}</ul></details>}
 </details>)}
 {entity.text_readings_truncated&&<p className="muted">توجد قراءات إضافية؛ المعروض أول ثلاث قراءات فقط.</p>}
 </section>;
}
