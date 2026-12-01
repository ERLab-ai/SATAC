import {useEffect,useState} from 'react';

type Lake={sample_count:number;lake_polygon_samples:number;sampled_area_km2:number;sampled_lake_polygon_km2:number;sampled_lake_polygon_fraction:number};
type Line={segment_count:number;mapped_centerline_km:number};
type Profile={cell_id:string;lake_samples:Lake|null;mapped_centerlines:Line|null};
const num=(v:number,d=2)=>v.toLocaleString('ar',{maximumFractionDigits:d});
const finite=(v:unknown)=>typeof v==='number'&&Number.isFinite(v);
function valid(v:unknown,cell:string):v is Profile{
 if(!v||typeof v!=='object')return false;
 const p=v as Profile,a=p.lake_samples,b=p.mapped_centerlines;
 if(p.cell_id!==cell||(!a&&!b))return false;
 if(a&&(![a.sample_count,a.lake_polygon_samples,a.sampled_area_km2,a.sampled_lake_polygon_km2,a.sampled_lake_polygon_fraction].every(finite)||!Number.isInteger(a.sample_count)||!Number.isInteger(a.lake_polygon_samples)||a.sample_count<=0||a.lake_polygon_samples<0||a.lake_polygon_samples>a.sample_count||a.sampled_area_km2<=0||a.sampled_lake_polygon_km2<0||a.sampled_lake_polygon_km2>a.sampled_area_km2||a.sampled_lake_polygon_fraction<0||a.sampled_lake_polygon_fraction>1))return false;
 if(b&&(!Number.isInteger(b.segment_count)||b.segment_count<=0||!finite(b.mapped_centerline_km)||b.mapped_centerline_km<=0))return false;
 return true;
}
export default function H3WaterProfile({cell,resolution}:{cell:string;resolution:number}){
 const [attempt,setAttempt]=useState(0);
 const [state,setState]=useState<'idle'|'loading'|'missing'|'error'|'ready'>('idle');
 const [profile,setProfile]=useState<Profile|null>(null);
 const supported=(resolution===4||resolution===5)&&/^[0-9a-f]{15}$/.test(cell);
 useEffect(()=>{
   if(!supported||!attempt)return;
   const controller=new AbortController();
   setState('loading');setProfile(null);
   const prefix=cell.slice(0,6);
   fetch('/physical/h3-water/v1/r'+resolution+'-'+prefix+'.json',{cache:'no-store',signal:controller.signal}).then(async r=>{
     if(controller.signal.aborted)return;
     if(r.status===403||r.status===404){setState('missing');return;}
     if(!r.ok)throw Error('unavailable');
     const d=await r.json();
     if(controller.signal.aborted)return;
     if(d.format!=='satac-h3-water-shard-v1'||d.dataset_id!=='satac-water-reference-v1'||d.prefix!==prefix||d.resolution!==resolution||d.reference_asset_only!==true||d.historical_extent_asserted!==false||d.complete_inventory_asserted!==false||d.perennial_flow_asserted!==false||!d.profiles||typeof d.profiles!=='object')throw Error('invalid shard');
     const p=d.profiles[cell];
     if(!p){setState('missing');return;}
     if(!valid(p,cell))throw Error('invalid profile');
     setProfile(p);setState('ready');
   }).catch(()=>{if(!controller.signal.aborted)setState('error');});
   return ()=>controller.abort();
 },[attempt,cell,resolution,supported]);
 const a=profile?.lake_samples,b=profile?.mapped_centerlines;
 return <section aria-label="المياه السطحية المرجعية" data-testid="h3-water-profile">
 <h3>المياه السطحية الممثلة خرائطيًا</h3>
 <p className="muted">Natural Earth، مقياس 1:10m. مرجع طبيعي مستقل، لا يمثل سنة تاريخية أو حصرًا شاملًا للأودية أو الجريان الدائم.</p>
 {!supported?<p>تتوفر القياسات عند H3-4 وH3-5 فقط.</p>:<>
 {state==='idle'&&<button className="secondary" onClick={()=>setAttempt(v=>v+1)}>استكشف المياه السطحية</button>}
 {state==='loading'&&<p role="status">جارٍ تحميل القياسات المائية…</p>}
 {state==='missing'&&<p>الطبقة المرجعية غير متاحة لهذه الخلية؛ لا يعني ذلك غياب المياه.</p>}
 {state==='error'&&<><p role="alert">تعذر التحقق من القياسات المائية.</p><button className="secondary" onClick={()=>setAttempt(v=>v+1)}>إعادة المحاولة</button></>}
 {state==='ready'&&<div data-testid="h3-water-measurements">
 {a?<><h4>مضلعات البحيرات والخزانات</h4><p>{num(a.sampled_lake_polygon_km2)} / {num(a.sampled_area_km2)} كم² من العينات ({num(a.sampled_lake_polygon_fraction*100)}٪)</p><p>{num(a.lake_polygon_samples,0)} / {num(a.sample_count,0)} عينة</p>{a.lake_polygon_samples===0&&<p>لم تقع مراكز العينات داخل مضلعات البحيرات في هذا المصدر؛ لا يثبت ذلك غياب المياه.</p>}</>:<p>لا توجد قياسات مضلعات البحيرات لهذه الخلية.</p>}
 {b?<><h4>خطوط التصريف ومحاور البحيرات</h4><p>{num(b.mapped_centerline_km)} كم تقديرية · {num(b.segment_count,0)} مقطعًا</p></>:<p>لا توجد مقاطع مسندة لهذه الخلية في هذا المصدر؛ لا يعني ذلك غياب الأودية.</p>}
 <p className="muted">شبكة عينات 0.025°؛ توزيع طول المقاطع بحسب مراكزها. لا قياس دقيق لكامل الخلية ولا استنتاج لأحواض التصريف أو المياه الجوفية.</p>
 <a href="https://www.naturalearthdata.com/downloads/10m-physical-vectors/" target="_blank" rel="noopener noreferrer">المصدر والمنهجية</a>
 </div>}
 </>}
 </section>;
}
