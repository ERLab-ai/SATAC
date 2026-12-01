import {useEffect,useState} from 'react';

type Membership={basin_id:string;sample_count:number;sampled_area_km2:number;sampled_fraction:number};
type Profile={cell_id:string;sample_count:number;sampled_area_km2:number;assigned_samples:number;unassigned_samples:number;ambiguous_samples:number;unassigned_area_km2:number;ambiguous_area_km2:number;basin_memberships:Membership[]};
type Basin={basin_id:string;source_region:string;pfaf_id:string;next_down:string;endo_code:number;source_sub_area_km2:number};
type Loaded={profile:Profile;basins:Record<string,Basin>};
const PIN='3252345db85fcb23eca26cad2f0848b613966fc6e23dccbaef74196b6af43e39';
const num=(n:number,d=2)=>n.toLocaleString('ar',{maximumFractionDigits:d});
const area=(n:number)=>Number.isFinite(n)&&n>=0;
const count=(n:number)=>Number.isSafeInteger(n)&&n>=0;
const id=(s:unknown)=>typeof s==='string'&&/^[0-9]{10}$/.test(s);
function valid(p:Profile,basins:Record<string,Basin>,cell:string){
 if(!p||p.cell_id!==cell||!basins||typeof basins!=='object'||!Array.isArray(p.basin_memberships)||!count(p.sample_count)||p.sample_count===0||!area(p.sampled_area_km2)||p.sampled_area_km2===0)return false;
 if(![p.assigned_samples,p.unassigned_samples,p.ambiguous_samples].every(count)||p.assigned_samples+p.unassigned_samples+p.ambiguous_samples!==p.sample_count||![p.unassigned_area_km2,p.ambiguous_area_km2].every(area)||(p.unassigned_samples===0)!==(p.unassigned_area_km2===0)||(p.ambiguous_samples===0)!==(p.ambiguous_area_km2===0))return false;
 let assigned=0,total=p.unassigned_area_km2+p.ambiguous_area_km2;
 const seen=new Set<string>();
 for(const m of p.basin_memberships){
   if(!m||!id(m.basin_id)||seen.has(m.basin_id)||!count(m.sample_count)||m.sample_count===0||!area(m.sampled_area_km2)||m.sampled_area_km2===0||!area(m.sampled_fraction)||m.sampled_fraction===0||m.sampled_fraction>1||Math.abs(m.sampled_fraction-m.sampled_area_km2/p.sampled_area_km2)>2e-8+1e-6/p.sampled_area_km2)return false;
   const b=basins[m.basin_id];
   if(!b||b.basin_id!==m.basin_id||!['af','as','eu'].includes(b.source_region)||typeof b.pfaf_id!=='string'||!/^\d+$/.test(b.pfaf_id)||(b.next_down!=='0'&&!id(b.next_down))||!count(b.endo_code)||!area(b.source_sub_area_km2))return false;
   seen.add(m.basin_id);assigned+=m.sample_count;total+=m.sampled_area_km2;
 }
 return assigned===p.assigned_samples&&Math.abs(total-p.sampled_area_km2)<=(seen.size+3)*1e-6;
}
export default function H3HydroBASINSProfile({cell,resolution}:{cell:string;resolution:number}){
 const [attempt,setAttempt]=useState(0);
 const [state,setState]=useState<{key:string;status:'loading'|'missing'|'error'|'ready';data?:Loaded}|null>(null);
 const supported=(resolution===4||resolution===5)&&/^[0-9a-f]{15}$/.test(cell);
 const key=resolution+':'+cell+':'+attempt;
 const current=state?.key===key?state:null;
 useEffect(()=>{
   if(!attempt||!supported)return;
   const c=new AbortController(),prefix=cell.slice(0,6);
   setState({key,status:'loading'});
   fetch('/physical/h3-hydrobasins/v1/r'+resolution+'-'+prefix+'.json',{cache:'no-store',signal:c.signal}).then(async r=>{
     if(c.signal.aborted)return;
     if(r.status===403||r.status===404){setState({key,status:'missing'});return;}
     if(!r.ok)throw Error('unavailable');
     const d=await r.json();
     if(c.signal.aborted)return;
     if(d.format!=='satac-h3-hydrobasins-shard-v1'||d.dataset_id!=='satac-hydrobasins-reference-v1'||d.source_report_sha256!==PIN||d.prefix!==prefix||d.resolution!==resolution||d.reference_asset_only!==true||d.complete_cell_coverage_asserted!==false||d.water_presence_asserted!==false||d.historical_extent_asserted!==false||!d.profiles||typeof d.profiles!=='object')throw Error('invalid shard');
     const p=d.profiles[cell];
     if(p===undefined){setState({key,status:'missing'});return;}
     if(!valid(p,d.basins,cell))throw Error('invalid profile');
     setState({key,status:'ready',data:{profile:p,basins:d.basins}});
   }).catch(()=>{if(!c.signal.aborted)setState({key,status:'error'});});
   return ()=>c.abort();
 },[attempt,cell,resolution,supported,key]);
 const p=current?.data?.profile;
 return <section aria-label="أحواض التصريف المرجعية" data-testid="h3-hydrobasins-profile">
 <h3>أحواض التصريف</h3>
 <p className="muted">HydroBASINS v1c، المستوى الخامس. انتماء مكاني مقدر، لا يثبت وجود المياه أو جريانها أو حالة تاريخية.</p>
 {!supported?<p>تتوفر القياسات عند H3-4 وH3-5 فقط.</p>:<>
 {!attempt&&<button className="secondary" onClick={()=>setAttempt(v=>v+1)}>استكشف أحواض التصريف</button>}
 {attempt>0&&(!current||current.status==='loading')&&<p role="status">جارٍ تحميل أحواض التصريف…</p>}
 {current?.status==='missing'&&<p>القياسات غير متاحة لهذه الخلية؛ لا يعني ذلك غياب الأحواض.</p>}
 {current?.status==='error'&&<><p role="alert">تعذر التحقق من قياسات الأحواض.</p><button className="secondary" onClick={()=>setAttempt(v=>v+1)}>إعادة المحاولة</button></>}
 {current?.status==='ready'&&p&&<div data-testid="h3-hydrobasins-measurements">
 <p>المساحة الممثلة بالعينات: {num(p.sampled_area_km2)} كم² · {num(p.sample_count,0)} عينة</p>
 <p>عينات مسندة: {num(p.assigned_samples,0)} · غير مسندة: {num(p.unassigned_samples,0)} · متداخلة: {num(p.ambiguous_samples,0)}</p>
 <p>مساحة غير مسندة: {num(p.unassigned_area_km2)} كم² · مساحة متداخلة: {num(p.ambiguous_area_km2)} كم²</p>
 {!p.basin_memberships.length&&<p>لا توجد عينات مسندة إلى حوض في هذا المصدر؛ لا يعني ذلك غياب الأحواض.</p>}
 <ul className="items">{[...p.basin_memberships].sort((a,b)=>b.sampled_area_km2-a.sampled_area_km2||a.basin_id.localeCompare(b.basin_id)).map(m=><li key={m.basin_id}><span>الحوض <bdi>{m.basin_id}</bdi></span><small>{num(m.sampled_area_km2)} كم² ({num(m.sampled_fraction*100)}٪ من مساحة العينات) · {num(m.sample_count,0)} عينة</small></li>)}</ul>
 <p className="muted">شبكة 0.025°؛ النسب من مساحة العينات داخل نافذة الدراسة، لا مساحة الخلية كاملة. لا تصنيف يابسة/بحر أو جريان دائم.</p>
 <a href="https://www.hydrosheds.org/products/hydrobasins" target="_blank" rel="noopener noreferrer">المصدر: HydroSHEDS — Lehner &amp; Grill (2013)</a>
 </div>}
 </>}
 </section>;
}
