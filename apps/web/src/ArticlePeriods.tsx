export type PeriodEntry={id:string;article_id:string;scale:'deep'|'bce'|'ce';start:number;end:number;label:string;kind:string;title:string;article_title:string;evidence_excerpts:string[]};
const scales=[['deep','تاريخ الأرض والإنسان المبكر'],['bce','قبل الميلاد'],['ce','العصور الميلادية']];
export default function ArticlePeriods({entries,scale,setScale,loading,onSelect}:{entries:PeriodEntry[];scale:string;setScale:(s:string)=>void;loading:boolean;onSelect:(id:string)=>void}){
 const axis=scale==='deep'?[Math.log10(900000000),Math.log10(10000)]:scale==='bce'?[-7000,-1]:[1,2025];
 const pos=(n:number)=>{const v=scale==='deep'?Math.log10(n):n;return Math.max(0,Math.min(100,(v-axis[0])/(axis[1]-axis[0])*100));};
 const axisLabels=scale==='deep'?['900 مليون سنة','10 آلاف سنة']:scale==='bce'?['7000 ق.م','1 ق.م']:['1م','2025م'];
 return <section aria-label="الفترات الزمنية الممتدة">
  <h3>الفترات الزمنية الممتدة</h3>
  <p className="muted">تُقرأ الأعمار قبل الحاضر على مقياس لوغاريتمي مستقل عن التقويم. أشرطة القرون والألفيات حدود اصطلاحية، لا تواريخ بداية ونهاية مؤكدة. نوافذ التأريخ ليست مدة الاستيطان، والمعالم نقاط المقالات العامة.</p>
  <label>المقياس الزمني<select aria-label="المقياس الزمني" value={scale} onChange={e=>setScale(e.target.value)}>{scales.map(([k,t])=><option key={k} value={k}>{t}</option>)}</select></label>
  <p role="status" data-testid="period-count">{loading?'جارٍ التحميل…':entries.length+' فترة أو تقدير زمني'}</p>
  {!loading&&!entries.length&&<p className="muted">لا توجد فترات مطابقة لهذا الاختيار.</p>}
  {!!entries.length&&<div dir="ltr" style={{display:'flex',justifyContent:'space-between',fontSize:'.8rem'}}><span>{axisLabels[0]}</span><span>{axisLabels[1]}</span></div>}
  <ol className="items" style={{listStyle:'none',padding:0}}>
   {entries.map(e=>{const x=pos(e.start),y=pos(e.end),point=e.start===e.end;return <li key={e.id}>
    <button onClick={()=>onSelect(e.article_id)}><strong>{e.label} — {e.title}</strong><small>{e.kind} · {e.article_title}</small></button>
    <div dir="ltr" aria-hidden="true" style={{position:'relative',height:14,margin:'4px 8px 12px',background:'rgba(127,127,127,.14)',borderRadius:4}}>
     <span style={{position:'absolute',left:Math.min(x,y)+'%',width:point?'0':Math.abs(y-x)+'%',height:'100%',background:e.kind.includes('نافذة')?'#ad8542':'#397da3',borderRadius:3,borderLeft:point?'3px solid #397da3':undefined}}/>
    </div>
   </li>})}
  </ol>
 </section>;
}
