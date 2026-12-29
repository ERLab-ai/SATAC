// Review-only prototype, served with the validated D11-d report on loopback.
'use strict';
const main=document.getElementById('main');
const groups=['total','saudi','non_saudi'];
const years=['1974','1992'];
const views=['scene','observation','compare','evidence','reading','related'];
const destinations=['saudi_census','riyadh_urban','saudi_development_plans','women_education'];
let editorial;
let report,records,lastRenderedHash=null,lastRenderedView=null;
const fmt=v=>BigInt(v).toLocaleString('en-US');
function el(tag,txt,cls){const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n}
function append(parent,...nodes){parent.append(...nodes);return parent}
function button(label,fn,pressed,primary=false){const n=el('button',label,primary?'primary':undefined);n.type='button';n.dataset.focusKey=label;if(pressed!==undefined)n.setAttribute('aria-pressed',String(pressed));n.addEventListener('click',fn);return n}
function parse(){
 const fallback={view:'scene',group:'total',year:'1974'};
 try{
  const raw=location.hash.slice(1);
  if(!raw||raw.length>240)return fallback;
  const p=new URLSearchParams(raw);
  const s={view:p.get('view'),group:p.get('group'),year:p.get('year')};
  const keys=s.view==='related'?['view','group','year','target','origin']:['view','group','year'];
  if([...p.keys()].length!==keys.length||keys.some(k=>p.getAll(k).length!==1))return fallback;
  if(!views.includes(s.view)||!groups.includes(s.group)||!years.includes(s.year))return fallback;
  if(s.view==='related'){
   s.target=p.get('target');s.origin=p.get('origin');
   if(!destinations.includes(s.target)||!['scene','reading','compare'].includes(s.origin))return fallback;
  }
  return s;
 }catch{return fallback}
}
function go(s){
 const hash='#'+new URLSearchParams(s).toString();
 if(location.hash===hash)return;
 // Update URL and DOM in the same activation. An asynchronous hashchange
 // must never replace the freshly focused next control after a year choice.
 const focusKey=document.activeElement?.dataset.focusKey;
 history.pushState(null,'',hash);
 render(focusKey);
}
function restore(){
 // Back/forward can dispatch both popstate and hashchange for one entry.
 if(lastRenderedHash!==location.hash)render();
}
function validate(r){
 if(r?.version!=='satac-census-measurement-candidate-report-v1'||r.public_dispatch_allowed!==false||
    r.canonical_claim_versions!==null||r.transformation_candidate_created!==false||r.origin?.seed_id!=='census-population'||
    r.origin?.article_id!=='saudi_census_1974'||!Array.isArray(r.observations)||r.observations.length!==6||
    !Array.isArray(r.limitations)||r.limitations.length<5||r.source?.url!=='https://gulfmigration.grc.net/population-by-citizenship-saudi-non-saudi-and-sex-1974-1992-2004-2010/')throw Error('invalid review report');
 const found=new Map();
 for(const o of r.observations){
  if(o.subject?.entity_id!==null||o.metric?.definition_id!=='population'||o.metric?.unit!=='persons'||
    o.scope?.key!=='national_census_reporting_scope'||o.time?.kind!=='reference_year'||o.time.from!==o.time.to||
    !years.includes(o.time.from)||!groups.includes(o.stratum?.key)||typeof o.value!=='string'||! /^(0|[1-9][0-9]{0,29})$/.test(o.value)||
    o.source?.basis!=='secondary_report'||o.source?.key!=='glmm'||typeof o.source.locator!=='string')throw Error('invalid observation');
  const key=o.stratum.key+':'+o.time.from;
  if(found.has(key))throw Error('duplicate observation');
  found.set(key,o);
 }
 for(const g of groups){
  const b=found.get(g+':1974'),a=found.get(g+':1992'),c=r.comparisons?.[g];
  if(!b||!a||!c||c.method_comparability!=='not_assessed'||c.historical_change_asserted!==false||
    c.causality_asserted!==false||c.public_dispatch_allowed!==false||
    c.difference!==(BigInt(a.value)-BigInt(b.value)).toString())throw Error('invalid comparison');
 }
 return found;
}
function validateEditorial(r){
 if(r?.version!=='satac-census-editorial-review-v1'||r.public_dispatch_allowed!==false||
    r.release_id!==null||r.publication_decision!==null||r.anchor!=='saudi_census_1974'||
    r.ranking_rule!=='curated_catalog_order_v1'||!Array.isArray(r.paths)||r.paths.length!==destinations.length)
    throw Error('invalid editorial review');
 for(let i=0;i<r.paths.length;i++){
  const p=r.paths[i];
  if(p.target!==destinations[i]||p.basis?.kind!=='catalog_related_reference'||p.basis.from!==r.anchor||
     p.basis.to!==p.target||p.historical_relation_asserted!==false||p.causality_asserted!==false||
     p.local_presence_asserted!==false||![p.question,p.reason,p.title,p.summary,p.excerpt?.title,p.excerpt?.text].every(v=>typeof v==='string'&&v.trim())||
     !Array.isArray(p.references)||!p.references.length||!p.references.every(x=>typeof x.title==='string'&&typeof x.url==='string'&&x.url.startsWith('https://')))
    throw Error('invalid editorial path');
 }
 return validate(r.measurement);
}
function relatedCards(s){
 const section=append(el('section',undefined,'panel'),el('h2','إلى أين يقودنا هذا السؤال؟'),
   el('p','إحالات تحريرية من المقال المرتبط بالتعداد؛ لا تثبت علاقة تاريخية أو سببية.','muted'));
 for(const p of editorial.paths){
  const b=button(p.question,()=>go({view:'related',group:s.group,year:s.year,target:p.target,origin:s.view}));
  b.dataset.target=p.target;
  const card=append(el('div',undefined,'measure'),b,el('p',p.reason,'muted'),el('small',p.title));
  section.append(card);
 }
 return section;
}
function relatedReading(s){
 const p=editorial.paths.find(x=>x.target===s.target);
 const section=append(el('article',undefined,'panel'),
   button('العودة إلى سياق الظاهرة',()=>go({view:s.origin,group:s.group,year:s.year})),
   el('p','سبب الانتقال: '+p.reason,'notice'),el('h2',p.title),el('p',p.summary),
   el('h2',p.excerpt.title),el('p',p.excerpt.text),
   el('p','مقتطف من كتالوج مراجعة مثبت، لا إعادة تحقق من المصدر ولا ادعاء إتاحة ضمن إصدار عام.','muted'),
   el('h2','المراجع المسجلة في المقال'));
 for(const ref of p.references){
  const link=el('a',ref.title);link.href=ref.url;link.target='_blank';link.rel='noopener noreferrer';
  section.append(append(el('p'),link));
 }
 section.append(el('p','إحالة تحريرية، لا استنتاج لتزامن أو سببية أو انطباق القياس الوطني محليًا.','notice'));
 return section;
}
const get=(s,year=s.year)=>records.get(s.group+':'+year);
function groupActions(s){return append(el('div',undefined,'actions'),...groups.map(g=>button(get({...s,group:g}).stratum.description,()=>go({...s,group:g}),g===s.group)))}
function yearActions(s){return append(el('div',undefined,'actions'),...years.map(y=>button(y,()=>go({...s,year:y}),y===s.year)))}
function navigation(s){return append(el('div',undefined,'actions'),
 button('العودة إلى المشهد',()=>go({...s,view:'scene'})),
 button('قراءة القياس',()=>go({...s,view:'observation'}),s.view==='observation'),
 button('قارن القياسين',()=>go({...s,view:'compare'}),s.view==='compare'),
 button('الشاهد والمصدر',()=>go({...s,view:'evidence'}),s.view==='evidence'),
 button('كيف نفسر الفرق؟',()=>go({...s,view:'reading'}),s.view==='reading'))}
