// Isolated RTL reader, generated from the recorded dating candidate.
'use strict';
const main=document.getElementById('main');
let dossier, d, contexts, measurements;
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const add=(n,...xs)=>{n.append(...xs);return n};
const check=ok=>{if(!ok)throw Error('invalid dossier')};
const signed=/^-[1-9][0-9]*$/, positive=/^[1-9][0-9]*$/;
const range=w=>w?.scale==='source_signed_calendar_year_fields'&&w.calendar_normalized===false&&signed.test(w.from)&&signed.test(w.to)&&+w.from<=+w.to;
const describe=w=>String(-Number(w.from))+'–'+String(-Number(w.to))+' ق.م.';
function validate(x){
 check(x?.format==='satac-dadan-reader-review-v1'&&x.publication_decision===null&&x.public_dispatch_allowed===false);
 const d=x.dating;check(d?.format==='satac-dadan-dating-review-v1'&&d.article==='dadan_early_date_palms'&&d.publication_decision===null&&d.public_dispatch_allowed===false&&d.canonical_writes===0&&d.calendar_normalized===false&&d.recalibrated===false&&d.geometry_asserted===false&&d.temporal_extent_asserted===false&&d.canonical_identity_resolved===false&&d.local_presence_asserted===false&&d.original_bytes_verified===false&&/^[a-f0-9]{64}$/.test(d.extract_sha256));
 check(d.sources?.main?.doi==='10.23708/4ZHYZU'&&d.sources.main.dataset_version===4&&d.sources?.c14?.doi==='10.23708/C5N9CM'&&d.sources.c14.dataset_version===2);
 check(d.contexts?.length===2&&d.measurements?.length===3&&d.context_count===2&&d.measurement_count===3);
 const cs=new Map(),ms=new Map(),keys=new Set();
 for(const c of d.contexts){check([113,115].includes(c.source_row_id)&&!cs.has(c.reference_key)&&c.entity_id===null&&range(c.reported_context_window)&&typeof c.description==='string'&&typeof c.fragment_inventory_as_reported==='string'&&c.excavation_year_as_reported==='2019'&&c.source?.locator==='ID_DB='+c.source_row_id);cs.set(c.reference_key,c)}
 for(const m of d.measurements){
  const o=m.observation,w=m.reported_calibrated_window;
  check([40,41,42].includes(m.source_row_id)&&!ms.has(String(m.source_row_id))&&cs.has(m.context_reference_key)&&!keys.has(m.sample_reference_key)&&o?.subject?.reference_key===m.sample_reference_key&&o.subject.entity_id===null&&o.metric?.unit==='radiocarbon_years_bp'&&o.metric.quantity==='reported_radiocarbon_age'&&o.time?.kind==='unknown'&&o.time.from===null&&o.time.to===null&&o.uncertainty===null&&positive.test(o.value)&&positive.test(m.reported_plus_minus?.value)&&m.reported_plus_minus.confidence===null&&m.reported_plus_minus.unit===o.metric.unit&&range(w)&&w.curve==='IntCal20'&&w.probability===null&&range(m.c14_context_window)&&typeof m.lab_code_as_reported==='string'&&typeof m.sample_number_as_reported==='string'&&['Seed','Petiole'].includes(m.anatomical_part_as_reported)&&m.preservation_as_reported==='Charred'&&typeof m.source_locator==='string'&&m.source_locator===o.source?.locator);
  keys.add(m.sample_reference_key);ms.set(String(m.source_row_id),m);
 }
 check(cs.size===2&&ms.size===3&&[...ms.values()].every(m=>cs.get(m.context_reference_key).source_row_id===(m.source_row_id===40?115:113)));
 check(d.context_window_discrepancies?.length===1&&d.context_window_discrepancies[0].measurement_id===40&&d.context_window_discrepancies[0].reconciled===false);
 check(x.article?.id===d.article&&typeof x.article.title==='string'&&x.article.sections?.length===2&&x.article.sections.every(s=>typeof s.title==='string'&&typeof s.text==='string'));
 return [cs,ms];
}
const contextOf=m=>contexts.get(m.context_reference_key);
const fallback=()=>({context:'113',sample:'41',other:'',view:'dating'});
function parse(){
 const f=fallback(),raw=location.hash.slice(1);if(!raw||raw.length>200)return f;
 const p=new URLSearchParams(raw),keys=Object.keys(f);if([...p.keys()].length!==keys.length||keys.some(k=>p.getAll(k).length!==1))return f;
 const s=Object.fromEntries(keys.map(k=>[k,p.get(k)]));const m=measurements.get(s.sample);
 if(!m||String(contextOf(m).source_row_id)!==s.context||!['dating','article'].includes(s.view)||(s.other&&(!measurements.has(s.other)||s.other===s.sample)))return f;
 return s;
}
function go(s,focus){const hash='#'+new URLSearchParams(s).toString();if(location.hash!==hash)history.pushState(null,'',hash);render(focus)}
function select(id,label,options,current,fn){const wrap=el('div'),lab=el('label',label),n=el('select');n.id=id;lab.htmlFor=id;for(const [v,t] of options){const o=el('option',t);o.value=v;n.append(o)}n.value=current;n.addEventListener('change',()=>fn(n.value));return add(wrap,lab,n)}
function button(id,text,fn){const n=el('button',text);n.type='button';n.id=id;n.addEventListener('click',fn);return n}
function link(doi,label){const a=el('a',label);a.href='https://doi.org/'+doi;a.target='_blank';a.rel='noopener noreferrer';return a}
const part=m=>m.anatomical_part_as_reported==='Seed'?'بذرة متفحمة':'عنق ورقة متفحم';
function sampleCard(m){
 const c=contextOf(m),o=m.observation,w=m.reported_calibrated_window;
 const box=el('section',undefined,'panel');box.dataset.sample=String(m.source_row_id);
 const v=el('strong',o.value+' ± '+m.reported_plus_minus.value+' BP','measure code');v.dataset.age=o.value;
 add(box,el('h2','السجل '+m.source_row_id+' — '+part(m)),el('p','السياق '+c.source_row_id),v,
 el('p','تاريخ التحليل المخبري غير معلوم؛ مستوى دلالة ± غير متحقق.','muted'),
 el('p','النطاق المعاير: '+describe(w)),el('p','منحنى IntCal20؛ مستوى الاحتمال غير متحقق.'),
 el('p','نطاق السياق في الجدول الأساسي: '+describe(c.reported_context_window)),
 el('p','نطاق السياق في جدول C14: '+describe(m.c14_context_window)),
 el('p',m.c14_context_description,'code'),el('p','معرف العينة: '+m.sample_number_as_reported,'code'),
 el('p','رمز المختبر: '+m.lab_code_as_reported,'code'),el('p',m.source_locator,'code'),
 link(d.sources.c14.doi,'جدول التأريخ بالكربون المشع'));
 if(m.c14_context_window.from!==c.reported_context_window.from||m.c14_context_window.to!==c.reported_context_window.to)
  box.append(el('p','اختلاف نطاق السياق بين الجدولين؛ لم يُصالح. لا يعمم تاريخ العينة على كل السياق.','notice'));
 return box;
}
function render(focus){
 const s=parse(),m=measurements.get(s.sample),c=contextOf(m);
 main.replaceChildren(el('h1','كيف تؤرخ بقايا نخيل دادان؟'),el('p','تل السليمية — معاينة نتائج مصدرية، وليست مدة زراعة أو تأريخًا مستقلًا.','notice'));
 if(s.view==='article'){
  const a=el('article',undefined,'panel');a.append(el('h2',dossier.article.title));
  for(const section of dossier.article.sections)a.append(el('h3',section.title),el('p',section.text));
  a.append(el('p','معاينة تحريرية غير منشورة؛ حُرر هذا النص قبل استرجاع صفوف التأريخ الفردية. تعرض شاشة السجلات نتائج الاسترجاع اللاحق دون تغيير النص التاريخي.','notice'),button('back','العودة إلى سجل التأريخ',()=>go({...s,view:'dating'},'article-link')));main.append(a);
 }else{
  const controls=el('div',undefined,'controls');
  add(controls,
   select('context','السياق الأثري',[...contexts.values()].map(x=>[String(x.source_row_id),'السياق '+x.source_row_id]),s.context,v=>{const next=[...measurements.values()].find(x=>String(contextOf(x).source_row_id)===v);go({...s,context:v,sample:String(next.source_row_id),other:s.other===String(next.source_row_id)?'':s.other},'context')}),
   select('sample','سجل التأريخ',[...measurements.values()].filter(x=>x.context_reference_key===m.context_reference_key).map(x=>[String(x.source_row_id),String(x.source_row_id)+' — '+part(x)]),s.sample,v=>go({...s,sample:v,other:s.other===v?'':s.other},'sample')),
   select('other','عرض سجل آخر بجانبه',[['','دون مقارنة'],...[...measurements.values()].filter(x=>String(x.source_row_id)!==s.sample).map(x=>[String(x.source_row_id),'السجل '+x.source_row_id])],s.other,v=>go({...s,other:v},'other')));
  main.append(controls,add(el('section',undefined,'panel'),el('h2','السياق '+c.source_row_id),el('p',c.description,'code'),el('p','نطاق السياق: '+describe(c.reported_context_window)),el('p','الحفر: '+c.excavation_year_as_reported+'؛ البقايا كما وردت في المصدر:'),el('p',c.fragment_inventory_as_reported,'code'),el('p','جرد الشظايا لا يمثل عدد النباتات.'),link(d.sources.main.doi,'جدول السياقات الأثرية النباتية')));
  const cards=el('div',undefined,'cards');cards.append(sampleCard(m));if(s.other)cards.append(sampleCard(measurements.get(s.other)));main.append(cards);
  if(s.other)main.append(el('p','عرض متجاور فقط؛ لا طرح للأعمار أو استنتاج تغير تاريخي.','notice'));
  main.append(button('article-link','قراءة المعاينة الموسوعية',()=>go({...s,view:'article'},'back')));
 }
 if(focus)document.getElementById(focus)?.focus();
}
function unavailable(){main.replaceChildren(el('h1','مادة المراجعة غير متاحة'),el('p','تعذر التحقق من سجل التأريخ المحلي.'))}
fetch('/review-data.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('load');return r.json()}).then(x=>{[contexts,measurements]=validate(x);dossier=x;d=x.dating;render();window.addEventListener('hashchange',()=>render())}).catch(unavailable);
