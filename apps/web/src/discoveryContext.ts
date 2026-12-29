// URL state only. Availability and rights are always decided by the public API.
export type MapCamera=[number,number,number,number,number]; // lon, lat, zoom, bearing, pitch
export type MapBounds=[number,number,number,number]; // normalized west,south,east,north; east can cross 180
export type MapViewport={camera:MapCamera;bbox:MapBounds|null};
export type ComparisonTarget={compare_kind?:'extents';compare_cell?:string;compare_as_of?:string;compare_from?:string;compare_to?:string};
export type EditorialPathSelection={start:string;end:string;depth:number};
export type DiscoveryContext = {view:'discovery'|'atlas'|'h3'|'network';scene:string;window:string;cell:string; lens:string;theme:string;as_of:string;from:string;to:string;certainty:string;comparison?:ComparisonTarget;journey?:number;story_step?:number;editorialPath?:EditorialPathSelection;reader_section?:string;origin_camera?:MapCamera;network_from?:'discovery';article:string;camera:MapCamera|null;bbox:MapBounds|null};
function numbers(value:string,count:number):number[]{
 const parts=value.split(',');
 if(parts.length!==count||parts.some(s=>! /^-?(?:0|[1-9][0-9]{0,2})(?:\.[0-9]{1,6})?$/.test(s)))throw Error('invalid viewport numbers');
 return parts.map(Number);
}
export function validCamera(c:number[]):c is MapCamera {
 return c.length===5&&c.every(Number.isFinite)&&Math.abs(c[0])<=180&&Math.abs(c[1])<=90&&c[2]>=1&&c[2]<=14&&Math.abs(c[3])<=180&&c[4]>=0&&c[4]<=85;
}
export function validBounds(b:number[]):b is MapBounds {
 return b.length===4&&b.every(Number.isFinite)&&b[0]>=-180&&b[0]<=180&&b[2]>b[0]&&b[2]-b[0]<=360.000001&&b[1]>=-90&&b[3]<=90&&b[3]>b[1];
}
export function captureViewport(camera:number[],bounds:number[]):MapViewport|null {
 const round=(x:number)=>Math.round(x*1e6)/1e6;
 const c=camera.map(round),b=bounds.map(round);
 return validCamera(c)?{camera:c,bbox:validBounds(b)?b:null}:null;
}
type Allowed = {scenes:readonly string[];windows:readonly string[];lenses:readonly string[]};
export function parseDiscoveryContext(p:Pick<URLSearchParams,'getAll'>,allowed:Allowed):DiscoveryContext|null {
 const get=(key:string)=>{const values=p.getAll(key);if(values.length>1)throw Error('duplicate '+key);return values[0]??'';};
 const view=get('view');
 if(view!=='discovery'&&view!=='h3'&&view!=='atlas'&&view!=='network')return null;
 get('release'); // ambiguous release is not allowed
 const scene=get('scene')||'all',window=get('window'),cell=get('cell'),lens=get('lens')||'all',theme=get('theme')||'all',as_of=get('as_of'),from=get('from'),to=get('to'),certainty=get('certainty')||'any',article=get('article');
 if(!allowed.scenes.includes(scene)||!allowed.scenes.includes(theme)||window&&!allowed.windows.includes(window)||!['all',...allowed.lenses].includes(lens))throw Error('invalid selection');
 if(view==='h3'?!/^8[0-9a-f]{14}$/.test(cell):!!cell&&(view!=='network'||!/^8[0-9a-f]{14}$/.test(cell)))throw Error('invalid cell');
 if(article&&(view==='atlas'||! /^[a-z0-9_]{1,80}$/.test(article)))throw Error('invalid article');
 if(!['any','certain','possible'].includes(certainty))throw Error('invalid certainty');
 const validYear=(v:string)=>/^(0|-?[1-9][0-9]{0,30})$/.test(v)&&BigInt(v)<=10n**30n&&BigInt(v)>=-(10n**30n);
 if([as_of,from,to].some(v=>v&&!validYear(v)))throw Error('invalid year');
 if(!!from!==!!to||as_of&&(from||to)||from&&BigInt(from)>BigInt(to))throw Error('invalid time interval');
 if((as_of||from)&&theme!=='all'||!as_of&&!from&&certainty!=='any')throw Error('ambiguous time');
 const compare_kind=get('compare_kind'),compare_cell=get('compare_cell'),compare_as_of=get('compare_as_of'),compare_from=get('compare_from'),compare_to=get('compare_to');
 if(compare_kind&&compare_kind!=='points'&&compare_kind!=='extents')throw Error('invalid comparison kind');
 if(compare_kind&&!compare_cell&&!compare_as_of&&!compare_from&&!compare_to)throw Error('comparison target required');
 let comparison:ComparisonTarget|undefined;
 if(compare_cell||compare_as_of||compare_from||compare_to){
  if((view!=='h3'&&(view!=='network'||!cell))||!as_of&&!from)throw Error('comparison requires dated cell');
  if(compare_cell){
   if(compare_as_of||compare_from||compare_to||compare_cell===cell||!/^8[0-9a-f]{14}$/.test(compare_cell))throw Error('invalid spatial comparison');
   comparison={compare_cell};
  }else{
   if([compare_as_of,compare_from,compare_to].some(v=>v&&!validYear(v))||!!compare_from!==!!compare_to||compare_as_of&&(compare_from||compare_to)||compare_from&&BigInt(compare_from)>BigInt(compare_to))throw Error('invalid temporal comparison');
   const a=as_of||from,b=as_of||to,x=compare_as_of||compare_from,y=compare_as_of||compare_to;
   if(a===x&&b===y)throw Error('identical time');
   comparison=compare_as_of?{compare_as_of}:{compare_from,compare_to};
  }
 }
 if(comparison&&compare_kind==='extents')comparison.compare_kind='extents';
 const journeyText=get('journey'),stepText=get('story_step');
 let journey:number|undefined,story_step:number|undefined;
 if(journeyText||stepText){
  if(view!=='network'||! /^(0|[1-9][0-9]{0,8})$/.test(journeyText)||! /^(0|[1-9][0-9]{0,8})$/.test(stepText))throw Error('invalid journey selection');
  journey=Number(journeyText);story_step=Number(stepText);
 }
 const path_start=get('path_start'),path_end=get('path_end'),path_depth=get('path_depth'),reader_section=get('reader_section');
 let editorialPath:EditorialPathSelection|undefined;
 if(path_start||path_end||path_depth){
  if(view!=='network'||! /^[a-z0-9_]{1,80}$/.test(path_start)||! /^[a-z0-9_]{1,80}$/.test(path_end)||path_start===path_end||! /^[1-5]$/.test(path_depth))throw Error('invalid editorial path');
  editorialPath={start:path_start,end:path_end,depth:Number(path_depth)};
 }
 if(reader_section&&(!article||! /^(?:references|section-(?:0|[1-9][0-9]{0,3}))$/.test(reader_section)))throw Error('invalid reader section');
 const networkFrom=get('network_from');
 if(networkFrom&&(networkFrom!=='discovery'||view!=='network'||cell))throw Error('invalid network origin');
 const originText=get('origin_camera');
 const origin_camera=originText?numbers(originText,5):undefined;
 if(origin_camera&&(view!=='network'||!cell||!validCamera(origin_camera)))throw Error('invalid origin camera');
 const cameraText=get('camera'),bboxText=get('bbox');
 const camera=cameraText?numbers(cameraText,5):null,bbox=bboxText?numbers(bboxText,4):null;
 if(camera&&!validCamera(camera)||bbox&&(!camera||!validBounds(bbox)))throw Error('invalid viewport');
 return {view,scene,window,cell,lens,theme,as_of,from,to,certainty,comparison,journey,story_step,editorialPath,reader_section:reader_section||undefined,origin_camera:origin_camera as MapCamera|undefined,network_from:networkFrom==='discovery'?'discovery':undefined,article,camera:camera as MapCamera|null,bbox:bbox as MapBounds|null};
}
export function discoveryContextQuery(release:string,c:DiscoveryContext):string {
 const p=new URLSearchParams({release,view:c.view});
 for(const key of ['scene','window','cell','lens','theme','as_of','from','to','certainty','article'] as const){
  const value=c[key];if(value&&!(value==='all'&&['scene','lens','theme'].includes(key))&&!(key==='certainty'&&value==='any'))p.set(key,value);
 }
 if(c.comparison)for(const key of ['compare_cell','compare_as_of','compare_from','compare_to','compare_kind'] as const){const v=c.comparison[key];if(v)p.set(key,v);}
 if(c.view==='network'&&c.journey!==undefined&&c.story_step!==undefined){p.set('journey',String(c.journey));p.set('story_step',String(c.story_step));}
 if(c.view==='network'&&c.editorialPath){p.set('path_start',c.editorialPath.start);p.set('path_end',c.editorialPath.end);p.set('path_depth',String(c.editorialPath.depth));}
 if(c.article&&c.reader_section)p.set('reader_section',c.reader_section);
 if(c.view==='network'&&c.cell&&c.origin_camera)p.set('origin_camera',c.origin_camera.join(','));
 if(c.view==='network'&&!c.cell&&c.network_from==='discovery')p.set('network_from','discovery');
 if(c.camera)p.set('camera',c.camera.join(','));
 if(c.camera&&c.bbox)p.set('bbox',c.bbox.join(','));
 return p.toString();
}
