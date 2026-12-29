import {useState} from 'react';

// Query presets from the recorded D18-b/c and D20-b outer, uncertain age envelopes.
// These are convenient filters, not a new time scale or formal stage boundaries.
export const geologicalWindows=[
 {id:'ordovician-middle-upper',label:'الأردوفيسي الأوسط والمتأخر',older:473,younger:442},
 {id:'darriwilian',label:'الداريويلي',older:471,younger:457},
 {id:'callovian',label:'الكالوفي',older:167,younger:160},
 {id:'kimmeridgian-tithonian',label:'الكيميريدجي والتيثوني',older:156,younger:142},
] as const;
type Bounds={from:string;to:string};
export function geologicalWindowBounds(id:string):Bounds|null{
 const w=geologicalWindows.find(x=>x.id===id);
 return w?{from:String(-w.older*1000000),to:String(-w.younger*1000000)}:null;
}
function label(w:typeof geologicalWindows[number]){
 return w.label+' · '+w.older+'–'+w.younger+' مليون سنة تقريبًا';
}
export function geologicalWindowLabel(from:string,to:string):string|null{
 const w=geologicalWindows.find(x=>{const b=geologicalWindowBounds(x.id)!;return b.from===from&&b.to===to;});
 return w?label(w):null;
}
export function GeologicalWindowSelect({value,onChange,name='النافذة الجيولوجية'}:{value:string;onChange:(id:string)=>void;name?:string}){
 return <label>{name}<select aria-label={name} value={value} onChange={e=>onChange(e.target.value)}>
 <option value="">اختر نافذة</option>{geologicalWindows.map(w=><option key={w.id} value={w.id}>{label(w)}</option>)}
 </select></label>;
}
export default function GeologicalTimePicker({onApply,disabled=false}:{onApply:(bounds:Bounds)=>void;disabled?:boolean}){
 const [value,setValue]=useState('');
 const bounds=geologicalWindowBounds(value);
 return <div className="geological-time-picker">
 <GeologicalWindowSelect value={value} onChange={setValue}/>
 <p className="muted">نوافذ بحث تقريبية من التأريخ المسجل وفق معايرة ICS 2026/06، وليست حدودًا طبقية دقيقة أو مدة وجود مستمر. لا تُستنتج هندسة أو خريطة قديمة من مطابقة العمر.</p>
 <button type="button" disabled={disabled||!bounds} onClick={()=>{if(bounds)onApply(bounds);}}>تطبيق النافذة الجيولوجية</button>
 </div>;
}
