/** D22-a: diagnostics for the existing disposable reader rehearsal, not production telemetry. */
import {expect,type Page,type Request,type APIRequestContext} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {performance} from 'node:perf_hooks';

const round=(n:number)=>Math.round(n*100)/100;

export async function saveJourneyMetrics(name:string,metrics:unknown){
 const dir=new URL('../../../benchmark-results/',import.meta.url);
 await mkdir(fileURLToPath(dir),{recursive:true});
 const report={format:'satac-d22-journey-diagnostics-v1',scope:'disposable_combined_ci_clone',
  checkout_sha:process.env.GITHUB_SHA??null,ci_run_id:process.env.GITHUB_RUN_ID??null,
  production_traffic_measured:false,acceptance_decision:null,metrics};
 await writeFile(fileURLToPath(new URL('d22-'+name+'.json',dir)),JSON.stringify(report,null,2)+'\n');
 console.log('D22_JOURNEY_METRICS '+JSON.stringify({name,...report}));
}

// Fixed route families only: never record identifiers or raw query strings.
function apiFamily(u:URL):string{
 if(/^\/api\/v1\/claims\/[^/]+$/.test(u.pathname)){
  if(u.searchParams.has('point_comparison_cell'))return 'claim_comparison_targets';
  if(u.searchParams.get('include_article_contexts')==='true')return 'claim_editorial_context';
  return 'claim_detail';
 }
 if(/^\/api\/v1\/entities\/[^/]+$/.test(u.pathname))return 'entity_detail';
 if(/^\/api\/v1\/entities\/[^/]+\/dated-profile$/.test(u.pathname))return 'dated_profile';
 const h3=/^\/api\/v1\/h3\/cells\/[^/]+\/(dated-comparison|dated-points|dated-extents|neighborhood|place)$/.exec(u.pathname);
 if(h3)return 'h3_'+h3[1].replaceAll('-','_');
 if(/^\/api\/v1\/articles\/[^/]+$/.test(u.pathname))return 'article_detail';
 if(u.pathname==='/api/v1/map')return 'map';
 return 'other_api';
}

export async function measureBrowserPhase(page:Page,phase:string,match:(url:URL)=>boolean,
 action:()=>Promise<unknown>,ready:()=>Promise<unknown>){
 let all=0,target=0,failed=0;
 const families:Record<string,number>={};
 const onRequest=(r:Request)=>{
  const u=new URL(r.url());
  if(u.pathname.startsWith('/api/v1/')){
   all++;const family=apiFamily(u);families[family]=(families[family]??0)+1;
  }
  if(match(u))target++;
 };
 const onFailed=(r:Request)=>{if(match(new URL(r.url())))failed++;};
 page.on('request',onRequest);page.on('requestfailed',onFailed);
 const start=performance.now();
 try{
  const [response]=await Promise.all([page.waitForResponse(r=>match(new URL(r.url()))),action()]);
  expect(response.ok()).toBeTruthy();
  await ready();
  const clickToReady=round(performance.now()-start);
  // Snapshot at observed readiness, not after the diagnostic body retrieval.
  // Counts include coincident background API requests, not causal attribution.
  const counts={api_requests_started:all,target_requests_started:target,target_requests_failed:failed,
   api_request_families:Object.fromEntries(Object.entries(families).sort(([a],[b])=>a.localeCompare(b)))};
  expect(Object.values(counts.api_request_families).reduce((sum,n)=>sum+n,0)).toBe(counts.api_requests_started);
  // The response body is the decoded payload, not bytes transferred on the wire.
  const body=await response.body();
  const timing=response.request().timing();
  return {phase,click_to_observed_ready_ms:clickToReady,...counts,status:response.status(),
   decoded_response_bytes:body.byteLength,
   browser_resource_duration_ms:timing.responseEnd>=0?round(timing.responseEnd):null};
 }finally{page.off('request',onRequest);page.off('requestfailed',onFailed);}
}

export type APIMetric={phase:string;iteration:number;elapsed_ms:number;decoded_response_bytes:number;status:number};
export async function timedGet(request:APIRequestContext,path:string,params:Record<string,string>,
 phase:string,iteration:number,metrics:APIMetric[]){
 const start=performance.now();
 const r=await request.get(path,{params,timeout:30000});
 const body=await r.body();
 const elapsed=round(performance.now()-start);
 expect(r.ok()).toBeTruthy();
 const data=JSON.parse(body.toString('utf8'));
 metrics.push({phase,iteration,elapsed_ms:elapsed,decoded_response_bytes:body.byteLength,status:r.status()});
 return data;
}

export function summarizeMetrics(metrics:APIMetric[]){
 const phases=[...new Set(metrics.map(x=>x.phase))];
 return phases.map(phase=>{
  const rows=metrics.filter(x=>x.phase===phase),times=rows.map(x=>x.elapsed_ms).sort((a,b)=>a-b);
  const n=times.length,median=n%2?times[(n-1)/2]:(times[n/2-1]+times[n/2])/2;
  return {phase,samples:n,min_ms:times[0],median_ms:round(median),max_ms:times[n-1],
   decoded_response_bytes:rows.map(x=>x.decoded_response_bytes),statuses:rows.map(x=>x.status)};
 });
}
