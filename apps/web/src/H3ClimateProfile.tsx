import {useEffect,useState} from 'react';
import {parseClimateShard,supportedClimate,type Loaded} from './h3ClimateValidation';
const names=['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
const num=(n:number,d=2)=>n.toLocaleString('ar',{maximumFractionDigits:d});
const show=(v:number|null)=>v===null?'غير متاح':num(v);
function MonthlyPlot({values,kind}:{values:(number|null)[];kind:'temperature'|'precipitation'}){
 const temp=kind==='temperature',data=values.slice(0,12),valid=data.filter((v):v is number=>v!==null);
 const low=temp?Math.min(0,...valid):0,high=Math.max(low+1,...valid),y=(v:number)=>92-72*(v-low)/(high-low),x=(i:number)=>38+i*21;
 const label=temp?'متوسط الحرارة الشهري (°C)':'معدل الهطول اليومي لكل شهر (mm/day)';
 return <figure><figcaption>{label}{data.some(v=>v===null)&&<small> · × قيمة غير متاحة</small>}</figcaption><svg data-testid={'climate-'+kind+'-chart'} viewBox="0 0 292 117" width="100%" role="img" aria-label={label} direction="ltr">
 <line x1="28" x2="282" y1={y(0)} y2={y(0)} stroke="currentColor" opacity=".4"/>
 <text x="25" y="20" fontSize="9" fill="currentColor" textAnchor="end">{num(high)}</text>
 <text x="25" y="94" fontSize="9" fill="currentColor" textAnchor="end">{num(low)}</text>
 {data.map((v,i)=><g key={i}>{v===null?<text data-missing-month={i+1} x={x(i)} y="12" textAnchor="middle" fill="currentColor" fontSize="10">×<title>{names[i]}: غير متاح</title></text>:(temp?<>{i>0&&data[i-1]!==null&&<line x1={x(i-1)} y1={y(data[i-1]!)} x2={x(i)} y2={y(v)} stroke="#b77939" strokeWidth="2"/>}<circle cx={x(i)} cy={y(v)} r="2.5" fill="#b77939"><title>{names[i]}: {show(v)}</title></circle></>:<rect x={x(i)-5} y={y(v)} width="10" height={Math.max(0,y(0)-y(v))} fill="#4a8eb8"><title>{names[i]}: {show(v)}</title></rect>)}<text x={x(i)} y="109" textAnchor="middle" fill="currentColor" fontSize="8">{i+1}</text></g>)}
 </svg></figure>;
}
export default function H3ClimateProfile({cell,resolution}:{cell:string;resolution:number}){
 const [attempt,setAttempt]=useState(0),[state,setState]=useState<{key:string;status:'loading'|'missing'|'error'|'ready';data?:Loaded}|null>(null);
 const supported=supportedClimate(cell,resolution),key=resolution+':'+cell+':'+attempt,current=state?.key===key?state:null;
 useEffect(()=>{
  if(!attempt||!supported)return;
  const c=new AbortController();setState({key,status:'loading'});
  fetch('/physical/h3-climate/v1/r'+resolution+'-'+cell.slice(0,6)+'.json',{cache:'no-store',signal:c.signal}).then(async r=>{
   if(c.signal.aborted)return;
   if(r.status===403||r.status===404){setState({key,status:'missing'});return;}
   if(!r.ok)throw Error('unavailable');
   const value=await r.json();if(c.signal.aborted)return;
   const data=parseClimateShard(value,cell,resolution);setState(data?{key,status:'ready',data}:{key,status:'missing'});
  }).catch(()=>{if(!c.signal.aborted)setState({key,status:'error'});});
  return ()=>c.abort();
 },[attempt,cell,resolution,supported,key]);
 const data=current?.data,p=data?.profile;
 return <section aria-label="المناخ المرجعي" data-testid="h3-climate-profile">
 <h3>المناخ المرجعي · 2001–2025</h3>
 <p className="muted">NASA POWER / MERRA-2: متوسطات مناخية لفترة 25 سنة، شبكة أصلية 0.5° عرض × 0.625° طول. ليست طقسًا آنيًا أو قياسات مستقلة بدقة H3 أو مناخ السنة التاريخية المختارة.</p>
 {!supported?<p>تتوفر القياسات عند H3-4 وH3-5 فقط.</p>:<>
 {!attempt&&<button className="secondary" onClick={()=>setAttempt(v=>v+1)}>استكشف المناخ المرجعي</button>}
 {attempt>0&&(!current||current.status==='loading')&&<p role="status">جارٍ تحميل المناخ المرجعي…</p>}
 {current?.status==='missing'&&<p>الطبقة المناخية غير متاحة لهذه الخلية؛ لا يعني ذلك غياب المعرفة المناخية.</p>}
 {current?.status==='error'&&<><p role="alert">تعذر التحقق من المؤشرات المناخية.</p><button className="secondary" onClick={()=>setAttempt(v=>v+1)}>إعادة المحاولة</button></>}
 {current?.status==='ready'&&data&&p&&<div data-testid="h3-climate-measurements">
 <p>متوسط الحرارة السنوي: <strong>{show(p.parameters.T2M.values[12])} °C</strong></p>
 <p>معدل الهطول اليومي السنوي: <strong>{show(p.parameters.PRECTOTCORR.values[12])} mm/day</strong> (ليس مجموع الهطول السنوي).</p>
 <MonthlyPlot kind="temperature" values={p.parameters.T2M.values}/><MonthlyPlot kind="precipitation" values={p.parameters.PRECTOTCORR.values}/>
 <details><summary>القيم الشهرية والتغطية</summary><table><caption>متوسطات 2001–2025</caption><thead><tr><th scope="col">الشهر</th><th scope="col">°C</th><th scope="col">mm/day</th></tr></thead><tbody>{names.map((name,i)=><tr key={name}><th scope="row">{name}</th><td>{show(p.parameters.T2M.values[i])}</td><td>{show(p.parameters.PRECTOTCORR.values[i])}</td></tr>)}</tbody></table>
 {Object.entries(p.parameters).map(([k,s])=>Object.entries(s.missing).map(([m,v])=><p key={k+m}>{k} · {m}: قيمة مفقودة في {num(v.sample_count,0)} عينة ({num(v.sampled_area_km2)} كم²).</p>))}
 </details>
 <p>المساحة الممثلة بالعينات: {num(p.sampled_area_km2)} كم² · {num(p.sample_count,0)} عينة.</p>
 <details><summary>المراكز المناخية الأصلية ({p.source_memberships.length})</summary><ul className="items">{p.source_memberships.map(m=><li key={m.source_id}><span dir="ltr">{m.source_id} · {data.native_centers[m.source_id].lon}° E, {data.native_centers[m.source_id].lat}° N</span><small>{num(m.sampled_fraction*100)}٪ من مساحة العينات · {num(m.sample_count,0)} عينة</small></li>)}</ul></details>
 <p className="muted">إسناد إلى أقرب مركز بحسب منتصف المسافة لكل محور، ثم متوسط مرجح بمساحة العينات. قيمة ANN مستقلة من المصدر. لا استيفاء أو تحويل الهطول إلى مجموع زمني.</p>
 <a href="https://power.larc.nasa.gov/" target="_blank" rel="noopener noreferrer">المصدر: NASA POWER</a> · <a href="https://registry.opendata.aws/nasa-power/" target="_blank" rel="noopener noreferrer">الإتاحة والترخيص</a>
 </div>}
 </>}
 </section>;
}
