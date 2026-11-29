export type Milestone={id:string;article_id:string;year:number;precision:string;theme:string;title:string;article_title:string;evidence_excerpt:string};
export default function ArticleTimeline({events,available,period,setPeriod,theme,setTheme,loading,onSelect}:{events:Milestone[];available:Milestone[];period:string;setPeriod:(s:string)=>void;theme:string;setTheme:(s:string)=>void;loading:boolean;onSelect:(s:string)=>void}){
 const themes=Array.from(new Set(available.map(e=>e.theme))).sort((a,b)=>a.localeCompare(b,'ar'));
 return <section aria-label="الخط الزمني للموسوعة">
  <h3>الخط الزمني للموسوعة</h3>
  <p className="muted">محطات مختارة من نصوص المقالات في الإصدار؛ ليست سجلًا كاملًا للأحداث. تواريخ الإدراج التراثي ليست تواريخ نشأة الممارسات. المعالم تخص المقالات ولا تمثل مواقع الأحداث الدقيقة أو حدودًا في سنة بعينها.</p>
  <label>الفترة الزمنية<select aria-label="الفترة الزمنية" value={period} onChange={e=>setPeriod(e.target.value)}><option value="all">جميع السنوات</option><option value="early">قبل 1727م</option><option value="states">1727–1931م</option><option value="modern">من 1932م</option></select></label>
  <label>موضوع المحطة<select aria-label="موضوع المحطة" value={theme} onChange={e=>setTheme(e.target.value)}><option value="">جميع الموضوعات</option>{themes.map(t=><option key={t} value={t}>{t}</option>)}</select></label>
  <p role="status" data-testid="timeline-count">{loading?'جارٍ التحميل…':events.length+' محطة زمنية'}</p>
  {!loading&&!events.length&&<p className="muted">لا توجد محطات مؤرخة مطابقة لهذا الاختيار.</p>}
  <ol className="items" style={{listStyle:'none',paddingInlineStart:0,borderInlineStart:'2px solid #859eb0',paddingInlineEnd:0}}>
   {events.map((event,i)=><li key={event.id} style={{marginInlineStart:10,marginBlockEnd:8}}>
    {(i===0||events[i-1].year!==event.year)&&<strong style={{display:'block',marginBlock:'12px 5px'}}>{event.year}م</strong>}
    <button onClick={()=>onSelect(event.article_id)}><span>{event.precision==='تقريبية'?'نحو ':''}{event.year}م — {event.title}</span><small>{event.theme} · {event.article_title}</small></button>
   </li>)}
  </ol>
 </section>;
}
