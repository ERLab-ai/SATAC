import {useEffect,useState} from 'react';

type Gradient={cell_id:string;sample_count:number;valid_gradient_samples:number;directional_samples:number;flat_samples:number;mean_slope_deg:number;min_slope_deg:number;max_slope_deg:number;stddev_slope_deg:number;mean_downslope_bearing_deg:number|null;direction_resultant:number|null};
const num=(n:number,d=2)=>n.toLocaleString('ar',{maximumFractionDigits:d});
const finite=(n:unknown)=>typeof n==='number'&&Number.isFinite(n);
function valid(p:unknown,cell:string):p is Gradient{
 if(!p||typeof p!=='object')return false;
 const a=p as Gradient;
 if(a.cell_id!==cell||![a.sample_count,a.valid_gradient_samples,a.directional_samples,a.flat_samples].every(Number.isInteger)||a.sample_count<=0||a.valid_gradient_samples!==a.sample_count||a.directional_samples<0||a.directional_samples>a.valid_gradient_samples||a.flat_samples!==a.valid_gradient_samples-a.directional_samples)return false;
 if(![a.mean_slope_deg,a.min_slope_deg,a.max_slope_deg,a.stddev_slope_deg].every(finite)||a.min_slope_deg<0||a.min_slope_deg>a.mean_slope_deg||a.mean_slope_deg>a.max_slope_deg||a.max_slope_deg>=90||a.stddev_slope_deg<0)return false;
 if(a.directional_samples===0)return a.direction_resultant===null&&a.mean_downslope_bearing_deg===null;
 if(a.direction_resultant===null||!finite(a.direction_resultant)||a.direction_resultant<0||a.direction_resultant>1)return false;
 return a.mean_downslope_bearing_deg===null||(finite(a.mean_downslope_bearing_deg)&&a.mean_downslope_bearing_deg>=0&&a.mean_downslope_bearing_deg<360&&a.direction_resultant>=.1);
}
export default function H3GradientProfile({cell,resolution}:{cell:string;resolution:number}){
 const [attempt,setAttempt]=useState(0);
 const [state,setState]=useState<'idle'|'loading'|'missing'|'error'|'ready'>('idle');
 const [profile,setProfile]=useState<Gradient|null>(null);
 const supported=(resolution===4||resolution===5)&&/^[0-9a-f]{15}$/.test(cell);
 useEffect(()=>{
   if(!attempt||!supported)return;
   const c=new AbortController();
   setState('loading');setProfile(null);
   const prefix=cell.slice(0,6);
   fetch('/physical/h3-gradient/v1/r'+resolution+'-'+prefix+'.json',{cache:'no-store',signal:c.signal}).then(async r=>{
     if(c.signal.aborted)return;
     if(r.status===403||r.status===404){setState('missing');return;}
     if(!r.ok)throw Error('unavailable');
     const d=await r.json();
     if(c.signal.aborted)return;
     if(d.format!=='satac-h3-gradient-shard-v1'||d.dataset_id!=='satac-gradient-reference-v1'||d.resolution!==resolution||d.prefix!==prefix||d.reference_asset_only!==true||d.surface_includes_submerged_terrain!==true||d.land_only_slope_asserted!==false||d.historical_extent_asserted!==false||d.complete_cell_coverage_asserted!==false||!d.profiles||typeof d.profiles!=='object')throw Error('invalid shard');
     const p=d.profiles[cell];
     if(!p){setState('missing');return;}
     if(!valid(p,cell))throw Error('invalid profile');
     setProfile(p);setState('ready');
   }).catch(()=>{if(!c.signal.aborted)setState('error');});
   return ()=>c.abort();
 },[attempt,cell,resolution,supported]);
 return <section aria-label="الميل واتجاه الانحدار" data-testid="h3-gradient-profile">
 <h3>الميل واتجاه الانحدار</h3>
 <p className="muted">مرجع NOAA ETOPO 2022 بدقة دقيقة قوسية، يشمل السطح المغمور. ليس ميل اليابسة وحدها، ولا يصف سنة تاريخية أو مسار جريان.</p>
 {!supported?<p>تتوفر القياسات عند المستويين H3-4 وH3-5 فقط.</p>:<>
 {state==='idle'&&<button className="secondary" onClick={()=>setAttempt(n=>n+1)}>استكشف الانحدار</button>}
 {state==='loading'&&<p role="status">جارٍ تحميل قياسات الانحدار…</p>}
 {state==='missing'&&<p>القياسات غير متاحة لهذه الخلية؛ لا يعني ذلك أن السطح مستوٍ.</p>}
 {state==='error'&&<><p role="alert">تعذر التحقق من قياسات الانحدار.</p><button className="secondary" onClick={()=>setAttempt(n=>n+1)}>إعادة المحاولة</button></>}
 {state==='ready'&&profile&&<div data-testid="h3-gradient-measurements">
 <dl><dt>متوسط زاوية الميل المرجح بالمساحة</dt><dd>{num(profile.mean_slope_deg)}°</dd><dt>أدنى / أعلى زاوية</dt><dd>{num(profile.min_slope_deg)}° / {num(profile.max_slope_deg)}°</dd><dt>الانحراف المعياري</dt><dd>{num(profile.stddev_slope_deg)}°</dd><dt>العينات الصالحة</dt><dd>{num(profile.valid_gradient_samples,0)}</dd><dt>عينات دون عتبة 0.1°</dt><dd>{num(profile.flat_samples,0)}</dd><dt>العينات الاتجاهية</dt><dd>{num(profile.directional_samples,0)}</dd><dt>متوسط اتجاه الانحدار من الشمال الحقيقي</dt><dd>{profile.mean_downslope_bearing_deg===null?'لا اتجاه ممثل وفق معيار الاتساق':num(profile.mean_downslope_bearing_deg,1)+'°'}</dd><dt>اتساق الاتجاه (0–1)</dt><dd>{profile.direction_resultant===null?'غير متاح':num(profile.direction_resultant,3)}</dd></dl>
 <p className="muted">الاتساق ليس احتمال صحة أو اتجاه تدفق الماء. استبعدت حواف شبكة الدراسة من الحساب، فلا تمثل القياسات تغطية الخلية كاملة.</p>
 <a href="https://doi.org/10.25921/fd45-gt74" target="_blank" rel="noopener noreferrer">المصدر والمنهجية</a>
 </div>}
 </>}
 </section>;
}
