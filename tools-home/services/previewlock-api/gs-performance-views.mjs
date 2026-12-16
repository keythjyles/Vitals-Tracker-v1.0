import {currentGrid} from './gs-current-performance.mjs';
import {widgetSummary} from './gs-performance-accounting.mjs';
// Store only serialized, bounded derived responses, never the history snapshot.
export function createPerformanceViews({store,capacity=null,clock=Date.now,ttlMs=300000,maxBytes=4*1048576,maxEntries=12}={}){
 const cache=new Map(),flights=new Map();let bytes=0;
 const generation=()=>store.generation||0;
 const title=s=>Array.from(String(s||'').split(/\r?\n/).find(s=>s.trim())||'').slice(0,180).join('');
 function build(kind,state,at,filter){
  if(kind==='health')return {service:'gs-performance-monitor',version:1,status:'ok',accountsTotal:state.accounts.length,accountsConnected:state.accounts.filter(a=>a.connectionStatus==='connected').length,publicationsCount:state.publications.length,snapshotsCount:state.metricSnapshots.length,updatedAtUtc:state.updatedAtUtc};
  const grid=currentGrid(state,at,filter.platform);
  if(kind==='grid')return grid;
  const summary=widgetSummary(state,at,filter);
  // Android needs titles, not repeated full post captions. Source text is untouched.
  return {...summary,publications:summary.publications.map(p=>({...p,publicationTitle:title(p.publicationTitle)})),items:summary.items.map(p=>({...p,title:title(p.title)})),grid:{...grid,rows:grid.rows.map(p=>({...p,title:title(p.title)}))}};
 }
 function remember(key,entry){if(cache.has(key)){bytes-=cache.get(key).bytes;cache.delete(key);}if(entry.bytes>maxBytes)return;cache.set(key,entry);bytes+=entry.bytes;while(cache.size>maxEntries||bytes>maxBytes){const k=cache.keys().next().value;bytes-=cache.get(k).bytes;cache.delete(k);}}
 function output(entry,stale=false,reason=null){
  const value=JSON.parse(entry.json),age=Math.max(0,Math.round((clock()-entry.at)/1000));
  value.readCache={generatedAtUtc:new Date(entry.at).toISOString(),ageSeconds:age,refreshAfterSeconds:Math.ceil(ttlMs/1000),stale,reason};
  if(stale){value.stale=true;if(value.grid){value.grid.note='Capacity protection: saved readings retained; automatic refresh is waiting for memory.';for(const r of value.grid.rows)r.stale=true;}if(value.rows){value.note='Capacity protection: saved readings retained; automatic refresh is waiting for memory.';for(const r of value.rows)r.stale=true;}}
  return value;
 }
 async function read(kind,filter={}){
  filter={platform:String(filter.platform||'').slice(0,80),publicationId:String(filter.publicationId||'').slice(0,160)};
  const key=JSON.stringify([kind,filter.platform,filter.publicationId]),prior=cache.get(key),epoch=generation();
  if(prior&&prior.generation===epoch&&clock()-prior.at<ttlMs){capacity?.record('cacheHits');return output(prior);}
  if(flights.has(key))return flights.get(key);
  capacity?.record('cacheMisses');
  const flight=(async()=>{
   try{
    const project=state=>JSON.stringify(build(kind,state,new Date(clock()).toISOString(),filter));
    const json=store.inspect?await store.inspect(project):project(await store.read()),at=clock();
    const entry={json,at,generation:epoch,bytes:Buffer.byteLength(json)};
    capacity?.record('largestResponseBytes',entry.bytes);
    if(generation()===epoch)remember(key,entry);
    return output(entry,generation()!==epoch,generation()!==epoch?'concurrent_write':null);
   }catch(error){
    if(prior&&error.status===503){capacity?.record('staleResponses');return output(prior,true,error.message);}
    throw error;
   }
  })();flights.set(key,flight);
  try{return await flight;}finally{if(flights.get(key)===flight)flights.delete(key);}
 }
 return {read,stats:()=>({entries:cache.size,bytes,inFlight:flights.size,maxBytes,maxEntries,ttlMs})};
}
