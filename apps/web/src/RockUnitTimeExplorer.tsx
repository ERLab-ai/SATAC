import {useState} from 'react';
import type {TimeFilter} from './api';
import GeologicalTimePicker,{geologicalWindowLabel} from './GeologicalTime';
import DatedEntityProfile from './DatedEntityProfile';

export default function RockUnitTimeExplorer({release,entity}:{release:string;entity:string}){
 const [time,setTime]=useState<TimeFilter|null>(null);
 return <details data-testid="rock-unit-time-explorer">
 <summary>استكشف شواهد العمر الجيولوجي</summary>
 <p className="muted">هذا اختيار محلي لشواهد الوحدة الصخرية، لا يغير زمن الأطلس أو المقال. تطابق العمر لا يدل على وجود الصخر أو التضاريس الحالية في ذلك الزمن.</p>
 <GeologicalTimePicker onApply={bounds=>setTime({...bounds,certainty:'any'})}/>
 {time&&<><p role="status">نافذة البحث: {geologicalWindowLabel(time.from!,time.to!)} · المؤكد والمحتمل</p>
 <DatedEntityProfile key={JSON.stringify([release,entity,time])} release={release} entity={entity} time={time}/></>}
 </details>;
}