function measure(o,max){
 const node=el('section',undefined,'measure');node.dataset.year=o.time.from;
 const value=el('strong',fmt(o.value));value.dataset.value=o.value;value.dir='ltr';
 const track=el('div',undefined,'track');track.setAttribute('aria-hidden','true');
 const bar=el('div',undefined,'bar');bar.style.width=(max===0n?'0':String(Number(BigInt(o.value)*10000n/max)/100))+'%';track.append(bar);
 return append(node,el('h2','تعداد '+o.time.from),value,el('small','شخص — '+o.stratum.description),track,
   el('p','سنة مرجعية للقياس؛ ليست مدة استمرار العدد.','muted'));
}
function render(focusKey){
 if(!report)return;
 const s=parse(),o=get(s),b=get(s,'1974'),a=get(s,'1992');
 const sameView=lastRenderedView===s.view;
 const h=el('h1',({scene:'كيف نقرأ تغير السكان عبر الزمن؟',observation:'ماذا يسجل التعداد؟',
   compare:'ماذا تغير بين القياسين؟',evidence:'إلى أين يقودنا الشاهد؟',reading:'ما الذي نعرفه، وما الذي لا نعرفه؟',
   related:editorial.paths.find(p=>p.target===s.target)?.question})[s.view]);
 main.replaceChildren(el('div','الإنسان · السكان والمجتمعات','kicker'),h,
  append(el('div',undefined,'context'),el('span','المملكة العربية السعودية — نطاق التعداد الوطني'),el('span','1974 / 1992'),el('span','السكان والمجتمعات · population@1')),
  el('p','مادة مراجعة داخلية من مصدر ثانوي منسوب للتعدادات الوطنية؛ لا تمثل ادعاءً منشورًا أو ربطًا بكيان معرفي معتمد.','notice'));
 if(s.view==='related'){
  main.append(relatedReading(s));
 }else if(s.view==='scene'){
  const card=append(el('section',undefined,'panel'),el('h2','التعداد باب لاكتشاف المجتمع'),
   el('p','نقارن ما سجله تعدادان، ثم نقرأ المصدر وقواعد الإسناد السكاني. لا نرسم توزيعًا داخل الخلايا ولا نملأ السنوات الواقعة بينهما.'),
   groupActions(s),yearActions(s),button('استكشف القياس',()=>go({...s,view:'observation'}),undefined,true));
  main.append(card);
 }else{
  main.append(navigation(s),groupActions(s));
  if(s.view==='observation'){
   main.append(yearActions(s),measure(o,BigInt(o.value)),el('p',o.method.description,'muted'));
  }else if(s.view==='compare'){
   const max=BigInt(b.value)>BigInt(a.value)?BigInt(b.value):BigInt(a.value);
   const diff=el('strong',fmt(report.comparisons[s.group].difference));diff.id='difference';diff.dir='ltr';
   main.append(append(el('div',undefined,'measures'),measure(b,max),measure(a,max)),
      append(el('section',undefined,'delta'),el('h2','الفرق الحسابي بين العددين'),diff,el('p','عدد الأشخاص؛ لا يثبت صافي الهجرة أو الزيادة الطبيعية أو التكافؤ المنهجي.')));
  }else if(s.view==='evidence'){
   const link=el('a','جدول GLMM وملحقه الفني');link.href=report.source.url;link.target='_blank';link.rel='noopener noreferrer';
   const list=el('ul');for(const x of [b,a])list.append(el('li',x.source.locator));
   main.append(append(el('section',undefined,'panel'),el('h2','موضع القياسين في المصدر'),link,list,
    el('p','مصدر ثانوي؛ لم تُعاين مجلدات التعداد الأصلية. لا مراجع مخترعة ولا إحالة تلقائية إلى مصادر غير متاحة.')));
  }else{
   const list=el('ul');for(const line of report.limitations)list.append(el('li',line));
   main.append(append(el('section',undefined,'panel'),el('h2','حدود القراءة والتفسير'),list,
    el('p','سؤال متابعة: كيف نميز أثر قواعد العد من التحول الديموغرافي نفسه؟ سؤال تحريري مفتوح، لا فرضية مثبتة.')));
  }
 }
 if(['scene','compare','reading'].includes(s.view))main.append(relatedCards(s));
 lastRenderedHash=location.hash;
 lastRenderedView=s.view;
 // Keep the activated filter focused when changing a selection in one view.
 // A new view or history restoration starts at the main landmark.
 const replacement=sameView&&typeof focusKey==='string'
  ? [...main.querySelectorAll('button[data-focus-key]')].find(n=>n.dataset.focusKey===focusKey)
  : null;
 (replacement||main).focus();
}
async function start(){
 try{
  const response=await fetch('/review-data.json',{cache:'no-store'});
  if(!response.ok)throw Error('report unavailable');
  const r=await response.json();
  records=validateEditorial(r);editorial=r;report=r.measurement;
  window.addEventListener('hashchange',restore);
  window.addEventListener('popstate',restore);
  render();
 }catch{main.replaceChildren(el('h1','مادة المراجعة غير متاحة'),el('p','لا يمكن عرض القياسات دون ملف مراجعة صالح. لم تُعرض قيم بديلة.','notice'))}
}
start();
