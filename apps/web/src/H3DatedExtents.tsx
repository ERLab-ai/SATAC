import {useEffect,useState} from 'react';
import {loadH3DatedExtents,type H3DatedExtentRecord} from './H3Display';
import {NamedClaim} from './H3DatedPoints';
type Props={cell:string;release:string;asOf?:string;from?:string;to?:string;certainty:string};
function ExtentResults({cell,release,asOf,from,to,certainty}:Props){
 const [records,setRecords]=useState<H3DatedExtentRecord[]>([]),[cursor,setCursor]=useState<string|null>(null);
 const [request,setRequest]=useState<{after:string|null;attempt:number}>({after:null,attempt:0});
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[complete,setComplete]=useState(false),[started,setStarted]=useState(false);
 const [scanned,setScanned]=useState(0),[skipped,setSkipped]=useState(0);
 useEffect(()=>{
  const c=new AbortController();setLoading(true);setError('');
  loadH3DatedExtents(cell,release,{as_of:asOf,from,to,certainty},request.after,c.signal).then(r=>{
   if(c.signal.aborted)return;
   if(r.release_id!==release||r.cell_id!==cell||r.as_of!==(asOf??null)||r.from!==(from??null)||r.to!==(to??null)||r.certainty!==certainty||r.role!=='dated_claim_reference_extent'||r.geometry_model!=='regional_spherical_intersection_v1'||r.coverage!=='supported_regional_lines_and_areas_only'||r.local_presence_asserted!==false||r.complete!==(r.next_after===null)||(!r.complete&&r.next_after===request.after))throw Error('context mismatch');
   setRecords(prev=>[...prev,...r.records]);setCursor(r.next_after);setComplete(r.complete);setStarted(true);
   setScanned(n=>n+r.scanned_candidates);setSkipped(n=>n+r.unsupported_extents);
  }).catch(e=>{if(!c.signal.aborted)setError(e instanceof Error&&e.message==='HTTP 422'?'هذا النموذج الإقليمي لا يدعم الخلية أو المعاملات المختارة.':'تعذر تحميل تقاطعات النطاقات والمسارات.');}).finally(()=>{if(!c.signal.aborted)setLoading(false);});
  return ()=>c.abort();
 },[cell,release,asOf,from,to,certainty,request]);
 return <>
 {started&&<p role="status">{records.length} سجلًا مطابقًا · فُحص {scanned} سجلًا مؤرخًا · {complete?'انتهى فحص المرشحين':'نتيجة جزئية'}</p>}
 {skipped>0&&<p role="status">استُبعدت {skipped} هندسة خارج حدود النموذج؛ لا تغطي النتيجة جميع النطاقات.</p>}
 {complete&&!records.length&&<p>لا توجد تقاطعات ضمن الهندسات المدعومة التي فُحصت؛ لا يعني ذلك غياب الظواهر.</p>}
 <ul className="items">{records.map(r=><NamedClaim key={r.version_id} record={r} release={release} time={{as_of:asOf,from,to,certainty}}/>)}</ul>
 {error&&<p role="alert">{error}</p>}
 {loading&&<p role="status">جارٍ فحص الهندسات المؤرخة…</p>}
 {!complete&&!loading&&<button className="secondary" onClick={()=>setRequest(p=>({after:cursor,attempt:p.attempt+1}))}>{error?'إعادة فحص النطاقات':'متابعة فحص النطاقات'}</button>}
 </>;
}
export default function H3DatedExtents(props:Props){
 const [open,setOpen]=useState(false);
 return <section aria-label="النطاقات والمسارات المؤرخة" data-testid="h3-dated-extents">
 <h3>النطاقات والمسارات المؤرخة</h3>
 <p className="muted">نموذج تقاطع كروي إقليمي تجريبي؛ يفسر رؤوس الهندسة العامة كأقواس دائرية عظمى، ولا يغير هندسة المصدر. قد يقتصر التقاطع على الحد، ولا يثبت حضورًا أو سيادةً أو استمرارًا. لا يدعم الخلايا الخشنة أو القطبية أو القريبة من خط التاريخ، ولا الهندسات واسعة الامتداد.</p>
 <button className="secondary" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'إخفاء تقاطعات النطاقات':'استكشف النطاقات والمسارات المؤرخة'}</button>
 {open&&<ExtentResults {...props}/>}
 </section>;
}
