import type {EditorialNetwork} from './api';
export type EditorialStep={from:string;to:string;label:string;recordFrom:string;recordTo:string;kind:'link'|'reference'};

/** Navigation only; cross-references have no inferred direction, date or causality. */
export function editorialPath(data:EditorialNetwork,start:string,end:string,maxHops=3):EditorialStep[]|null{
 const ids=new Set(data.articles.map(a=>a.id));
 if(!ids.has(start)||!ids.has(end)||start===end||!Number.isInteger(maxHops)||maxHops<1||maxHops>5)return null;
 const adj=new Map<string,EditorialStep[]>();
 const add=(a:string,b:string,label:string,kind:EditorialStep['kind'])=>{
   if(a===b||!ids.has(a)||!ids.has(b))return;
   for(const [from,to] of [[a,b],[b,a]]){
     const row=adj.get(from)??[];
     if(!row.some(e=>e.to===to))row.push({from,to,label,recordFrom:a,recordTo:b,kind});
     adj.set(from,row);
   }
 };
 for(const link of data.links)add(link.record[0],link.record[1],link.record[2],'link');
 for(const article of data.articles)for(const related of article.related??[])add(article.id,related,'إحالة إلى موضوع مرتبط','reference');
 const queue:{id:string;steps:EditorialStep[]}[]=[{id:start,steps:[]}];
 const seen=new Set([start]);
 for(let i=0;i<queue.length;i++){
   const {id,steps}=queue[i];
   if(steps.length>=maxHops)continue;
   for(const edge of (adj.get(id)??[]).sort((a,b)=>a.to.localeCompare(b.to,'en'))){
     if(seen.has(edge.to))continue;
     const next=[...steps,edge];
     if(edge.to===end)return next;
     seen.add(edge.to);
     queue.push({id:edge.to,steps:next});
   }
 }
 return null;
}
