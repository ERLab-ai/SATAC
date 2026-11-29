import {useEffect,useMemo,useState} from 'react';
import {get,type ArticleSummary,type CellMetric} from './api';
import {eraLabels} from './legacyVisuals';
import {placeDefinitions} from './placeDefinitions';

export function containsReferenceAnchor(cell:CellMetric,point:unknown):boolean{
 if(!Array.isArray(point)||point.length!==2||!point.every(v=>typeof v==='number'&&Number.isFinite(v)))return false;
 const [x,y]=point;
 if(x< -180||x>180||y< -90||y>90)return false;
 const r=cell.radius*.36,cx=cell.c*1.5*r-180,cy=90-(cell.t+(cell.c%2)*.5)*Math.sqrt(3)*r;
 const dx=Math.abs(x-cx),dy=Math.abs(y-cy),eps=1e-10;
 return dy<=Math.sqrt(3)*r/2+eps&&dx+dy/Math.sqrt(3)<=r+eps;
}
export function referenceTopics(rows:ArticleSummary[],cell:CellMetric,lens:string,theme:string){
 return rows.filter(a=>containsReferenceAnchor(cell,a.location)
  &&(theme==='all'||a.eras.includes(theme))
  &&(lens==='all'||(placeDefinitions.category_roots[a.category]??[]).includes(lens)));
}
export default function PlaceCard({row,release,active,theme,dated,lens,onLens,onArticle}:{row:CellMetric;release:string;active:boolean;theme:string;dated:boolean;lens:string;onLens:(v:string)=>void;onArticle:(id:string)=>void}){
 const [catalog,setCatalog]=useState<{release:string;rows:ArticleSummary[]}|null>(null);
 const [error,setError]=useState('');
 useEffect(()=>{
   if(!active||!release||dated||catalog?.release===release)return;
   const c=new AbortController();setError('');
   get<{release_id:string;articles:ArticleSummary[]}>('/api/v1/articles',{release,era:'all'},c.signal).then(r=>{
     if(c.signal.aborted)return;
     if(r.release_id!==release){setError('تعذر مطابقة الإصدار.');return;}
     setCatalog({release,rows:r.articles});
   }).catch(()=>{if(!c.signal.aborted)setError('تعذر تحميل القصص المتاحة.');});
   return ()=>c.abort();
 },[active,release,dated,catalog]);
 const rows=useMemo(()=>dated||catalog?.release!==release?[]:referenceTopics(catalog.rows,row,lens,theme),[dated,catalog,release,row,lens,theme]);
 const ready=catalog?.release===release;
 return <section className="place-card" aria-label="استكشاف المكان" data-testid="place-card">
   <h3>استكشف المكان عبر الزمن</h3>
   <p>موضوعات ثقافية مرتبطة بمعالم داخل الخلية، وليست إثباتًا لوقوع أحداثها فيها.</p>
   <label>عدسة المعرفة<select aria-label="عدسة المعرفة" value={lens} onChange={e=>onLens(e.target.value)}>
     <option value="all">جميع المجالات</option>{placeDefinitions.domains.map(d=><option key={d.id} value={d.id}>{d.label}</option>)}
   </select></label>
   <p data-testid="place-era">{dated?'سنة محددة · لا تُسند المقالات الموضوعية إلى سنة بعينها':eraLabels[theme]??theme}</p>
   {dated?<p>غيّر الفترة إلى حقبة موضوعية لاستكشاف المقالات المرجعية.</p>:error?<p role="alert">{error}</p>:!ready?<p role="status">جارٍ تحميل القصص…</p>:<>
     <p data-testid="place-topic-count">{rows.length} موضوعًا مرجعيًا</p>
     {!rows.length&&<p>لا توجد مقالات مرجعية مطابقة في هذا الإصدار والنطاق. لا يعني ذلك غياب المعرفة أو الظواهر.</p>}
     <ul className="items">{rows.map(a=><li key={a.id}><button data-testid="place-topic" onClick={()=>onArticle(a.id)}>{a.title}<small>{a.category}</small></button></li>)}</ul>
   </>}
 </section>;
}
