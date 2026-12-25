import {useEffect,useRef,useState} from 'react';
import * as maplibregl from 'maplibre-gl';
import type {GeoJSONSource} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type {Features,ArticleSummary,EditorialNetwork,DirectoryEntry,RouteNetwork,RoutePath,Snapshot,GeologyRecord,CellData,ExtendedTopic} from './api';
import type {FeatureCollection,LineString} from 'geojson';
import {snapshotId,yearText} from './Territories';
import {geoId,geoKinds} from './Geology';
import {atCell,ring,center,cellBin,colors,lensNames,type Lens,type CellStats} from './Cells';
import {topicKey,topicTitle} from './ExtendedTopics';
import {symbols} from './Encyclopedia';
import {categoryIcon,gazetteerIcon} from './legacyVisuals';
import type {ReferenceSettings} from './LayerPanel';
import MiniMap,{type Extent} from './MiniMap';
import {loadH3Viewport,locateH3Point,normalizeDisplayBounds,type H3Display} from './H3Display';
import {captureViewport,type MapCamera,type MapViewport} from './discoveryContext';
import {CORRIDOR_ECHOES,STRATIGRAPHY_STATIONS,buildStratigraphyGeoJSON,type EraTone} from './stratigraphyModel';
type GeoLabel=[string,number,number,'water'|'land'|'city',number];
export interface StratigraphyMapOverlay{phase:'prologue'|'station'|'epilogue';activeStationId:string|null;activeEchoId:string|null;tone:EraTone;cameraPadding?:boolean;onSelectStation:(id:string)=>void;onSelectEcho:(id:string)=>void}
function quietCameraPadding(el:HTMLElement|null,quiet?:boolean):maplibregl.PaddingOptions{
 if(!quiet||!el)return {top:0,bottom:0,left:0,right:0};
 const w=el.clientWidth||window.innerWidth,h=el.clientHeight||window.innerHeight;
 if(window.innerWidth<=860)return {top:16,bottom:Math.min(Math.round(h*0.66)+12,Math.max(0,h-110)),left:16,right:16};
 return {top:24,bottom:24,left:24,right:Math.min(Math.min(490,Math.round(w*0.46))+24,Math.max(0,w-160))};
}
export default function AtlasMap({data,selected,onSelect,physical,geoLabels,dated,modernReference,reference,onReference,articles,selectedArticle,onArticleSelect,network,connectionPath,showLinks,journey,focus,directory,directorySelected,onDirectorySelect,routes,routePath,snapshots,comparison,territorySelected,onTerritorySelect,geology,geoLabelsEnabled,geoSelected,onGeoSelect,cells,cellLens,cellStats,cellSelected,onCellSelect,topics,topicSelected,onTopicSelect,h3Enabled,onH3Select,restoreCamera,onViewport,quietMode,stratigraphy}:{restoreCamera:MapCamera|null;onViewport:(v:MapViewport)=>void;data:Features;selected:string|null;onSelect:(id:string)=>void;physical:'relief'|'etopo'|'flat'|'hex';geoLabels:boolean;dated:boolean;modernReference:boolean;reference:ReferenceSettings;onReference:(v:ReferenceSettings|((r:ReferenceSettings)=>ReferenceSettings))=>void;articles:ArticleSummary[];selectedArticle:string|null;onArticleSelect:(id:string)=>void;network:EditorialNetwork|null;connectionPath:string[];showLinks:boolean;journey:number|null;focus:[number,number]|undefined;directory:DirectoryEntry[];directorySelected:string|null;onDirectorySelect:(id:string)=>void;routes:RouteNetwork|null;routePath:RoutePath|null;snapshots:Snapshot[];comparison:Snapshot[];territorySelected:string|null;onTerritorySelect:(id:string)=>void;geology:GeologyRecord[];geoLabelsEnabled:boolean;geoSelected:string|null;onGeoSelect:(id:string)=>void;cells:CellData|null;cellLens:Lens;cellStats:CellStats;cellSelected:string|null;onCellSelect:(id:string)=>void;topics:ExtendedTopic[];topicSelected:string|null;onTopicSelect:(id:string)=>void;h3Enabled:boolean;onH3Select:(id:string)=>void;quietMode?:boolean;stratigraphy?:StratigraphyMapOverlay|null}){
 const node=useRef<HTMLDivElement>(null),map=useRef<maplibregl.Map|null>(null),select=useRef(onSelect);
 select.current=onSelect;
 const cameraTarget=useRef(restoreCamera),appliedCamera=useRef<MapCamera|null>(null),report=useRef(onViewport);
 cameraTarget.current=restoreCamera;report.current=onViewport;
 function reportViewport(m:maplibregl.Map){
  if(cameraTarget.current&&appliedCamera.current!==cameraTarget.current)return;
  const c=m.getCenter(),b=m.getBounds();
  const normalize=(x:number)=>((x+180)%360+360)%360-180;
  const v=captureViewport([normalize(c.lng),c.lat,m.getZoom(),normalize(m.getBearing()),m.getPitch()],normalizeDisplayBounds([b.getWest(),b.getSouth(),b.getEast(),b.getNorth()]));
  if(v)report.current(v);
 }
 const topicSelect=useRef(onTopicSelect);topicSelect.current=onTopicSelect;
 const cellSelect=useRef(onCellSelect);cellSelect.current=onCellSelect;
 const [cellMessage,setCellMessage]=useState('');
 useEffect(()=>{setCellMessage('');},[cells,cellSelected]);
 const geoSelect=useRef(onGeoSelect);geoSelect.current=onGeoSelect;
 const territorySelect=useRef(onTerritorySelect);territorySelect.current=onTerritorySelect;
 const directorySelect=useRef(onDirectorySelect);directorySelect.current=onDirectorySelect;
 const articleSelect=useRef(onArticleSelect);articleSelect.current=onArticleSelect;
 const {borders,grid,texture,rivers,mini}=reference;
 const [glyphsReady,setGlyphsReady]=useState(false),[referenceError,setReferenceError]=useState('');
 const [extent,setExtent]=useState<Extent>({west:30,east:55,south:10,north:40});
 const [h3Result,setH3Result]=useState<H3Display|null>(null),[h3Error,setH3Error]=useState('');
 const [h3Choice,setH3Choice]=useState(''),[h3PointError,setH3PointError]=useState('');
 const h3PointRequest=useRef<AbortController|null>(null);
 const h3Select=useRef(onH3Select);h3Select.current=onH3Select;
 const h3Allowed=physical!=='hex'&&!cells;
 const h3Active=h3Enabled&&h3Allowed;
 useEffect(()=>{setH3Choice('');setH3PointError('');h3PointRequest.current?.abort();return ()=>h3PointRequest.current?.abort();},[h3Active,h3Result]);
 const [toolsOpen,setToolsOpen]=useState(()=>!window.matchMedia('(max-width:760px)').matches);
 const [ready,setReady]=useState(false),[failed,setFailed]=useState(false),[noticeDismissed,setNoticeDismissed]=useState(false),[labels,setLabels]=useState<GeoLabel[]>([]);
 useEffect(()=>{const c=new AbortController();fetch('/physical/labels.json',{signal:c.signal}).then(r=>{if(!r.ok)throw Error('labels');return r.json();}).then(setLabels).catch(()=>{if(!c.signal.aborted)setFailed(true);});return ()=>c.abort();},[]);
 useEffect(()=>{
 if(!node.current)return;
 let m:maplibregl.Map;
 try{m=new maplibregl.Map({container:node.current,center:[42,24],zoom:4,minZoom:1,maxZoom:14,renderWorldCopies:false,attributionControl:false,
 style:{version:8,sources:{land:{type:'geojson',data:'/land.geojson'},relief:{type:'raster',tiles:[location.origin+'/physical/relief/{z}/{x}/{y}.webp'],tileSize:512,maxzoom:2},etopo:{type:'raster',tiles:[location.origin+'/physical/etopo/{z}/{x}/{y}.webp'],tileSize:512,maxzoom:2},hex:{type:'geojson',data:{type:'FeatureCollection',features:[]}},hexTexture:{type:'image',url:'/physical/hex-texture.webp',coordinates:[[3.6,55.8],[95.4,55.8],[95.4,-14.4],[3.6,-14.4]]},worldBorders:{type:'geojson',data:{type:'FeatureCollection',features:[]}},regionalBorders:{type:'geojson',data:{type:'FeatureCollection',features:[]}},outsideBorders:{type:'geojson',data:{type:'FeatureCollection',features:[]}},graticule:{type:'geojson',data:{type:'FeatureCollection',features:[]}},worldRivers:{type:'geojson',data:{type:'FeatureCollection',features:[]}},regionalRivers:{type:'geojson',data:{type:'FeatureCollection',features:[]}},outsideRivers:{type:'geojson',data:{type:'FeatureCollection',features:[]}},editorial:{type:'geojson',data:{type:'FeatureCollection',features:[]}},directory:{type:'geojson',data:{type:'FeatureCollection',features:[]}},routes:{type:'geojson',data:{type:'FeatureCollection',features:[]}},territories:{type:'geojson',data:{type:'FeatureCollection',features:[]}},geology:{type:'geojson',data:{type:'FeatureCollection',features:[]}},cells:{type:'geojson',data:{type:'FeatureCollection',features:[]}},h3Reference:{type:'geojson',data:{type:'FeatureCollection',features:[]}},places:{type:'geojson',data:{type:'FeatureCollection',features:[]}},stratigraphy:{type:'geojson',data:{type:'FeatureCollection',features:[]}}},
 layers:[
 {id:'water',type:'background',paint:{'background-color':'#193d50'}},
 {id:'land',type:'fill',source:'land',paint:{'fill-color':'#b9a77c','fill-outline-color':'#8b9d85'}},
 {id:'relief',type:'raster',source:'relief',layout:{visibility:'visible'},paint:{'raster-opacity':1,'raster-fade-duration':0}},
 {id:'etopo',type:'raster',source:'etopo',layout:{visibility:'none'},paint:{'raster-opacity':1,'raster-fade-duration':0}},
 {id:'hex',type:'fill',source:'hex',minzoom:3,layout:{visibility:'none'},paint:{'fill-color':['get','color'],'fill-outline-color':'#394e4655'}},
 {id:'hex-texture',type:'raster',source:'hexTexture',minzoom:3,layout:{visibility:'none'},paint:{'raster-opacity':0.9,'raster-fade-duration':0}},
 {id:'graticule',type:'line',source:'graticule',layout:{visibility:'none'},paint:{'line-color':'#e8dfbf','line-opacity':0.25,'line-width':0.7}},
 {id:'world-borders',type:'line',source:'worldBorders',maxzoom:5,layout:{visibility:'none'},paint:{'line-color':'#eee0b9','line-opacity':0.8,'line-width':1,'line-dasharray':[4,3]}},
 {id:'outside-borders',type:'line',source:'outsideBorders',minzoom:5,layout:{visibility:'none'},paint:{'line-color':'#eee0b9','line-opacity':0.8,'line-width':1,'line-dasharray':[4,3]}},
 {id:'regional-borders',type:'line',source:'regionalBorders',minzoom:5,layout:{visibility:'none'},paint:{'line-color':'#eee0b9','line-opacity':0.8,'line-width':1.2,'line-dasharray':[4,3]}},
 {id:'world-rivers',type:'line',source:'worldRivers',maxzoom:5,layout:{visibility:'none'},paint:{'line-color':'#76bbcf','line-width':0.8}},
 {id:'outside-rivers',type:'line',source:'outsideRivers',minzoom:5,layout:{visibility:'none'},paint:{'line-color':'#76bbcf','line-width':0.8}},
 {id:'regional-rivers',type:'line',source:'regionalRivers',minzoom:5,layout:{visibility:'none'},paint:{'line-color':'#76bbcf','line-width':1.2}},
 {id:'h3-reference-lines',type:'line',source:'h3Reference',paint:{'line-color':'#e2cc94','line-opacity':0.72,'line-width':1}},
 {id:'cell-fill',type:'fill',source:'cells',paint:{'fill-color':['get','color'],'fill-opacity':['get','opacity']}},
 {id:'cell-border',type:'line',source:'cells',paint:{'line-color':'#a6b7a0','line-opacity':0.32,'line-width':0.6}},
 {id:'cell-selected',type:'line',source:'cells',filter:['==',['get','selected'],true],paint:{'line-color':'#fff4b8','line-width':3}},
 {id:'geology-fill',type:'fill',source:'geology',paint:{'fill-color':['get','color'],'fill-opacity':['case',['==',['get','selected'],true],0.84,0.55]}},
 {id:'geology-outline',type:'line',source:'geology',paint:{'line-color':['case',['==',['get','selected'],true],'#fff0ba',['get','color']],'line-width':['case',['==',['get','selected'],true],3,1]}},
 {id:'territory-fill',type:'fill',source:'territories',filter:['==',['get','mode'],'primary'],paint:{'fill-color':['match',['get','kind'],'polity','#a68c50','region','#598f85','dependency','#a36f9b','#a68c50'],'fill-opacity':0.36}},
 {id:'territory-border',type:'line',source:'territories',filter:['==',['get','mode'],'primary'],paint:{'line-color':'#e3c98c','line-width':2,'line-dasharray':[2,2]}},
 {id:'territory-comparison',type:'line',source:'territories',filter:['==',['get','mode'],'comparison'],paint:{'line-color':'#a7e3ef','line-width':2.5,'line-dasharray':[4,3]}},
 {id:'editorial-links',type:'line',source:'editorial',filter:['==',['get','kind'],'link'],paint:{'line-color':'#efd394','line-width':2,'line-opacity':0.85,'line-dasharray':[2,3]}},
 {id:'editorial-path',type:'line',source:'editorial',filter:['==',['get','kind'],'path'],paint:{'line-color':'#5bd6dd','line-width':4,'line-dasharray':[2,2]}},
 {id:'editorial-journey',type:'line',source:'editorial',filter:['==',['get','kind'],'journey'],paint:{'line-color':'#ff9b58','line-width':4,'line-dasharray':[2,2]}},
 {id:'editorial-stops',type:'circle',source:'editorial',filter:['==',['geometry-type'],'Point'],paint:{'circle-radius':6,'circle-color':'#ff9b58','circle-stroke-color':'#fff1d0','circle-stroke-width':2}},
 {id:'route-lines',type:'line',source:'routes',paint:{'line-color':'#bb9460','line-width':2}},
 {id:'route-selected',type:'line',source:'routes',filter:['==',['get','selected'],true],paint:{'line-color':'#ffdb75','line-width':5}},
 {id:'directory-points',type:'circle',source:'directory',paint:{'circle-radius':['interpolate',['linear'],['zoom'],2,3,7,7],'circle-color':['match',['get','collection'],'historical','#e2b77c','#83cadd'],'circle-stroke-color':'#173d50','circle-stroke-width':1.2}},
 {id:'directory-glyphs',type:'symbol',source:'directory',layout:{visibility:'none','icon-image':['get','glyph'],'icon-size':['interpolate',['linear'],['zoom'],2,0.45,5,0.85,8,1.15],'icon-allow-overlap':false,'icon-ignore-placement':false,'symbol-sort-key':['get','priority']},filter:['==',['get','collection'],'historical']},
 {id:'areas',type:'fill',source:'places',filter:['==',['geometry-type'],'Polygon'],paint:{'fill-color':'#b17a3a','fill-opacity':0.35}},
 {id:'lines',type:'line',source:'places',filter:['==',['geometry-type'],'LineString'],paint:{'line-color':'#936629','line-width':3}},
 {id:'points',type:'circle',source:'places',filter:['==',['geometry-type'],'Point'],paint:{'circle-radius':7,'circle-color':'#346b61','circle-stroke-color':'#f0d4a1','circle-stroke-width':2}},
 {id:'selected',type:'circle',source:'places',filter:['all',['==',['geometry-type'],'Point'],['==',['get','subject_id'],'']],paint:{'circle-radius':12,'circle-color':'#e8a547','circle-stroke-color':'#fff','circle-stroke-width':3}},
 {id:'stratigraphy-corridors',type:'line',source:'stratigraphy',filter:['==',['get','kind'],'corridor'],paint:{'line-color':['case',['==',['get','active'],true],'#f3c979',['==',['get','adjacent'],true],'#d9b16c','#b9a276'],'line-width':['case',['==',['get','active'],true],3.5,['==',['get','adjacent'],true],2.4,1.6],'line-opacity':['case',['==',['get','active'],true],0.95,0.68],'line-dasharray':[4,4]}},
 {id:'stratigraphy-stations',type:'circle',source:'stratigraphy',filter:['==',['get','kind'],'station'],paint:{'circle-radius':['case',['==',['get','active'],true],9,6],'circle-color':['case',['==',['get','active'],true],'#e8a547','#1d3a40'],'circle-stroke-color':'#f6e5be','circle-stroke-width':2}}
 ]}});}catch(e){console.error('Map initialization:',e);setFailed(true);return;}
 map.current=m;
 const observer=new ResizeObserver(()=>m.resize());observer.observe(node.current);
 m.addControl(new maplibregl.NavigationControl({showCompass:false}),'top-left');
 m.addControl(new maplibregl.ScaleControl({unit:'metric'}),'bottom-left');
 const updateExtent=()=>{const b=m.getBounds();setExtent({west:b.getWest(),east:b.getEast(),south:b.getSouth(),north:b.getNorth()});reportViewport(m);};
 m.on('moveend',updateExtent);m.on('resize',updateExtent);
 m.on('load',()=>{setReady(true);updateExtent();});m.on('error',e=>{console.error('Map error:',e.error);setFailed(true);});
 for(const layer of ['points','selected','areas','lines']){
 m.on('click',layer,e=>{const id=e.features?.[0]?.properties?.subject_id;if(typeof id==='string')select.current(id);});
 m.on('mouseenter',layer,()=>{m.getCanvas().style.cursor='pointer';});m.on('mouseleave',layer,()=>{m.getCanvas().style.cursor='';});
 }
 m.on('click','directory-points',e=>{const id=e.features?.[0]?.properties?.entity_id;if(typeof id==='string')directorySelect.current(id);});
 m.on('click','directory-glyphs',e=>{const id=e.features?.[0]?.properties?.entity_id;if(typeof id==='string')directorySelect.current(id);});
 m.on('mouseenter','directory-glyphs',()=>{m.getCanvas().style.cursor='pointer';});m.on('mouseleave','directory-glyphs',()=>{m.getCanvas().style.cursor='';});
 m.on('mouseenter','directory-points',()=>{m.getCanvas().style.cursor='pointer';});m.on('mouseleave','directory-points',()=>{m.getCanvas().style.cursor='';});
 m.on('click','territory-fill',e=>{const id=e.features?.[0]?.properties?.id;if(typeof id==='string')territorySelect.current(id);});
 m.on('click','geology-fill',e=>{const id=e.features?.[0]?.properties?.id;if(typeof id==='string')geoSelect.current(id);});
 m.on('click','h3-reference-lines',e=>{const id=e.features?.[0]?.properties?.id;if(typeof id==='string')h3Select.current(id);});
 m.on('click','cell-fill',e=>{const id=e.features?.[0]?.properties?.id;if(typeof id==='string')cellSelect.current(id);});
 return ()=>{observer.disconnect();m.remove();map.current=null;};
 },[]);
 const useQuietPadding=!!(quietMode&&(stratigraphy?.cameraPadding??true));
 useEffect(()=>{
  const m=map.current;
  if(!ready||!m)return;
  const syncPadding=()=>{m.setPadding(quietCameraPadding(node.current,useQuietPadding));};
  syncPadding();
  window.addEventListener('resize',syncPadding);
  return ()=>window.removeEventListener('resize',syncPadding);
 },[ready,useQuietPadding]);
 useEffect(()=>{
  const m=map.current;
  if(!ready||!m||!restoreCamera||appliedCamera.current===restoreCamera)return;
  appliedCamera.current=restoreCamera;
  const [lon,lat,zoom,bearing,pitch]=restoreCamera;
  m.jumpTo({center:[lon,lat],zoom,bearing,pitch,padding:quietCameraPadding(node.current,useQuietPadding)});
  reportViewport(m);
 },[ready,restoreCamera,useQuietPadding]);
 useEffect(()=>{
 if(!ready||!map.current)return;
 const m=map.current;
 for(const id of ['relief','etopo','hex'])m.setLayoutProperty(id,'visibility',id===physical||(id==='relief'&&physical==='hex')?'visible':'none');
 m.setLayoutProperty('hex-texture','visibility',physical==='hex'&&texture?'visible':'none');
 },[ready,physical,texture]);
 useEffect(()=>{
 if(!ready||!map.current)return;
 const m=map.current;let cancelled=false;
 const kinds=['metropoles','capitals','towns','waystations','villages','regions','sites','waters'];
 Promise.all(kinds.map(async kind=>{
 const img=new Image();img.src=gazetteerIcon(kind)!;await img.decode();
 const canvas=document.createElement('canvas');canvas.width=56;canvas.height=56;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('canvas');ctx.drawImage(img,0,0,56,56);
 return [kind,ctx.getImageData(0,0,56,56)] as const;
 })).then(images=>{if(cancelled)return;for(const [kind,image] of images)if(!m.hasImage('gaz-'+kind))m.addImage('gaz-'+kind,image,{pixelRatio:2});m.setFilter('directory-points',['!=',['get','collection'],'historical']);m.setLayoutProperty('directory-glyphs','visibility','visible');setGlyphsReady(true);}).catch(()=>{if(!cancelled)setReferenceError('تعذر تحميل الرموز التاريخية؛ تُعرض العلامات الدائرية البديلة.');});
 return ()=>{cancelled=true;};
 },[ready]);
 const loaded=useRef(new Set<string>());
 useEffect(()=>{
 if(!ready||!map.current)return;
 const m=map.current;
 const load=(id:string,path:string)=>{if(!loaded.current.has(id)){(m.getSource(id) as GeoJSONSource).setData(path);loaded.current.add(id);}};
 if(physical==='hex')load('hex','/physical/hex.geojson');
 if(rivers){load('worldRivers','/physical/worldRivers.geojson');load('regionalRivers','/physical/regionalRivers.geojson');load('outsideRivers','/physical/outsideRivers.geojson');}
 for(const id of ['world-rivers','regional-rivers','outside-rivers'])m.setLayoutProperty(id,'visibility',rivers?'visible':'none');
 if(borders&&modernReference){for(const id of ['worldBorders','regionalBorders','outsideBorders'])load(id,'/physical/'+id+'.geojson');}
 for(const id of ['world-borders','regional-borders','outside-borders'])m.setLayoutProperty(id,'visibility',borders&&modernReference?'visible':'none');
 if(grid)load('graticule','/physical/graticule.geojson');
 m.setLayoutProperty('graticule','visibility',grid?'visible':'none');
 },[ready,physical,rivers,borders,modernReference,grid]);
 useEffect(()=>{
 if(!ready||!map.current||!geoLabels)return;
 const m=map.current;
 let markers:maplibregl.Marker[]=[];
 const draw=()=>{
 markers.forEach(x=>x.remove());markers=[];
 const zoom=m.getZoom(),bounds=m.getBounds(),rects:{x:number;y:number;w:number;h:number}[]=[];
 const anchors:[number,number][]=[...articles.map(a=>a.location),...directory.map(d=>[d.record.lon,d.record.lat] as [number,number]),...topics.flatMap(t=>t.location?[t.location]:[]),...geology.map(g=>g.type==='province'?g.record.anchor:[g.record.lon,g.record.lat] as [number,number]),...snapshots.map(s=>s.type==='territory'?s.record.label:s.record.p)];
 const occupied=anchors.filter(p=>bounds.contains(p)).map(p=>m.project(p));
 for(const [name,lon,lat,kind,rank] of [...labels].sort((a,b)=>a[4]-b[4])){
 if((kind==='city'&&dated)||zoom<[1,3,5,7][rank]||!bounds.contains([lon,lat]))continue;
 const pt=m.project([lon,lat]),w=Math.max(40,name.length*8),h=18;
 if(rects.some(r=>Math.abs(r.x-pt.x)<(r.w+w)/2+4&&Math.abs(r.y-pt.y)<h))continue;
 if(occupied.some(p=>Math.abs(p.x-pt.x)<w/2+18&&Math.abs(p.y-pt.y)<18))continue;
 if(data.features.some(f=>{if(f.geometry.type!=='Point')return false;const [x,y]=f.geometry.coordinates,p=m.project([x,y]);return Math.abs(p.x-pt.x)<w/2+45&&Math.abs(p.y-pt.y)<30;}))continue;
 rects.push({x:pt.x,y:pt.y,w,h});
 const el=document.createElement('span');el.className='geo-reference-label '+kind;el.textContent=name;
 el.dataset.kind=kind;
 markers.push(new maplibregl.Marker({element:el,anchor:'center'}).setLngLat([lon,lat]).addTo(m));
 }
 };
 draw();m.on('moveend',draw);m.on('resize',draw);
 return ()=>{m.off('moveend',draw);m.off('resize',draw);markers.forEach(x=>x.remove());};
 },[ready,geoLabels,dated,labels,data,articles,directory,topics,geology,snapshots]);
 useEffect(()=>{
   if(!ready||!map.current)return;
   const m=map.current,source=m.getSource('h3Reference') as GeoJSONSource;
   source.setData({type:'FeatureCollection',features:[]});setH3Result(null);setH3Error('');
   if(!h3Active)return;
   let controller:AbortController|null=null;
   let timer:number|undefined;
   const clear=()=>{controller?.abort();if(timer!==undefined)window.clearTimeout(timer);source.setData({type:'FeatureCollection',features:[]});setH3Result(null);setH3Error('');};
   const request=()=>{clear();timer=window.setTimeout(()=>{
     const b=m.getBounds(),c=new AbortController();controller=c;
     loadH3Viewport([b.getWest(),b.getSouth(),b.getEast(),b.getNorth()],m.getZoom(),c.signal).then(r=>{
       if(c.signal.aborted)return;
       source.setData(r.data);setH3Result(r);
     }).catch(()=>{if(!c.signal.aborted)setH3Error('تعذر تحميل الشبكة متعددة المقاييس.');});
   },250);};
   m.on('movestart',clear);m.on('moveend',request);m.on('resize',request);request();
   return ()=>{controller?.abort();if(timer!==undefined)window.clearTimeout(timer);m.off('movestart',clear);m.off('moveend',request);m.off('resize',request);};
 },[ready,h3Active]);
 useEffect(()=>{if(ready&&map.current)(map.current.getSource('places') as GeoJSONSource).setData(data);},[data,ready]);
 useEffect(()=>{
 if(!ready||!map.current)return;
 map.current.setFilter('selected',['all',['==',['geometry-type'],'Point'],['==',['get','subject_id'],selected??'']]);
 const f=data.features.find(f=>f.properties.subject_id===selected&&f.geometry.type==='Point');
 if(f?.geometry.type==='Point'){const [lon,lat]=f.geometry.coordinates;map.current.easeTo({center:[lon,lat],zoom:Math.max(5,map.current.getZoom()),duration:0});}
 },[selected,ready,data]);
 useEffect(()=>{
 if(!ready||!map.current||data.features.length>100)return;
 const m=map.current;
 const labels=data.features.flatMap(f=>{
 if(f.geometry.type!=='Point'||!f.properties.name)return [];
 const el=document.createElement('button');el.type='button';el.className='map-label';el.textContent=f.properties.name;
 el.setAttribute('aria-label','موضع '+f.properties.name);
 el.addEventListener('click',e=>{e.stopPropagation();select.current(f.properties.subject_id);});
 const [lon,lat]=f.geometry.coordinates;
 return [new maplibregl.Marker({element:el,anchor:'bottom',offset:[0,-10]}).setLngLat([lon,lat]).addTo(m)];
 });
 return ()=>labels.forEach(l=>l.remove());
 },[data,ready]);
 useEffect(()=>{
 if(!ready||!map.current)return;
 const m=map.current;
 const seen=new Map<string,number>();
 const markers=articles.map(a=>{
 const el=document.createElement('button');el.type='button';el.className='article-marker';const icon=categoryIcon(a.category);if(icon){const img=document.createElement('img');img.src=icon;img.alt='';el.append(img);}else el.textContent=symbols[a.art]??'◆';el.title=a.title;el.setAttribute('aria-label','مقال '+a.title);
 el.addEventListener('click',e=>{e.stopPropagation();articleSelect.current(a.id);});
 const key=a.location.join(',');const i=seen.get(key)??0;seen.set(key,i+1);return new maplibregl.Marker({element:el,anchor:'center',offset:[i*12,i*10]}).setLngLat(a.location).addTo(m);
 });
 return ()=>markers.forEach(x=>x.remove());
 },[ready,articles]);
 useEffect(()=>{
 if(!ready||!map.current)return;const a=articles.find(x=>x.id===selectedArticle);
 if(a)map.current.easeTo({center:a.location,zoom:Math.max(5,map.current.getZoom()),duration:0});
 },[ready,selectedArticle,articles]);
 useEffect(()=>{
 if(!ready||!map.current)return;
 const nodes=new Map(network?.articles.map(a=>[a.id,a.location]));
 const features:FeatureCollection={type:'FeatureCollection',features:[]};
 function line(a:string,b:string,kind:string){const x=nodes.get(a),y=nodes.get(b);if(!x||!y)return;
 const geometry:LineString={type:'LineString',coordinates:[x,y]};
 features.features.push({type:'Feature',geometry,properties:{kind}});}
 if(network&&showLinks)network.links.forEach(l=>line(l.record[0],l.record[1],'link'));
 if(network&&connectionPath.every(id=>nodes.has(id)))connectionPath.slice(1).forEach((id,i)=>line(connectionPath[i],id,'path'));
 const j=network?.journeys.find(j=>j.ordinal===journey);
 if(j){j.record.ids.slice(1).forEach((id,i)=>line(j.record.ids[i],id,'journey'));j.record.ids.forEach(id=>{const p=nodes.get(id);if(p)features.features.push({type:'Feature',geometry:{type:'Point',coordinates:p},properties:{kind:'stop'}});});}
 (map.current.getSource('editorial') as GeoJSONSource).setData(features);
 },[ready,network,showLinks,journey,connectionPath]);
 useEffect(()=>{if(ready&&map.current&&network&&focus)map.current.easeTo({center:focus,zoom:Math.max(5,map.current.getZoom()),duration:0});},[ready,network,focus]);
 useEffect(()=>{
 if(!ready||!map.current)return;
 const features:FeatureCollection={type:'FeatureCollection',features:directory.map(x=>({type:'Feature',geometry:{type:'Point',coordinates:[x.record.lon,x.record.lat]},properties:{entity_id:x.entity_id,collection:x.collection,glyph:'gaz-'+(x.record.kind??'towns'),priority:({metropoles:0,capitals:1,towns:2,waystations:3,villages:4,sites:4,waters:5,regions:5} as Record<string,number>)[x.record.kind??'towns']??6}}))};
 (map.current.getSource('directory') as GeoJSONSource).setData(features);
 },[ready,directory]);
 useEffect(()=>{if(!ready||!map.current)return;const x=directory.find(r=>r.entity_id===directorySelected);if(x)map.current.easeTo({center:[x.record.lon,x.record.lat],zoom:Math.max(5,map.current.getZoom()),duration:0});},[ready,directory,directorySelected]);
 useEffect(()=>{
 if(!ready||!map.current)return;
 const chosen=new Set(routePath?.steps.map(s=>s.id));
 const features:FeatureCollection={type:'FeatureCollection',features:(routes?.segments??[]).map(e=>({type:'Feature',geometry:{type:'LineString',coordinates:e.coordinates},properties:{selected:chosen.has(e.id)}}))};
 (map.current.getSource('routes') as GeoJSONSource).setData(features);
 },[ready,routes,routePath]);
 useEffect(()=>{if(!ready||!map.current||!routes||!routePath?.steps.length)return;const ids=new Set(routePath.steps.map(s=>s.id));const points=routes.segments.filter(s=>ids.has(s.id)).flatMap(s=>s.coordinates);if(points.length){const bounds=new maplibregl.LngLatBounds();points.forEach(p=>bounds.extend(p));map.current.fitBounds(bounds,{padding:70,maxZoom:8,duration:0});}},[ready,routes,routePath]);
 useEffect(()=>{
 if(!ready||!map.current)return;const m=map.current;
 const features:FeatureCollection={type:'FeatureCollection',features:[]};
 for(const [rows,mode] of [[snapshots,'primary'],[comparison,'comparison']] as const){for(const s of rows)if(s.type==='territory')features.features.push({type:'Feature',geometry:s.record.geometry,properties:{id:s.record.id,kind:s.record.kind,mode}});}
 (m.getSource('territories') as GeoJSONSource).setData(features);
 const markers=snapshots.map(s=>{const el=document.createElement('button');el.type='button';el.className='territory-label';el.textContent=s.type==='territory'?s.record.name:s.record.place+' · '+yearText(s.year);el.setAttribute('aria-label','لقطة '+(s.type==='territory'?s.record.name:s.record.title));el.addEventListener('click',e=>{e.stopPropagation();territorySelect.current(snapshotId(s));});return new maplibregl.Marker({element:el,anchor:'center'}).setLngLat(s.type==='territory'?s.record.label:s.record.p).addTo(m);});
 return ()=>markers.forEach(x=>x.remove());
 },[ready,snapshots,comparison]);
 useEffect(()=>{if(!ready||!map.current)return;const s=snapshots.find(x=>snapshotId(x)===territorySelected);if(!s)return;
 if(s.type==='milestone'){map.current.easeTo({center:s.record.p,zoom:6,duration:0});return;}
 const g=s.record.geometry,polys=g.type==='Polygon'?[g.coordinates]:g.coordinates;const bounds=new maplibregl.LngLatBounds();for(const poly of polys)for(const ring of poly)for(const p of ring)bounds.extend([p[0],p[1]]);if(!bounds.isEmpty())map.current.fitBounds(bounds,{padding:65,maxZoom:7,duration:0});
 },[ready,territorySelected,snapshots]);
 useEffect(()=>{
 if(!ready||!map.current)return;const m=map.current;
 const features:FeatureCollection={type:'FeatureCollection',features:[]};
 for(const s of geology)if(s.type==='province')features.features.push({type:'Feature',geometry:{type:'Polygon',coordinates:[s.record.ring]},properties:{id:geoId(s),color:geoKinds[s.record.kind][1],selected:geoId(s)===geoSelected}});
 (m.getSource('geology') as GeoJSONSource).setData(features);
 let markers:maplibregl.Marker[]=[];
 const draw=()=>{markers.forEach(x=>x.remove());markers=[];
 const occupied:{x:number;y:number;w:number}[]=[];
 for(const s of geology){
 if(s.type==='province'&&(!geoLabelsEnabled||m.getZoom()<3))continue;
 const p:[number,number]=s.type==='province'?s.record.anchor:[s.record.lon,s.record.lat];
 if(!m.getBounds().contains(p))continue;
 const pt=m.project(p),w=Math.max(40,s.record.name.length*7);
 if(s.type==='province'&&occupied.some(x=>Math.abs(x.x-pt.x)<(x.w+w)/2&&Math.abs(x.y-pt.y)<20))continue;
 occupied.push({x:pt.x,y:pt.y,w});
 const el=document.createElement('button');el.type='button';el.className=s.type==='province'?'geology-label':'volcano-marker '+s.record.period;
 el.textContent=s.type==='province'?s.record.name:'▲ '+s.record.name;el.setAttribute('aria-label','جيولوجيا '+s.record.name);
 el.addEventListener('click',e=>{e.stopPropagation();geoSelect.current(geoId(s));});
 markers.push(new maplibregl.Marker({element:el,anchor:'center'}).setLngLat(p).addTo(m));
 }};
 draw();m.on('moveend',draw);m.on('resize',draw);
 return ()=>{m.off('moveend',draw);m.off('resize',draw);markers.forEach(x=>x.remove());};
 },[ready,geology,geoLabelsEnabled,geoSelected]);
 useEffect(()=>{if(!ready||!map.current)return;const s=geology.find(x=>geoId(x)===geoSelected);if(!s)return;if(s.type==='volcano'){map.current.easeTo({center:[s.record.lon,s.record.lat],zoom:6,duration:0});return;}const bounds=new maplibregl.LngLatBounds();s.record.ring.forEach(p=>bounds.extend(p));if(!bounds.isEmpty())map.current.fitBounds(bounds,{padding:65,maxZoom:7,duration:0});},[ready,geology,geoSelected]);
 useEffect(()=>{
 if(!ready||!map.current)return;
 const features:FeatureCollection={type:'FeatureCollection',features:(cells?.cells??[]).map(c=>{const b=cellBin(c,cellLens,cellStats);return {type:'Feature',geometry:{type:'Polygon',coordinates:[ring(c)]},properties:{id:c.id,color:colors(cellLens)[b],opacity:b===0?.23:.75,selected:c.id===cellSelected}};})};
 (map.current.getSource('cells') as GeoJSONSource).setData(features);
 },[ready,cells,cellLens,cellStats,cellSelected]);
 useEffect(()=>{if(!ready||!map.current)return;const c=cells?.cells.find(x=>x.id===cellSelected);if(c)map.current.easeTo({center:center(c),zoom:Math.max(5,map.current.getZoom()),duration:0});},[ready,cells,cellSelected]);
 useEffect(()=>{
 if(!ready||!map.current)return;const m=map.current;
 const markers=topics.flatMap(t=>{if(!t.location)return [];const el=document.createElement('button');el.type='button';el.className='extended-marker '+t.type;el.textContent=t.type==='geosite'?'▲':'✦';el.title=topicTitle(t);el.setAttribute('aria-label','موضوع '+topicTitle(t));el.addEventListener('click',e=>{e.stopPropagation();topicSelect.current(topicKey(t));});return [new maplibregl.Marker({element:el,anchor:'bottom',offset:t.type==='geosite'?[13,-10]:[-13,-10]}).setLngLat(t.location).addTo(m)];});return ()=>markers.forEach(x=>x.remove());
 },[ready,topics]);
 useEffect(()=>{if(!ready||!map.current)return;const t=topics.find(t=>topicKey(t)===topicSelected);if(t?.location)map.current.easeTo({center:t.location,zoom:Math.max(5,map.current.getZoom()),duration:0});},[ready,topics,topicSelected]);
 useEffect(()=>{
  if(!ready||!map.current)return;
  const m=map.current;
  const src=m.getSource('stratigraphy') as GeoJSONSource|undefined;
  if(!stratigraphy){
   src?.setData({type:'FeatureCollection',features:[]});
   return;
  }
  src?.setData(buildStratigraphyGeoJSON(stratigraphy.activeStationId,stratigraphy.activeEchoId));
  const markers:maplibregl.Marker[]=[];
  for(const st of STRATIGRAPHY_STATIONS){
   const btn=document.createElement('button');
   btn.type='button';
   btn.className='stratigraphy-map-pin'+(stratigraphy.activeStationId===st.id&&!stratigraphy.activeEchoId?' is-active':'');
   btn.textContent=st.name_ar;
   btn.setAttribute('aria-label','محطة '+st.name_ar);
   btn.addEventListener('click',e=>{e.stopPropagation();stratigraphy.onSelectStation(st.id);});
   markers.push(new maplibregl.Marker({element:btn,anchor:'bottom',offset:[0,-10]}).setLngLat(st.coords).addTo(m));
  }
  if(stratigraphy.phase!=='prologue'){
   for(const echo of CORRIDOR_ECHOES){
    const btn=document.createElement('button');
    btn.type='button';
    btn.className='stratigraphy-echo-pin'+(stratigraphy.activeEchoId===echo.id?' is-active':'');
    btn.textContent='صدى الممر';
    btn.title=echo.title_ar;
    btn.setAttribute('aria-label','صدى الممر: '+echo.title_ar);
    btn.addEventListener('click',e=>{e.stopPropagation();stratigraphy.onSelectEcho(echo.id);});
    markers.push(new maplibregl.Marker({element:btn,anchor:'center'}).setLngLat(echo.midpoint).addTo(m));
   }
  }
  return ()=>markers.forEach(x=>x.remove());
 },[ready,stratigraphy]);
 return <section className={'map-shell'+(quietMode?' is-quiet':'')} data-era-tone={stratigraphy?.tone} aria-label="الخريطة الجغرافية" aria-describedby="map-keyboard-help"><p id="map-keyboard-help" className="sr-only">يمكن التنقل في الخريطة بمفاتيح الأسهم عند التركيز عليها. استخدم البحث والمعجم واللوحات للوصول إلى السجلات دون الاعتماد على العلامات المرئية.</p><div ref={node} className="map" data-testid="map" data-ready={ready?'true':'false'} data-gazetteer-glyphs={glyphsReady?'ready':'fallback'} dir="ltr"/>
 {failed&&!noticeDismissed&&<div className="map-message" role="alert" data-testid="map-notice"><span>تعذر عرض جزء من الخريطة. يمكنك استخدام قائمة المواضع أو متابعة القراءة.</span><button type="button" className="map-message-close" aria-label="إغلاق تنبيه الخريطة" onClick={()=>setNoticeDismissed(true)}>×</button></div>}
 {!quietMode&&<div className="map-tools-stack"><div className="map-views"><button onClick={()=>map.current?.jumpTo({center:[42,24],zoom:4})}>الجزيرة</button><button onClick={()=>map.current?.jumpTo({center:[0,20],zoom:1})}>العالم</button></div>
 <button className="map-tools-toggle" aria-expanded={toolsOpen} onClick={()=>setToolsOpen(v=>!v)}>أدوات الخريطة</button><div className="reference-controls" hidden={!toolsOpen}><button aria-pressed={borders&&modernReference} disabled={!modernReference} onClick={()=>onReference(r=>({...r,borders:!r.borders}))}>الحدود المعاصرة</button><button aria-pressed={grid} onClick={()=>onReference(r=>({...r,grid:!r.grid}))}>شبكة الإحداثيات</button>{physical==='hex'&&<button aria-pressed={texture} onClick={()=>onReference(r=>({...r,texture:!r.texture}))}>تظليل الشبكة</button>}<button aria-pressed={rivers} onClick={()=>onReference(r=>({...r,rivers:!r.rivers}))}>المجاري المائية</button><button aria-pressed={mini} onClick={()=>onReference(r=>({...r,mini:!r.mini}))}>الخريطة المصغرة</button></div>
 {referenceError&&<p className="reference-warning" role="status">{referenceError}</p>}</div>}
 {!quietMode&&<div className="map-legend-stack" aria-label="مفاتيح الخريطة">
 {borders&&modernReference&&<div className="border-legend" data-testid="modern-border-legend">حدود دول مرجعية معاصرة · GSHHG / Basemap</div>}
 {grid&&<div className="grid-legend" data-testid="graticule-legend">شبكة إحداثيات 15°</div>}
 {h3Active&&<div className="grid-legend" data-testid="h3-legend" role="status">{h3Error||(h3Result?('H3 · المستوى '+h3Result.resolution+' · '+h3Result.drawn_count+' خلية مرجعية · تغطية تجريبية غير مكتملة'):'جارٍ تحميل الشبكة متعددة المقاييس…')}</div>}
 {h3Active&&h3Result&&<div className="grid-legend" aria-label="اختيار خلية H3">
 <label>خلية مرجعية<select aria-label="اختيار خلية H3" value={h3Choice} onChange={e=>setH3Choice(e.target.value)}><option value="">اختر خلية</option>{h3Result.data.features.map(f=><option key={f.properties.id} value={f.properties.id}>{f.properties.id}</option>)}</select></label>
 <button disabled={!h3Choice} onClick={()=>onH3Select(h3Choice)}>استكشف خلية H3</button>
 <button onClick={()=>{if(!map.current)return;const pos=map.current.getCenter();h3PointRequest.current?.abort();const c=new AbortController();h3PointRequest.current=c;setH3PointError('');locateH3Point(pos.lng,pos.lat,h3Result.resolution,c.signal).then(r=>{if(!c.signal.aborted)onH3Select(r.cell_id);}).catch(()=>{if(!c.signal.aborted)setH3PointError('تعذر تحديد الخلية.');});}}>خلية مركز الخريطة H3</button>
 {h3PointError&&<p role="alert">{h3PointError}</p>}</div>}

 {network&&(showLinks||journey!==null||connectionPath.length>1)&&<div className="editorial-legend" data-testid="editorial-legend">خطوط موضوعية · ليست مسارات تاريخية{connectionPath.length>1?' · سلسلة إحالات تحريرية':''}</div>}
 {directory.length>0&&<div className="directory-legend" data-testid="directory-map-count">{directory.length} مواضع مرجعية · {directory[0].collection==='historical'?'المعجم التاريخي':'العينة المعاصرة'}</div>}
 {routes&&<div className="route-legend" data-testid="route-map-count">{routes.segments.length} مقطع من شبكة المصدر</div>}
 {snapshots.length>0&&<div className="territory-legend" data-testid="territory-map-legend">{yearText(snapshots[0].year)} · {snapshots[0].type==='milestone'?'موضع حدث لا حدود دولة':'نطاقات تقريبية من المصدر'}{comparison.length>0&&` · الخط السماوي: ${yearText(comparison[0].year)}`}</div>}
 {geology.length>0&&<div className="geology-legend" data-testid="geology-map-legend">جيولوجيا مرجعية معاصرة · USGS / Smithsonian</div>}
 {cells&&<div className="cell-legend" data-testid="cell-map-legend">{lensNames[cellLens]} · {cells.cells.length} خلية <button onClick={()=>{const m=map.current;if(!m)return;const p=m.getCenter(),c=atCell(p.lng,p.lat,cells.cells);if(c){setCellMessage('');cellSelect.current(c.id);}else setCellMessage('مركز الخريطة خارج الخلايا المتاحة.');}}>خلية مركز الخريطة</button>{cellMessage&&<p role="status">{cellMessage}</p>}</div>}
 </div>}{!quietMode&&mini&&<MiniMap extent={extent} onNavigate={(lon,lat)=>map.current?.jumpTo({center:[lon,lat]})} onWorld={()=>map.current?.jumpTo({center:[0,20],zoom:1})}/>}
 <div className="map-caption">{quietMode?'خلفية تضاريسية معاصرة · المسار المنقّط استدلالي وتوضيحي ولا يمثل طريقًا أثريًا مثبتًا':`خلفية جغرافية معاصرة · ${physical==='relief'?'تظليل التضاريس':physical==='etopo'?'ألوان الارتفاعات والأعماق':physical==='hex'?'شبكة سداسية إقليمية غير متساوية المساحة':'يابسة ومياه'} · لا تمثل حدودًا تاريخية`}</div></section>;
}
