// URL state only. Availability and rights are always decided by the public API.
export type DiscoveryContext = {view:'discovery'|'h3';scene:string;window:string;cell:string; lens:string;theme:string;as_of:string;certainty:string;article:string};
type Allowed = {scenes:readonly string[];windows:readonly string[];lenses:readonly string[]};
export function parseDiscoveryContext(p:Pick<URLSearchParams,'getAll'>,allowed:Allowed):DiscoveryContext|null {
 const get=(key:string)=>{const values=p.getAll(key);if(values.length>1)throw Error('duplicate '+key);return values[0]??'';};
 const view=get('view');
 if(view!=='discovery'&&view!=='h3')return null;
 get('release'); // ambiguous release is not allowed
 const scene=get('scene')||'all',window=get('window'),cell=get('cell'),lens=get('lens')||'all',theme=get('theme')||'all',as_of=get('as_of'),certainty=get('certainty')||'any',article=get('article');
 if(!allowed.scenes.includes(scene)||!allowed.scenes.includes(theme)||window&&!allowed.windows.includes(window)||!['all',...allowed.lenses].includes(lens))throw Error('invalid selection');
 if(view==='h3'?!/^8[0-9a-f]{14}$/.test(cell):!!cell)throw Error('invalid cell');
 if(article&&!/^[a-z0-9_]{1,80}$/.test(article))throw Error('invalid article');
 if(!['any','certain','possible'].includes(certainty))throw Error('invalid certainty');
 if(as_of&&(!/^(0|-?[1-9][0-9]{0,30})$/.test(as_of)||BigInt(as_of)>10n**30n||BigInt(as_of)<-(10n**30n)))throw Error('invalid year');
 if(as_of&&theme!=='all')throw Error('ambiguous time');
 return {view,scene,window,cell,lens,theme,as_of,certainty,article};
}
export function discoveryContextQuery(release:string,c:DiscoveryContext):string {
 const p=new URLSearchParams({release,view:c.view});
 for(const key of ['scene','window','cell','lens','theme','as_of','certainty','article'] as const){
  const value=c[key];if(value&&!(value==='all'&&['scene','lens','theme'].includes(key))&&!(key==='certainty'&&value==='any'))p.set(key,value);
 }
 return p.toString();
}
