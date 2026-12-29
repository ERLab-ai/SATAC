import {useEffect,useMemo,useState} from 'react';
import {get,type ArticleSummary,type ArticleDetail} from './api';
import {eraLabels,artwork,categoryIcon} from './legacyVisuals';
import ArticleVisuals from './ArticleVisuals';
import ArticleKnowledge,{type KnowledgeLink} from './ArticleKnowledge';
import ArticleTimeline,{type Milestone} from './ArticleTimeline';
import ArticlePeriods,{type PeriodEntry} from './ArticlePeriods';
type RelatedTopic={id:string;title:string};
type ArticleResponse={release_id:string;article:ArticleDetail;related_topics:RelatedTopic[];related_from:RelatedTopic[];related_anchors?:ArticleSummary[];knowledge_entities?:KnowledgeLink[]};
const EMPTY_TOPICS:RelatedTopic[]=[];
const EMPTY_ANCHORS:ArticleSummary[]=[];
export const symbols:Record<string,string>={rock:'◆',oasis:'✿',tomb:'▣',route:'↝',port:'⚓',fort:'▰',globe:'◎',dam:'≋',terrace:'▤',dune:'△',industry:'⚙'};
export default function Encyclopedia({release,selected,onSelect,onClose,onAnchors,dated,showAnchors,setShowAnchors,extendedCount,onExtended,era,onEra,onReturnToCell,onReturnToDiscovery,onReturnToNetwork,journeyReading,contextQuery,readerSection,onReaderSection}:{contextQuery?:string;readerSection?:string;onReaderSection?:(section:string|undefined)=>void;onReturnToNetwork?:()=>void;journeyReading?:{title:string;step:number;total:number;station:string};release:string;selected:string|null;onSelect:(id:string|null)=>void;onClose:()=>void;onAnchors:(rows:ArticleSummary[])=>void;dated:boolean;showAnchors:boolean;setShowAnchors:(v:boolean)=>void;extendedCount:number;onExtended:()=>void;era:string;onEra:(v:string)=>void;onReturnToCell?:()=>void;onReturnToDiscovery?:()=>void}){
 const [q,setQ]=useState(''),[submitted,setSubmitted]=useState(''),[rows,setRows]=useState<ArticleSummary[]>([]),[loaded,setLoaded]=useState<ArticleResponse|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[category,setCategory]=useState('');
 // Derive all article data from one response tied to the requested release and slug.
 // Avoid even a transient old-release reader while the next request is pending.
 const current=loaded?.release_id===release&&loaded.article.id===selected?loaded:null;
 const detail=current?.article??null,related=current?.related_topics??EMPTY_TOPICS,
       relatedFrom=current?.related_from??EMPTY_TOPICS,relatedAnchors=current?.related_anchors??EMPTY_ANCHORS;
 const [networkOnly,setNetworkOnly]=useState(false);
 const [wide,setWide]=useState(false),[sharing,setSharing]=useState(false),[copyStatus,setCopyStatus]=useState('');
 const expanded=wide&&!!detail;
 useEffect(()=>{setSharing(false);setCopyStatus('');if(!selected)setWide(false);},[release,selected]);
 const shareUrl=useMemo(()=>{if(!detail||detail.id!==selected||!release)return '';const url=new URL(location.pathname,location.origin);if(contextQuery)url.search=contextQuery;url.searchParams.set('release',release);url.searchParams.set('article',detail.id);return url.href;},[detail,selected,release,contextQuery]);
 async function copyLink(){try{await navigator.clipboard.writeText(shareUrl);setCopyStatus('نُسخ الرابط.');}catch{setCopyStatus('حدّد الرابط وانسخه يدويًا.');}}
 const [sectionNotice,setSectionNotice]=useState('');
 function jump(id:string){const target=document.getElementById(id);if(target){target.focus({preventScroll:true});target.scrollIntoView({block:'start',behavior:'instant'});onReaderSection?.(id.replace('reader-',''));}}
 useEffect(()=>{
  setSectionNotice('');
  if(!readerSection||!detail||detail.id!==selected)return;
  const target=document.getElementById('reader-'+readerSection);
  if(!target){setSectionNotice('موضع القراءة المشار إليه غير متاح في المقال الحالي.');return;}
  const frame=requestAnimationFrame(()=>target.scrollIntoView({block:'start',behavior:'instant'}));
  return ()=>cancelAnimationFrame(frame);
 },[detail,selected,readerSection]);
 const [timeline,setTimeline]=useState<Milestone[]>([]),[timelineMode,setTimelineMode]=useState(false),[period,setPeriod]=useState('all'),[theme,setTheme]=useState('');
 const [periods,setPeriods]=useState<PeriodEntry[]>([]),[periodsMode,setPeriodsMode]=useState(false),[periodScale,setPeriodScale]=useState('deep');
 useEffect(()=>{setNetworkOnly(false);},[release,submitted,era,category]);
 useEffect(()=>{if(!selected)setNetworkOnly(false);},[selected]);
 const categories=useMemo(()=>Array.from(new Set(rows.map(a=>a.category))).sort((a,b)=>a.localeCompare(b,'ar')), [rows]);
 const visible=useMemo(()=>category?rows.filter(a=>a.category===category):rows,[rows,category]);
 const visibleIds=useMemo(()=>new Set(visible.map(a=>a.id)),[visible]);
 const availableEvents=useMemo(()=>timeline.filter(e=>visibleIds.has(e.article_id)),[timeline,visibleIds]);
 const shownEvents=useMemo(()=>availableEvents.filter(e=>(!theme||e.theme===theme)&&(period==='all'||(period==='early'?e.year<1727:period==='states'?e.year>=1727&&e.year<1932:e.year>=1932))),[availableEvents,theme,period]);
 const timelineArticles=useMemo(()=>{const ids=new Set(shownEvents.map(e=>e.article_id));return visible.filter(a=>ids.has(a.id));},[shownEvents,visible]);
 const shownPeriods=useMemo(()=>periods.filter(p=>visibleIds.has(p.article_id)&&p.scale===periodScale),[periods,visibleIds,periodScale]);
 const periodArticles=useMemo(()=>{const ids=new Set(shownPeriods.map(p=>p.article_id));return visible.filter(a=>ids.has(a.id));},[shownPeriods,visible]);
 const mapBase=timelineMode?(periodsMode?periodArticles:timelineArticles):visible;
 // Preserve the article's anchor even when related reading leaves the active filter.
 const mapArticles=useMemo(()=>{
   if(!detail||detail.id!==selected)return networkOnly?[]:mapBase;
   if(networkOnly)return [detail,...relatedAnchors.filter(a=>a.id!==detail.id)];
   return mapBase.some(a=>a.id===detail.id)?mapBase:[...mapBase,detail];
 },[mapBase,detail,selected,networkOnly,relatedAnchors]);
 useEffect(()=>{onAnchors(mapArticles);},[mapArticles,onAnchors]);
 useEffect(()=>{
 setRows([]);setTimeline([]);setPeriods([]);setCategory('');setTheme('');setError('');if(!release)return;
 const c=new AbortController();setLoading(true);
 get<{articles:ArticleSummary[];timeline?:Milestone[];periods?:PeriodEntry[]}>('/api/v1/articles',{release,q:submitted||undefined,era,include_timeline:'true',include_periods:'true'},c.signal).then(r=>{if(!c.signal.aborted){setRows(r.articles);setTimeline(r.timeline??[]);setPeriods(r.periods??[]);}}).catch(()=>{if(!c.signal.aborted)setError('تعذر تحميل الموسوعة.');}).finally(()=>{if(!c.signal.aborted)setLoading(false);});
 return ()=>c.abort();
 },[release,submitted,era]);
 useEffect(()=>{
 setLoaded(null);setError('');if(!selected||!release)return;const c=new AbortController();
 get<ArticleResponse>('/api/v1/articles/'+encodeURIComponent(selected),{release,include_inbound:'true',include_related_anchors:'true',include_knowledge_entities:'true'},c.signal).then(r=>{
   if(r.release_id!==release||r.article?.id!==selected||!Array.isArray(r.related_topics)||!Array.isArray(r.related_from))throw new Error('unexpected article context');
   if(!c.signal.aborted)setLoaded(r);
 }).catch(()=>{if(!c.signal.aborted)setError('المقال غير متاح في هذا الإصدار.');});
 return ()=>c.abort();
 },[release,selected]);
 return <aside className={'encyclopedia floating-panel'+(expanded?' wide-reader':'')} aria-label="الموسوعة"><button className="panel-close" aria-label="إغلاق الموسوعة" onClick={()=>{setWide(false);onClose();}}>×</button><h2>الموسوعة</h2>{onReturnToDiscovery&&<button className="secondary" onClick={()=>{setWide(false);onReturnToDiscovery();}}>العودة إلى المجلة</button>}{onReturnToCell&&<button className="secondary" onClick={onReturnToCell}>العودة إلى المكان</button>}{onReturnToNetwork&&<section aria-label="سياق الرحلة الموضوعية"><button className="secondary" onClick={()=>{setWide(false);onReturnToNetwork();}}>العودة إلى الرحلة والعلاقات</button>{journeyReading&&<p data-testid="journey-reader-context">{journeyReading.title} · المحطة {journeyReading.step} من {journeyReading.total}{selected!==journeyReading.station?' · قراءة موضوع مرتبط خارج المحطة':''}</p>}<p className="muted">متابعة تحريرية لا تثبت مسار سفر أو استمرارًا تاريخيًا أو سببية.</p></section>}<div className="reader-filters" hidden={expanded}><button onClick={onExtended}>الموضوعات الإضافية ({extendedCount})</button>
 <form className="article-search" onSubmit={e=>{e.preventDefault();onSelect(null);setSubmitted(q.trim());}}><label htmlFor="article-search">البحث في المقالات</label><div className="search-row"><input id="article-search" value={q} onChange={e=>setQ(e.target.value)} maxLength={120}/><button>بحث المقالات</button></div></form>
 <label>الحقبة الموضوعية<select aria-label="الحقبة الموضوعية" value={era} onChange={e=>{onSelect(null);onEra(e.target.value);}}>{Object.entries(eraLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label>المجال المعرفي<select aria-label="المجال المعرفي" value={category} onChange={e=>{onSelect(null);setCategory(e.target.value);setTheme('');}}><option value="">جميع المجالات</option>{categories.map(c=><option key={c} value={c}>{c}</option>)}</select></label>
 <div className="reader-quick-grid">
 {categories.includes('المحميات الطبيعية')&&<button className="secondary" onClick={()=>{onSelect(null);setCategory('المحميات الطبيعية');setShowAnchors(true);}}>استكشف المحميات على الأطلس</button>}
 {categories.includes('التراث الحي')&&<button className="secondary" onClick={()=>{onSelect(null);setCategory('التراث الحي');setShowAnchors(true);}}>استكشف التراث الحي</button>}
 {categories.includes('الأقاليم الجيولوجية')&&<button className="secondary" onClick={()=>{onSelect(null);setCategory('الأقاليم الجيولوجية');setShowAnchors(true);}}>استكشف الأقاليم الجيولوجية</button>}
 {categories.includes('الموانئ التاريخية')&&<button className="secondary" onClick={()=>{onSelect(null);setCategory('الموانئ التاريخية');setShowAnchors(true);}}>استكشف الموانئ عبر القارات</button>}
 </div>
 <label className="article-toggle"><input type="checkbox" checked={showAnchors} onChange={e=>setShowAnchors(e.target.checked)}/> معالم الموسوعة</label>
 {showAnchors&&!dated&&<p className="muted">معالم المقالات نقاط مرجعية موضوعية، وليست حدودًا جغرافية دقيقة.</p>}
 {dated&&<p className="muted">المقالات موضوعية؛ تُخفى نقاطها المرجعية عند تحديد سنة دقيقة.</p>}
 <button className="secondary" aria-pressed={timelineMode} onClick={()=>{onSelect(null);setNetworkOnly(false);setTimelineMode(!timelineMode);setPeriodsMode(false);}}>{timelineMode?'عرض قائمة المقالات':'استكشف الخط الزمني'}</button>
 {timelineMode&&!selected&&<button className="secondary" aria-pressed={periodsMode} onClick={()=>{setPeriodsMode(!periodsMode);setNetworkOnly(false);}}>{periodsMode?'عرض المحطات السنوية':'استكشف الفترات الممتدة'}</button>}
 </div>
 {error&&<p role="alert">{error}</p>}
 {selected&&<button className="secondary" onClick={()=>onSelect(null)}>{timelineMode?'العودة إلى الخط الزمني':'العودة إلى المقالات'}</button>}
 {detail&&detail.id===selected?<article className="article-reader"><p className="eyebrow">{detail.category} · {detail.eras.map(k=>eraLabels[k]).join(' · ')}</p><h3 className="article-title">{detail.title}</h3><p className="subtitle">{detail.subtitle}</p><div className="reader-actions"><button className="secondary" aria-pressed={expanded} onClick={()=>setWide(v=>!v)}>{expanded?'العودة إلى الأطلس':'قراءة موسّعة'}</button><button className="secondary" aria-expanded={sharing} onClick={()=>{setSharing(v=>!v);setCopyStatus('');}}>مشاركة المقال</button></div>{sharing&&<section className="reader-share"><p className="muted">{contextQuery?'يحفظ رابط المقال سياق الاكتشاف والإصدار والزمن وموضع الخريطة؛ قد يختلف نطاق العرض بحسب حجم الشاشة، ويحفظ القسم المختار من فهرس المقال، لا إحداثيات التمرير الدقيقة.':'رابط المقال في الإصدار المعرفي المحدد، لا يحفظ سنة الخريطة.'}</p><label>رابط المقال<input aria-label="رابط المقال" dir="ltr" readOnly value={shareUrl} onFocus={e=>e.target.select()}/></label><button onClick={copyLink}>نسخ الرابط</button><p role="status">{copyStatus}</p></section>}{!dated&&<button className="secondary" onClick={()=>{setWide(false);setNetworkOnly(false);setShowAnchors(true);}}>عرض معلم المقال على الأطلس</button>}
 {!dated&&!!relatedAnchors.length&&<><button className="secondary" aria-pressed={networkOnly} onClick={()=>{setWide(false);setNetworkOnly(!networkOnly);setShowAnchors(true);}}>{networkOnly?'العودة إلى معالم التصنيف':'عرض شبكة المقال على الأطلس'}</button>{networkOnly&&<p className="muted" data-testid="article-network-count">{relatedAnchors.length+1} معالم للمقال وموضوعاته المرتبطة؛ ليست مسارات سفر.</p>}</>}<figure className="legacy-artwork"><img data-testid="article-artwork" src={artwork(detail.art)} alt="رسم توضيحي رمزي من الإصدار الأصلي"/><figcaption>رسم رمزي من v0.13، لا إعادة بناء أثرية</figcaption></figure>{detail.heritage_status&&<p className="note">{detail.heritage_status}</p>}<p>{detail.summary}</p>
 {sectionNotice&&<p role="status">{sectionNotice}</p>}{readerSection&&<p data-testid="reader-section-bookmark">موضع القراءة: {readerSection==='references'?'المراجع':detail.sections[Number(readerSection.slice(8))]?.title??'قسم غير متاح'} <button className="secondary" onClick={()=>onReaderSection?.(undefined)}>إلغاء موضع القراءة</button></p>}<nav className="article-contents" aria-label="فهرس المقال"><h3>في هذا المقال</h3><ol>{detail.sections.map((s,i)=><li key={i}><button onClick={()=>jump('reader-section-'+i)}>{s.title}</button></li>)}{!!detail.bibliography.length&&<li><button onClick={()=>jump('reader-references')}>المراجع</button></li>}</ol></nav>
 <ArticleVisuals id={detail.id} article={detail}/>
 {!!current?.knowledge_entities?.length&&<ArticleKnowledge key={release+":"+detail.id} release={release} links={current.knowledge_entities} sections={detail.sections.map(s=>s.title)} dated={dated}/> }
 {detail.sections.map((s,i)=><section key={i}><h3 id={'reader-section-'+i} tabIndex={-1}>{s.title}</h3><p>{s.text}</p></section>)}
 {!!detail.bibliography.length&&<section><h3 id="reader-references" tabIndex={-1}>مراجع المقال</h3><ul>{detail.bibliography.map(s=><li key={s.id}>{s.url.startsWith('https://')?<a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a>:s.title}</li>)}</ul></section>}
 {!!(related.length||relatedFrom.length)&&<div data-testid="reader-editorial-discovery"><p className="muted">مسارات اكتشاف من إحالات المقالات المتاحة في هذا الإصدار؛ لا تثبت بذاتها علاقة تاريخية أو سببية.{dated?' وهي قراءة سياقية لا تعني وقوع الموضوع في السنة أو الفترة المختارة.':''}</p>
 {!!related.length&&<section aria-label="موضوعات مرتبطة"><h3>موضوعات مرتبطة</h3><ul className="items">{related.map(r=><li key={r.id}><button aria-describedby={'related-out-'+r.id} onClick={()=>onSelect(r.id)}>{r.title}</button><small className="muted" id={'related-out-'+r.id}>إحالة تحريرية من المقال الحالي إلى هذا الموضوع.</small></li>)}</ul></section>}
 {!!relatedFrom.length&&<section aria-label="اقرأ أيضًا"><h3>اقرأ أيضًا</h3><ul className="items">{relatedFrom.map(r=><li key={r.id}><button aria-describedby={'related-in-'+r.id} onClick={()=>onSelect(r.id)}>{r.title}</button><small className="muted" id={'related-in-'+r.id}>هذا المقال يحيل إلى الموضوع الذي تقرؤه.</small></li>)}</ul></section>}</div>}</article>:timelineMode&&periodsMode?<ArticlePeriods entries={shownPeriods} scale={periodScale} setScale={setPeriodScale} loading={loading} onSelect={id=>{if(!dated)setShowAnchors(true);onSelect(id);}}/>:timelineMode?<ArticleTimeline events={shownEvents} available={availableEvents} period={period} setPeriod={setPeriod} theme={theme} setTheme={setTheme} loading={loading} onSelect={id=>{if(!dated)setShowAnchors(true);onSelect(id);}}/>:<><p role="status" data-testid="article-count">{loading?'جارٍ التحميل…':visible.length+' مقالات'}</p>{!loading&&!visible.length&&<p className="muted">لا توجد مقالات مطابقة.</p>}<ul className="items">{visible.map(a=><li key={a.id}><button onClick={()=>onSelect(a.id)}>{categoryIcon(a.category)?<img className="legacy-sigil" src={categoryIcon(a.category)!} alt=""/>:<span className="article-sigil">{symbols[a.art]??'◆'}</span>} {a.title}<small>{a.category}</small></button></li>)}</ul></>}
 </aside>;
}
