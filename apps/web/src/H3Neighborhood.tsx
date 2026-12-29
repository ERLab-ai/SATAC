import {useEffect,useState} from 'react';
import {loadH3Neighborhood,type H3Neighbor,type H3Neighborhood as Neighborhood} from './H3Display';
import {placeDefinitions} from './placeDefinitions';

type Props={cell:string;release:string;theme:string;dated:boolean;lens:string;onNavigate:(target:H3Neighbor,fromResolution:number)=>void};
function Results({cell,release,theme,dated,lens,onNavigate}:Props){
 const [data,setData]=useState<Neighborhood|null>(null),[error,setError]=useState(false),[retry,setRetry]=useState(0);
 const era=dated?'all':theme;
 useEffect(()=>{
  const c=new AbortController();setData(null);setError(false);
  loadH3Neighborhood(cell,release,era,!dated,c.signal).then(r=>{
   if(c.signal.aborted)return;
   if(r.release_id!==release||r.cell_id!==cell||r.era!==era||r.grid_version!=='satac-h3-v1'||r.reference_included!==!dated||r.reference_role!=='reference_anchor_only'||r.scale_semantics!=='direct_center_reindex_not_containment'||r.knowledge_coverage!=='not_assessed'||r.local_presence_asserted!==false||r.temporal_extent_asserted!==false||r.cells.length<1||r.cells.length>7||r.cells[0].cell_id!==cell||r.scale_options.length>2)throw Error('context mismatch');
   setData(r);
  }).catch(()=>{if(!c.signal.aborted)setError(true);});
  return ()=>c.abort();
 },[cell,release,era,dated,retry]);
 if(error)return <div role="alert">تعذر تحميل الجوار والمقاييس. <button onClick={()=>setRetry(n=>n+1)}>إعادة المحاولة</button></div>;
 if(!data)return <p role="status">جارٍ تحميل الجوار…</p>;
 function count(row:H3Neighbor){return Object.entries(row.anchor_counts_by_category??{}).reduce((sum,[category,n])=>sum+(lens==='all'||(placeDefinitions.category_roots[category]??[]).includes(lens)?n:0),0);}
 return <>
 <p>المستوى {data.resolution} · {data.cells.length-1} خلايا مجاورة في الحلقة الأولى.</p>
 {!dated&&<p className="muted">عدد معالم المقالات المرجعية وفق العدسة والحقبة الموضوعية المختارة، من {data.scanned_articles} مادة مفحوصة{data.reference_truncated?' (فحص جزئي)':''}. لا يمثل اكتمال المعرفة أو غناها، ولا يثبت الحضور التاريخي.</p>}
 {dated&&<p className="muted">يُحفظ الزمن المختار عند الانتقال؛ لا تُعرض أعداد المقالات غير المؤرخة. تُحمّل شواهد كل خلية من جديد.</p>}
 <ul className="items">{data.cells.map((row,i)=><li key={row.cell_id} data-testid="h3-neighbor-row" data-cell={row.cell_id}>
 {i===0?<strong>الخلية الحالية</strong>:<button data-testid="h3-neighbor-open" onClick={()=>onNavigate(row,data.resolution)}>استكشف الخلية المجاورة {i}</button>}
 <small dir="ltr">{row.cell_id}</small>
 {!dated&&<p data-testid="h3-neighbor-anchor-count">{count(row)} معلم مقال مرجعي{data.reference_truncated?' · فحص جزئي':''}</p>}
 </li>)}</ul>
 <h4>اكتشف حول المركز نفسه بمقياس آخر</h4>
 <p className="muted">اختيار مباشر لخلية عند دقة أخرى من إحداثيات المركز، لا احتواء هرمي أو توريث معرفة. قد تختلف دقة شبكة العرض عن الخلية المختارة.</p>
 {data.scale_options.map(row=><button className="secondary" key={row.cell_id} data-testid={row.relation} onClick={()=>onNavigate(row,data.resolution)}>{row.relation==='coarser_center'?'مقياس أوسع':'مقياس أدق'} · المستوى {row.resolution}</button>)}
 </>;
}
export default function H3Neighborhood(props:Props){
 const [open,setOpen]=useState(false);
 return <section aria-label="الجوار والمقاييس" data-testid="h3-neighborhood">
 <h3>اكتشف ما حول المكان</h3>
 <button className="secondary" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'إخفاء الجوار والمقاييس':'استكشف الجوار والمقاييس'}</button>
 {open&&<Results key={[props.cell,props.release,props.theme,props.dated].join(':')} {...props}/>}
 </section>;
}
