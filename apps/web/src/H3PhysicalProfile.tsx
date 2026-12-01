import {useEffect,useState} from 'react';

type Land={sample_count:number;land_samples:number;sampled_area_km2:number;sampled_land_km2:number;sampled_land_fraction:number;sample_class:string};
type Relief={sample_count:number;valid_samples:number;sampled_area_km2:number;min_m:number;max_m:number;mean_m:number;stddev_m:number;relief_range_m:number};
type Profile={cell_id:string;land_samples:Land|null;relief_samples:Relief|null};
const dataset='satac-physical-reference-v1';
const num=(n:number,d=1)=>n.toLocaleString('ar',{maximumFractionDigits:d});
function validProfile(v:unknown,cell:string):v is Profile{
 if(!v||typeof v!=='object')return false;
 const p=v as Profile;
 if(p.cell_id!==cell||(!p.land_samples&&!p.relief_samples))return false;
 const a=p.land_samples,b=p.relief_samples;
 const finite=(x:unknown)=>typeof x==='number'&&Number.isFinite(x);
 if(a&&(![a.sample_count,a.land_samples,a.sampled_area_km2,a.sampled_land_km2,a.sampled_land_fraction].every(finite)||a.sample_count<=0||a.sampled_land_fraction<0||a.sampled_land_fraction>1))return false;
 if(b&&(![b.sample_count,b.valid_samples,b.sampled_area_km2,b.min_m,b.max_m,b.mean_m,b.stddev_m,b.relief_range_m].every(finite)||b.valid_samples<=0||b.min_m>b.max_m))return false;
 return true;
}

export default function H3PhysicalProfile({cell,resolution}:{cell:string;resolution:number}){
 const [state,setState]=useState<'idle'|'loading'|'missing'|'ready'|'error'>('idle');
 const [profile,setProfile]=useState<Profile|null>(null);
 const [attempt,setAttempt]=useState(0);
 const supported=(resolution===4||resolution===5)&&/^[0-9a-f]{15}$/.test(cell);
 useEffect(()=>{
   if(!supported||!attempt)return;
   const c=new AbortController();
   setState('loading');setProfile(null);
   const url='/physical/h3-profiles/v1/r'+resolution+'-'+cell.slice(0,6)+'.json';
   fetch(url,{cache:'no-store',signal:c.signal}).then(async response=>{
     if(c.signal.aborted)return;
     if(response.status===403||response.status===404){setState('missing');return;}
     if(!response.ok)throw Error('asset unavailable');
     const d=await response.json();
     if(c.signal.aborted)return;
     if(d.format!=='satac-h3-physical-shard-v1'||d.dataset_id!==dataset||d.resolution!==resolution||d.prefix!==cell.slice(0,6)||d.reference_asset_only!==true||d.historical_extent_asserted!==false||d.complete_cell_coverage_asserted!==false||!d.profiles||typeof d.profiles!=='object')throw Error('invalid profile asset');
     const p=d.profiles[cell];
     if(!p){setState('missing');return;}
     if(!validProfile(p,cell))throw Error('invalid profile');
     setProfile(p);setState('ready');
   }).catch(()=>{if(!c.signal.aborted)setState('error');});
   return ()=>c.abort();
 },[cell,resolution,supported,attempt]);
 const a=profile?.land_samples,b=profile?.relief_samples;
 return <section aria-label="القياسات الطبيعية المرجعية" data-testid="h3-physical-profile">
 <h3>الخصائص الطبيعية للخلية</h3>
 <p className="muted">طبقة مرجعية مستقلة عن الإصدار والحقبة التاريخية. قياسات عينات داخل نافذة الدراسة، وليست تغطية كاملة أو وصفًا لماضٍ محدد.</p>
 {!supported?<p>تتوفر هذه الطبقة عند المستويين H3-4 وH3-5 فقط؛ لا تُنقل القياسات تلقائيًا إلى مستويات أخرى.</p>:<>
 {state==='idle'&&<button className="secondary" onClick={()=>setAttempt(v=>v+1)}>استكشف القياسات الطبيعية</button>}
 {state==='loading'&&<p role="status">جارٍ تحميل القياسات…</p>}
 {state==='missing'&&<p>الحزمة المرجعية غير متاحة لهذه الخلية. لا يعني ذلك غياب اليابسة أو التضاريس.</p>}
 {state==='error'&&<><p role="alert">تعذر التحقق من القياسات المرجعية.</p><button className="secondary" onClick={()=>setAttempt(v=>v+1)}>إعادة المحاولة</button></>}
 {state==='ready'&&<div data-testid="h3-physical-measurements">
 {a&&<><h4>اليابسة المقدرة من العينات</h4><p><strong>{num(a.sampled_land_fraction*100,2)}٪</strong> من مساحة العينات</p>
 <p>{num(a.sampled_land_km2)} / {num(a.sampled_area_km2)} كم² · {num(a.sample_count,0)} عينة</p>
 <p className="muted">Natural Earth، مقياس 1:10m · شبكة 0.025° · المجال العام</p>
 <a href="https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-land/" target="_blank" rel="noopener noreferrer">المصدر والمنهجية</a></>}
 {!a&&<p>لا قياس يابسة في هذه الطبقة.</p>}
 {b&&<><h4>الارتفاعات والأعماق بين العينات</h4>
 <dl><dt>المتوسط المرجح بالمساحة</dt><dd>{num(b.mean_m)} م</dd><dt>أدنى / أعلى قيمة</dt><dd>{num(b.min_m)} / {num(b.max_m)} م</dd><dt>المدى الرأسي</dt><dd>{num(b.relief_range_m)} م</dd><dt>الانحراف المعياري</dt><dd>{num(b.stddev_m)} م</dd><dt>العينات الصالحة</dt><dd>{num(b.valid_samples,0)} / {num(b.sample_count,0)}</dd></dl>
 <p className="muted">NOAA ETOPO 2022 · دقيقة قوسية · EGM2008. القيم السالبة لا تثبت وجود مياه، والمدى الرأسي ليس انحدارًا.</p>
 <a href="https://doi.org/10.25921/fd45-gt74" target="_blank" rel="noopener noreferrer">مصدر الارتفاعات والأعماق</a></>}
 {!b&&<p>لا قياس تضاريسي في هذه الطبقة.</p>}
 <p className="muted">النافذة: 34–60 شرقًا، 12–34 شمالًا. المساحات المبينة تخص العينات لا كامل الخلية.</p>
 </div>}
 </>}
 </section>;
}
