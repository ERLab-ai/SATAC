// Isolated reader; data from validated offline dossier, never from a public API.
'use strict';
const main=document.getElementById('main');
const labels={total_carbon_content:'الكربون الكلي TC',total_organic_carbon_content:'الكربون العضوي الكلي TOC'};
const metrics=Object.keys(labels);
let data,byEvent,lastRenderedHash;
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const add=(node,...children)=>{node.append(...children);return node};
const check=(ok)=>{if(!ok)throw Error('invalid reader dossier')};
const decimal=/^(0|[1-9][0-9]*)(\.[0-9]+)?$/;
function validate(d){
 check(d?.format==='satac-carbon-reader-review-v1'&&d.public_dispatch_allowed===false&&d.publication_decision===null&&d.canonical_writes===0&&d.cell_statistic_asserted===false&&d.range_reconciled===false&&d.counts_reconciled===false&&d.source?.doi==='10.1594/PANGAEA.940746'&&d.source?.license==='CC BY 4.0'&&typeof d.source.citation==='string'&&/^[0-9a-f]{64}$/.test(d.source.normalized_tsv_sha256)&&d.article?.id==='al_wajh_carbonate_lagoon'&&d.article.section?.title==='المنهج'&&typeof d.article.title==='string'&&typeof d.article.section.text==='string'&&Array.isArray(d.samples)&&d.samples.length===157);
 const found=new Map();
 for(const s of d.samples){
  const p=s.reported_event_point;
  check(/^Al_Wajh_[1-9][0-9]*$/.test(s.event_label)&&!found.has(s.event_label)&&p?.role==='sampling_event_point_only'&&typeof p.latitude==='string'&&decimal.test(p.latitude)&&+p.latitude<=90&&typeof p.longitude==='string'&&decimal.test(p.longitude)&&+p.longitude<=180&&p.uncertainty_m===null&&typeof p.elevation_m==='string'&&Number.isFinite(Number(p.elevation_m))&&s.sampling_context?.reference_year==='2019'&&s.sampling_context.individual_date===null&&Array.isArray(s.observations)&&s.observations.length===2);
  check(s.observations.every((o,i)=>o.metric?.quantity===metrics[i]&&o.metric.unit==='percent'&&o.metric.definition_id==='geology'&&o.metric.definition_version===1&&o.subject?.entity_id===null&&o.time?.kind==='unknown'&&o.time.from===null&&o.time.to===null&&o.uncertainty===null&&typeof o.value==='string'&&decimal.test(o.value)&&+o.value<=100&&typeof o.source?.locator==='string'&&o.source.key==='pangaea_940746'&&typeof o.method?.description==='string'));
  found.set(s.event_label,s);
 }
 check(Object.keys(d.levels??{}).length===16);
 for(let level=0;level<=15;level++){
  const index=d.levels[level];check(index&&typeof index==='object'&&!Array.isArray(index));
  const seen=new Set();
  for(const [cell,events] of Object.entries(index)){
   check(/^[0-9a-f]{15}$/.test(cell)&&parseInt(cell[1],16)===level&&Array.isArray(events)&&events.length>0);
   for(const event of events){check(found.has(event)&&!seen.has(event));seen.add(event)}
  }
  check(seen.size===found.size);
 }
 check(Array.isArray(d.outside_reported_range)&&d.outside_reported_range.every(x=>found.get(x.event)?.observations[1].value===x.toc_pct));
 return found;
}
const indexFor=level=>data.levels[level];
const cellOf=(level,event)=>Object.keys(indexFor(level)).find(c=>indexFor(level)[c].includes(event));
const first=()=>data.samples[0].event_label;
function fallback(){return {level:'8',cell:cellOf('8',first()),event:first(),metric:metrics[1],other:'',view:'samples'}}
function parse(){
 const f=fallback(),raw=location.hash.slice(1);if(!raw||raw.length>300)return f;
 try{
  const p=new URLSearchParams(raw),keys=Object.keys(f);
  if([...p.keys()].length!==keys.length||keys.some(k=>p.getAll(k).length!==1))return f;
  const s=Object.fromEntries(keys.map(k=>[k,p.get(k)]));
  if(!/^(0|[1-9]|1[0-5])$/.test(s.level)||!Object.hasOwn(indexFor(s.level),s.cell)||!indexFor(s.level)[s.cell].includes(s.event)||!metrics.includes(s.metric)||!['samples','article'].includes(s.view)||(s.other&&(!byEvent.has(s.other)||s.other===s.event)))return f;
  return s;
 }catch{return f}
}
function go(s,focus){const hash='#'+new URLSearchParams(s).toString();if(location.hash!==hash)history.pushState(null,'',hash);render(focus)}
function select(id,label,options,current,change){
 const wrap=el('div'),lab=el('label',label),n=el('select');n.id=id;lab.htmlFor=id;
 for(const [value,text] of options){const o=el('option',text);o.value=value;n.append(o)}
 n.value=current;n.addEventListener('change',()=>change(n.value));return add(wrap,lab,n);
}
function button(id,label,fn){const n=el('button',label);n.id=id;n.type='button';n.addEventListener('click',fn);return n}
function sourceLink(){const a=el('a','سجل PANGAEA.940746');a.href='https://doi.org/10.1594/PANGAEA.940746';a.target='_blank';a.rel='noopener noreferrer';return a}
function plot(s){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 360 225');svg.setAttribute('role','img');svg.setAttribute('aria-label','مخطط نقاط مواقع العينات؛ ليس خريطة حدود أو تغطية');
 const points=data.samples.map(x=>x.reported_event_point),lons=points.map(p=>+p.longitude),lats=points.map(p=>+p.latitude),minX=Math.min(...lons),maxX=Math.max(...lons),minY=Math.min(...lats),maxY=Math.max(...lats);
 const scale=Math.min(330/(maxX-minX||1),195/(maxY-minY||1));
 const active=new Set(indexFor(s.level)[s.cell]);
 for(const row of [...data.samples.filter(x=>x.event_label!==s.event),byEvent.get(s.event)]){
  const p=row.reported_event_point,c=document.createElementNS(svg.namespaceURI,'circle'),selected=row.event_label===s.event;
  c.setAttribute('cx',String(15+(+p.longitude-minX)*scale));c.setAttribute('cy',String(210-(+p.latitude-minY)*scale));c.setAttribute('r',selected?'5':active.has(row.event_label)?'3.2':'2');
  c.setAttribute('fill',selected?'#a86218':active.has(row.event_label)?'#205a4e':'#a9b8ad');c.dataset.event=row.event_label;svg.append(c);
 }
 return svg;
}
function measurement(event,metric,level){
 const row=byEvent.get(event),o=row.observations.find(x=>x.metric.quantity===metric),p=row.reported_event_point;
 const v=el('strong',o.value+'%','measure code');v.dataset.value=o.value;
 const block=add(el('section',undefined,'panel'),el('h2',event,'code'),el('p',labels[metric]),v,
 el('p','خلية H3: '+cellOf(level,event),'code'),el('p','خط الطول / العرض: '+p.longitude+' / '+p.latitude,'code'),
 el('p','ارتفاع الحدث المبلغ عنه: '+p.elevation_m+' م؛ عمق الرواسب المبلغ عنه صفر متر وليس عمق المياه.'),
 el('p','أخذ العينة: مارس 2019 بحسب المصدر. تاريخ التحليل وعدم اليقين العددي غير متاحين.','muted'),
 el('p',o.method.description),el('p',o.source.locator,'code'));
 block.dataset.sample=event;
 if(metric===metrics[1]&&data.outside_reported_range.some(x=>x.event===event))block.append(el('p','القيمة أقل من الحد الأدنى الوارد في ملخص المصدر؛ محفوظة كما وردت في الجدول.','notice'));
 return block;
}
function render(focus){
 const s=parse(),idx=indexFor(s.level),events=idx[s.cell];
 main.replaceChildren(el('h1','ماذا تسجل رواسب الوجه؟'),el('p','عينات الرواسب البحرية · حملة مارس 2019 · مادة مراجعة غير منشورة','muted'));
 if(s.view==='article'){
  main.append(add(el('article',undefined,'panel'),el('h2',data.article.title),el('h3',data.article.section.title),el('p',data.article.section.text),el('p','مقتطف من الكتالوج المحلي؛ ليس قراءة إصدار عام.','notice'),button('back','العودة إلى العينات',()=>go({...s,view:'samples'},'article-link'))));
 }else{
  const controls=add(el('div',undefined,'controls'),
   select('level','مستوى H3',Object.keys(data.levels).map(x=>[x,x]),s.level,x=>go({...s,level:x,cell:cellOf(x,s.event)},'level')),
   select('cell','الخلية المفهرسة',Object.entries(idx).map(([c,rows])=>[c,c+' · '+rows.length]),s.cell,x=>go({...s,cell:x,event:idx[x][0],other:s.other===idx[x][0]?'':s.other},'cell')),
   select('event','العينة',events.map(x=>[x,x]),s.event,x=>go({...s,event:x,other:s.other===x?'':s.other},'event')),
   select('metric','الكمية',metrics.map(x=>[x,labels[x]]),s.metric,x=>go({...s,metric:x},'metric')));
  const count=el('p',events.length+' سجل في الخلية من '+data.samples.length+' سجلًا في المصدر.','count');count.id='cell-count';
  main.append(add(el('section',undefined,'panel'),controls,count,plot(s),el('p','مخطط نقاط غير مساحي؛ اللون يميز الخلية المختارة والعينة. لا حدود أو استيفاء أو تصنيف بحري.','muted')),
   select('other','عينة ثانية للمقارنة (من كامل المصدر)',[['','دون مقارنة'],...data.samples.filter(x=>x.event_label!==s.event).map(x=>[x.event_label,x.event_label])],s.other,x=>go({...s,other:x},'other')),
   add(el('div',undefined,'cards'),measurement(s.event,s.metric,s.level),...(s.other?[measurement(s.other,s.metric,s.level)]:[])),
   el('p','عرض جانبي لقيم فردية من الكمية نفسها؛ لا يمثل تغيرًا زمنيًا أو متوسط خلية أو علاقة سببية.','notice'),
   button('article-link','اقرأ المنهج في الموسوعة',()=>go({...s,view:'article'})));
 }
 main.append(add(el('section',undefined,'panel'),el('h2','المصدر وحدود القراءة'),sourceLink(),el('p',data.source.citation),el('p',data.source.license),el('p','اختلاف المدى بين الملخص والجدول وعدد القياسات بين الدراسة والبيانات لم يُحسم. لا تعني نقاط المصدر تغطية المكان.')));
 lastRenderedHash=location.hash;
 (document.getElementById(focus)||main).focus();
}
async function start(){try{const response=await fetch('/review-data.json',{cache:'no-store'});if(!response.ok)throw Error('unavailable');data=await response.json();byEvent=validate(data);const restore=()=>{if(lastRenderedHash!==location.hash)render()};window.addEventListener('popstate',restore);window.addEventListener('hashchange',restore);render()}catch{main.replaceChildren(el('h1','مادة المراجعة غير متاحة'),el('p','لم تُعرض قيم بديلة.','notice'))}}
start();
