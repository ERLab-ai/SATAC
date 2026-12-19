import type {ReactNode} from 'react';
import type {ArticleDetail} from './api';

// Original explanatory diagrams. Facts and labels follow the corresponding
// released article; diagrams are not surveys, reconstructions or scale maps.
type Item={title:string;caption:string;render:()=>ReactNode;legend?:string[]};
const ink='#334155',blue='#397da3',sand='#d9b98a',earth='#a77a58',light='#f5efe3',water='#9ed4e7',green='#54846d';
const label=(x:number,y:number,t:string,size=13,fill=ink)=><text x={x} y={y} fill={fill} fontSize={size} textAnchor="middle" direction="rtl">{t}</text>;
const box=(x:number,y:number,w:number,h:number,t:string,color=light)=><g><rect x={x} y={y} width={w} height={h} rx="7" fill={color} stroke={ink} strokeWidth="1"/>{label(x+w/2,y+h/2+4,t,13)}</g>;
const arrow=(x:number,y:number,x2:number,y2:number,color=ink)=>{const angle=Math.atan2(y2-y,x2-x),r=6;return <g stroke={color} strokeWidth="2" fill="none" strokeLinecap="round"><path d={`M${x} ${y} L${x2} ${y2}`}/><path d={`M${x2-r*Math.cos(angle-.55)} ${y2-r*Math.sin(angle-.55)} L${x2} ${y2} L${x2-r*Math.cos(angle+.55)} ${y2-r*Math.sin(angle+.55)}`}/></g>};
const diagrams:Record<string,Item>={
 saq_aquifer:{title:'مقطع تعليمي لخزان رملي',caption:'مخطط نوعي غير مقاس؛ لا يمثل مقطعًا ميدانيًا لخزان الساق أو عمقًا حقيقيًا.',legend:['الأزرق: وسط رملي مشبع','البني: طبقات محيطة','الأسهم: حركة محتملة للماء'],render:()=> <>
  <path d="M12 47 Q65 24 116 50 T308 54 L308 95 Q220 87 130 75 T12 67Z" fill={sand}/>
  <path d="M12 67 Q90 65 130 75 T308 95 L308 144 Q215 132 130 116 T12 109Z" fill={water} stroke={blue}/>
  <path d="M12 109 Q90 105 130 116 T308 144 V178 H12Z" fill={earth}/>
  {Array.from({length:9},(_,i)=><circle key={i} cx={30+i*31} cy={88+i*4} r="2" fill={blue}/>)}
  {arrow(34,20,34,68,blue)}{arrow(75,87,129,95,blue)}{arrow(155,104,217,118,blue)}
  {label(85,18,'انكشاف الطبقة',12)}{label(233,78,'طبقات محيطة',12)}{label(160,150,'وسط منخفض النفاذية',12,'#fff')}{label(230,111,'مسامات متصلة',12)}
 </>},
 harrat_lunayyir_2009:{title:'قاطع صهاري دون ثوران سطحي',caption:'رسم تفسيري لمفهوم التداخل الصهاري في مقال حدث 2009، وليس قياسًا لشكل القاطع أو عمقه.',legend:['الأحمر: تداخل صهاري','الخط العلوي: السطح','النقاط: زلازل توضيحية غير مرصودة'],render:()=> <>
 <path d="M12 47 Q80 51 128 39 T206 43 T308 47 V180 H12Z" fill={sand} stroke={ink}/>
 <path d="M12 91 H308 M12 137 H308" stroke={earth} strokeWidth="2" strokeDasharray="6 4"/>
 <path d="M155 180 L168 180 L179 67 L168 65Z" fill="#c95443" stroke="#993f33"/>
 {arrow(160,158,172,84,'#fff')}
 {[[-30,0],[28,10],[-46,32],[39,39],[-22,56]].map(([x,y],i)=><circle key={i} cx={168+x} cy={81+y} r="4" fill="#6d4e76"/>)}
 {label(160,21,'تشوه السطح',13)}{label(94,120,'صخور القشرة',12)}{label(238,160,'قاطع صهاري',12)}<path d="M205 155 L178 142" stroke={ink}/>
 </>},
 najdi_house:{title:'الفناء والفراغات المحيطة',caption:'مخطط تعليمي عام مستند إلى وصف البيت النجدي؛ ليس مسقطًا لمبنى تاريخي أو مقياسًا للأبعاد.',legend:['المساحة الفاتحة: فناء داخلي','المستطيلات البنية: فراغات مبنية'],render:()=> <>
 <rect x="42" y="18" width="236" height="160" fill={earth} stroke={ink} strokeWidth="3"/>
 <rect x="103" y="57" width="114" height="84" rx="2" fill={light} stroke={ink} strokeWidth="2"/>
 <path d="M103 18 V57 M217 18 V57 M42 99 H103 M217 99 H278 M103 141 V178 M217 141 V178" stroke={ink} strokeWidth="2"/>
 {label(160,104,'فناء داخلي',15)}{label(72,79,'غرفة',11,'#fff')}{label(246,79,'غرفة',11,'#fff')}{label(160,42,'فراغ مبني',11,'#fff')}{label(160,162,'فراغ مبني',11,'#fff')}
 {arrow(160,117,160,141,blue)}{arrow(125,98,104,98,blue)}{arrow(195,98,216,98,blue)}
 </>},
 hijazi_rawashin:{title:'الروشان: الضوء والهواء والخصوصية',caption:'رسم وظيفي رمزي، لا واجهة معمارية موثقة أو إعادة بناء لروشان بعينه.',legend:['الأسهم الزرقاء: حركة الهواء الممكنة','الأسهم الذهبية: دخول الضوء'],render:()=> <>
 <rect x="22" y="20" width="276" height="156" fill={light} stroke={earth}/>
 <rect x="89" y="33" width="142" height="128" fill={earth} stroke={ink} strokeWidth="3"/>
 <rect x="104" y="50" width="112" height="94" fill="#f6e4bf" stroke={ink}/>
 {Array.from({length:7},(_,i)=><path key={'v'+i} d={`M${110+i*16} 50 V144`} stroke={earth} strokeWidth="5"/>)}
 {Array.from({length:5},(_,i)=><path key={'h'+i} d={`M104 ${57+i*20} H216`} stroke={earth} strokeWidth="5"/>)}
 {arrow(27,77,82,77,blue)}{arrow(237,112,289,112,blue)}{arrow(27,29,84,58,'#b28127')}
 {label(54,95,'هواء',11)}{label(263,134,'تهوية',11)}{label(54,23,'ضوء',11)}
 </>},
 desalination_history:{title:'طريقتان للتحلية',caption:'مقارنة تعليمية للعمليات الواردة في المقال؛ لا تصميم لمحطة تشغيلية أو نسب كفاءة.',legend:['الحرارية: تبخير ثم تكثيف','التناضح العكسي: ضغط وأغشية'],render:()=> <>
 {box(96,8,128,30,'مياه البحر',water)}
 {arrow(143,39,86,62)}{arrow(177,39,234,62)}
 {box(13,63,138,36,'التبخير',sand)}{box(169,63,138,36,'الضغط والأغشية',sand)}
 {arrow(82,99,82,122)}{arrow(238,99,238,122)}
 {box(13,123,138,36,'التكثيف',light)}{box(169,123,138,36,'فصل الأملاح',light)}
 {arrow(82,159,133,173)}{arrow(238,159,187,173)}
 {box(99,174,122,26,'ماء محلى',water)}
 </>},
 saudi_development_plans:{title:'محطات في التخطيط التنموي',caption:'تواريخ المحطات من المقال؛ المسافات بين العناصر لا تمثل مدة زمنية أو قياسًا للنتائج.',render:()=> <>
 <path d="M56 20 V184" stroke={blue} strokeWidth="3"/>
 {[[32,'1970','الخطة الخمسية الأولى'],[94,'1975','الخطة الخمسية الثانية'],[156,'2016','إطلاق رؤية 2030']].map(([y,year,t])=><g key={year}><circle cx="56" cy={Number(y)} r="8" fill={blue}/>{label(56,Number(y)-13,String(year),12)}<rect x="82" y={Number(y)-20} width="225" height="40" rx="6" fill={light} stroke={ink}/>{label(194,Number(y)+5,String(t),14)}</g>)}
 </>},
 hejaz_railway:{title:'محطات مختارة من سكة الحجاز',caption:'مخطط ترتيب محطات مختارة من المقال وليس خريطة مسار هندسي؛ الخط التاريخي انتهى في المدينة ولم يصل إلى مكة.',render:()=> <>
 <path d="M65 22 V176" stroke={earth} strokeWidth="6" strokeDasharray="3 6"/><path d="M61 22 V176 M69 22 V176" stroke={ink} strokeWidth="1.5"/>
 {[[25,'دمشق'],[75,'تبوك'],[125,'الحِجر'],[175,'المدينة المنورة']].map(([y,t])=><g key={t}><circle cx="65" cy={Number(y)} r="9" fill={light} stroke={ink} strokeWidth="2"/>{box(93,Number(y)-17,212,34,String(t))}</g>)}
 </>},
 haramain_rail:{title:'محطات قطار الحرمين',caption:'مخطط اتصال موضوعي لمحطات القطار المذكورة في المقال؛ لا يعرض مسافات أو جدول تشغيل.',render:()=> <>
 <path d="M65 22 V178" stroke={blue} strokeWidth="3"/>
 {[[22,'مكة المكرمة'],[62,'جدة'],[102,'مطار الملك عبدالعزيز'],[142,'مدينة الملك عبدالله الاقتصادية'],[182,'المدينة المنورة']].map(([y,t])=><g key={t}><circle cx="65" cy={Number(y)} r="7" fill={blue} stroke={ink}/>{box(86,Number(y)-15,225,30,String(t))}</g>)}
 </>},
 indian_ocean_monsoon:{title:'من المعرفة الموسمية إلى تبادل السلع',caption:'مخطط مفاهيمي مستند إلى المقال؛ لا يصور اتجاهات رياح محددة أو رحلة بحرية مثبتة.',render:()=> <>
 {box(80,10,160,36,'معرفة المواسم',water)}
 {arrow(160,46,160,67)}
 {box(80,68,160,36,'تنظيم الرحلات',light)}
 {arrow(141,104,83,128)}{arrow(179,104,237,128)}
 {box(12,129,142,36,'التموين والإصلاح',sand)}{box(166,129,142,36,'الانتظار والتبادل',sand)}
 {label(160,190,'مرافئ متعددة وشبكات بشرية',13)}
 </>},
 chinese_ceramics_trade:{title:'انتقال السلعة والمعرفة الفنية',caption:'مخطط مفاهيمي، لا ينسب قطعة معينة إلى رحلة موثقة ولا يحدد مسارًا جغرافيًا.',render:()=> <>
 {box(75,10,170,36,'إنتاج الخزف في الصين',light)}
 {arrow(160,46,160,65)}
 {box(75,66,170,36,'المرافئ والوسطاء',water)}
 {arrow(160,102,160,121)}
 {box(75,122,170,36,'الوصول إلى غرب آسيا',sand)}
 {arrow(160,158,160,173)}
 {label(160,190,'استجابة فنية وتقنية محلية',13)}
 </>}
};
// These two editorial treatments are tied to the actual article sections returned
// for this release. A corrected or missing passage must not leave an old visual.
function ReadingVisual({article}:{article:ArticleDetail}){
 const section=(title:string)=>article.sections.find(s=>s.title===title)?.text;
 if(article.id==='mustatils_landscape'){
  const architecture=section('مخطط معماري');
  if(!architecture?.includes('تتميز أمثلة من المستطيلات بجدارين طويلين وبنيتين عند الطرفين،')||
     !architecture.includes('ولا يكفي التشابه الهندسي لإثبات أنها جميعًا بنيت في فترة واحدة.'))return null;
  return <figure data-testid="mustatil-reading-visual" className="topic-visual" style={{margin:'1rem 0',padding:12,border:'1px solid #aab5b7',borderRadius:10,background:'#f9f7f1',color:ink}}>
   <h4>كيف نقرأ مخطط المستطيل؟</h4>
   <svg role="img" aria-label="مخطط رمزي لجدارين طويلين وبنيتين عند الطرفين" viewBox="0 0 320 160" width="100%" style={{display:'block',maxHeight:220}}>
    <rect x="37" y="44" width="246" height="72" fill={light}/>
    <rect x="37" y="44" width="246" height="8" fill={earth} stroke={ink}/><rect x="37" y="108" width="246" height="8" fill={earth} stroke={ink}/>
    <rect x="37" y="44" width="36" height="72" rx="2" fill={sand} stroke={ink}/><rect x="247" y="44" width="36" height="72" rx="2" fill={sand} stroke={ink}/>
    {label(160,27,'جدار طويل')}{label(160,140,'جدار طويل')}
    {label(55,83,'طرف',11)}{label(265,83,'طرف',11)}
   </svg>
   <figcaption>مخطط تعليمي مستند إلى وصف أمثلة في قسم «مخطط معماري»؛ ليس مسقطًا لمنشأة معينة أو قياسًا أو إعادة بناء أثرية.</figcaption>
   <p>ولا يكفي التشابه الهندسي لإثبات أنها جميعًا بنيت في فترة واحدة.</p>
  </figure>;
 }
 if(article.id==='early_arabic_writing'){
  const inscription=section('نقش زهير'),material=section('المخطوط ومادة الكتابة');
  if(!inscription?.includes('نقش زهير المؤرخ بسنة 24هـ')||
     !material?.includes('يتعلق القياس بمادة الرق، لا بتاريخ نسخ النص على وجه القطع.'))return null;
  return <section data-testid="writing-reading-visual" className="topic-visual" aria-label="مقارنة نوعي التأريخ">
   <h3>ما الذي يؤرخه كل شاهد؟</h3>
   <div className="note"><h4>نقش زهير · شاهد مؤرخ</h4><p>{inscription}</p></div>
   <div className="note"><h4>المخطوط · تأريخ مادة الكتابة</h4><p>{material}</p></div>
   <p className="muted">مقارنة في نوع التأريخ، لا سلسلة انتقال خطي أو إثبات تزامن النصين. التفاصيل والمراجع في المقال.</p>
  </section>;
 }
 return null;
}
export default function ArticleVisuals({id,article}:{id:string;article?:ArticleDetail}){
 if(article&&(id==='mustatils_landscape'||id==='early_arabic_writing'))return <ReadingVisual article={article}/>;
 const item=diagrams[id];
 if(!item)return null;
 return <figure data-testid="article-topic-visual" className="topic-visual" style={{margin:'1rem 0',padding:12,border:'1px solid #aab5b7',borderRadius:10,background:'#f9f7f1',color:ink}}>
  <h4 style={{margin:'0 0 .5rem'}}>{item.title}</h4>
  <svg role="img" aria-label={item.title} viewBox="0 0 320 208" width="100%" style={{display:'block',maxHeight:270}}>{item.render()}</svg>
  {item.legend&&<ul style={{fontSize:'.85rem',margin:'.5rem 0',paddingInlineStart:'1.25rem'}}>{item.legend.map(s=><li key={s}>{s}</li>)}</ul>}
  <figcaption style={{fontSize:'.85rem',lineHeight:1.6}}>{item.caption} المصدر المعرفي: نص المقال ومراجعه المدرجة.</figcaption>
 </figure>;
}
