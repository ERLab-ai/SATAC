import {useEffect,useState} from 'react';
import {get,type ArticleSummary} from './api';
import type {Milestone} from './ArticleTimeline';
import type {PeriodEntry} from './ArticlePeriods';

export const timeWindows=[
 {id:'deep_earth',label:'تاريخ الأرض · مليون سنة فأكثر',scale:'deep',first:1000001,last:1000000000},
 {id:'deep_human',label:'الإنسان المبكر · مليون إلى عشرة آلاف سنة مضت',scale:'deep',first:10000,last:1000000},
 {id:'bce_neolithic',label:'7000–5001 ق.م',scale:'bce',first:-7000,last:-5001},
 {id:'bce_later',label:'5000–1 ق.م',scale:'bce',first:-5000,last:-1},
 {id:'ce_early',label:'1–500م',scale:'ce',first:1,last:500},
 {id:'ce_sixth',label:'القرن السادس الميلادي',scale:'ce',first:501,last:600},
 {id:'ce_seventh',label:'القرن السابع الميلادي',scale:'ce',first:601,last:700},
 {id:'ce_medieval',label:'701–1726م',scale:'ce',first:701,last:1726},
 {id:'ce_states',label:'1727–1931م',scale:'ce',first:1727,last:1931},
 {id:'ce_modern',label:'1932–2100م',scale:'ce',first:1932,last:2100},
] as const;
export type DiscoveryWindow=typeof timeWindows[number]['id']|'';
// Historical BCE numbering has no year zero. Only calendar windows are converted.
export function calendarWindowBounds(window:DiscoveryWindow):{from:string;to:string}|null {
 const w=timeWindows.find(x=>x.id===window);
 if(!w||w.scale==='deep')return null;
 const astronomical=(n:number)=>String(n<0?n+1:n);
 return {from:astronomical(w.first),to:astronomical(w.last)};
}
export type Chronology={release_id:string;articles:ArticleSummary[];timeline:Milestone[];periods:PeriodEntry[]};
export function selectDating(data:Chronology,window:DiscoveryWindow){
 const w=timeWindows.find(x=>x.id===window);
 if(!w)return {periods:[],milestones:[]};
 const ids=new Set(data.articles.map(x=>x.id));
 // Match recorded dating windows, not duration of a subject's existence.
 const periods=data.periods.filter(x=>ids.has(x.article_id)&&x.scale===w.scale&&Number.isFinite(x.start)&&Number.isFinite(x.end)&&Math.min(x.start,x.end)<=w.last&&Math.max(x.start,x.end)>=w.first);
 const milestones=w.scale==='ce'?data.timeline.filter(x=>ids.has(x.article_id)&&Number.isInteger(x.year)&&x.year>=w.first&&x.year<=w.last):[];
 return {periods,milestones};
}
export default function DiscoveryChronology({release,window,onArticle,onYear}:{release:string;window:DiscoveryWindow;onArticle:(id:string)=>void;onYear:(year:number)=>void}){
 const [result,setResult]=useState<Chronology|null>(null),[error,setError]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{
  setResult(null);setError(false);
  if(!release)return;
  const c=new AbortController();
  get<Chronology>('/api/v1/articles',{release,era:'all',include_timeline:'true',include_periods:'true'},c.signal).then(data=>{
   if(data.release_id!==release||!Array.isArray(data.articles)||!Array.isArray(data.timeline)||!Array.isArray(data.periods))throw Error('invalid chronology');
   if(!c.signal.aborted)setResult(data);
  }).catch(()=>{if(!c.signal.aborted)setError(true)});
  return ()=>c.abort();
 },[release,retry]);
 const data=result?.release_id===release?result:null;
 const {periods,milestones}=data?selectDating(data,window):{periods:[],milestones:[]};
 return <section aria-label="مشهد الزمن" data-testid="discovery-chronology">
  <h3>{timeWindows.find(w=>w.id===window)?.label}</h3>
  <p>شواهد ومحطات مختارة من النصوص المتاحة، لا سجل كامل للعصر. تداخل نافذة التأريخ مع الفترة لا يعني استمرار الظاهرة طوالها؛ وتأريخ المادة ليس بالضرورة تاريخ النص أو الحدث.</p>
  {!release?<p>لا يوجد إصدار متاح.</p>:error?<div role="alert"><p>تعذر تحميل مشهد الزمن.</p><button onClick={()=>setRetry(x=>x+1)}>إعادة المحاولة</button></div>:!data?<p role="status">جارٍ تحميل الشواهد الزمنية…</p>:<>
    <p role="status" data-testid="discovery-dating-count">{periods.length+milestones.length} شاهدًا أو محطة زمنية</p>
    {!periods.length&&!milestones.length&&<p>لم تتوفر شواهد مفهرسة لهذه الفترة ضمن المواد المفحوصة. لا يعني ذلك غياب التاريخ.</p>}
    <div className="discovery-grid">
    {milestones.map(e=><article key={'m:'+e.id} data-article={e.article_id} data-testid={'dating-'+e.id}>
      <p className="eyebrow">محطة نصية · {e.precision}</p><h3>{e.precision==='تقريبية'?'نحو ':''}{e.year}م — {e.title}</h3>
      <p>{e.evidence_excerpt}</p><small>{e.article_title}</small>
      <button onClick={()=>onArticle(e.article_id)}>اقرأ سياق المحطة</button>
      {e.precision==='سنة'&&<button className="secondary" onClick={()=>onYear(e.year)}>استكشف سنة {e.year}م على الأطلس</button>}
    </article>)}
    {periods.map(e=><article key={'p:'+e.id} data-article={e.article_id} data-testid={'dating-'+e.id}>
      <p className="eyebrow">{e.kind}</p><h3>{e.label} — {e.title}</h3>
      {e.evidence_excerpts.map((text,i)=><p key={i}>{text}</p>)}<small>{e.article_title}</small>
      <button onClick={()=>onArticle(e.article_id)}>اقرأ سياق الشاهد</button>
    </article>)}
    </div>
    {data.articles.length>=500&&<p className="muted">فُحصت حتى 500 مادة من الإصدار؛ الفهرس جزئي.</p>}
  </>}
 </section>;
}
