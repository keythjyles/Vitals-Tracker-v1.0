import {currentGrid} from './gs-current-performance.mjs';
const shortTitle=value=>Array.from(String(value||'').split(/\r?\n/).find(x=>x.trim())||'Untitled').slice(0,80).join('');
const bounded=(value,max)=>typeof value==='string'&&value.length<=max?value:undefined;
const metricNumber=value=>typeof value==='number'?Number.isFinite(value):typeof value==='string'&&value.trim()!==''&&Number.isFinite(Number(value));
const date=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))?value:null;
// Safe collection diagnostics travel with the small checkpoint. A cockpit GET
// must not read the metric store, credentials or the provider to explain failure.
function collectionStatus(state){
 const cp=state.checkpoints?.facebook_graph;if(!cp)return {};
 const r=cp.lastResult||{};
 return {facebook:{status:bounded(r.status,80)||'unknown',errorCategory:bounded(r.errorCategory,120)||null,lastAttemptAtUtc:date(cp.lastRunUtc),nextEligibleUtc:date(cp.nextEligibleUtc),observedAtUtc:date(r.observedAtUtc),inProgressUntilUtc:date(cp.collectionLease?.expiresAtUtc)}};
}
// One replaceable current checkpoint. No sequence, captions or metric history.
export function createCockpit({storage,clock=Date.now}={}){
 let current=null,flight=null,lastError=null;
 function validate(r){if(r?.schema!=='GS-Cockpit-1'||!Array.isArray(r.rows)||r.rows.length>5000||!Number.isFinite(Date.parse(r.sourceUpdatedAtUtc)))throw Error('cockpit_checkpoint_invalid');return r;}
 function install(record){validate(record);if(!current||Date.parse(record.sourceUpdatedAtUtc)>Date.parse(current.sourceUpdatedAtUtc)||Date.parse(record.sourceUpdatedAtUtc)===Date.parse(current.sourceUpdatedAtUtc)&&(record.viewVersion||1)>(current.viewVersion||1))current=record;return current;}
 async function load(){if(current)return current;if(!flight)flight=(async()=>{const {record}=await storage.read();if(!record){if(current)return current;throw Object.assign(Error('cockpit_checkpoint_starting'),{status:503});}return install(record);})();try{return await flight;}finally{flight=null;}}
 async function publish(state){
  const sourceUpdatedAtUtc=state.updatedAtUtc;if(!Number.isFinite(Date.parse(sourceUpdatedAtUtc)))return;
  if(current?.viewVersion===3&&Date.parse(current.sourceUpdatedAtUtc)>=Date.parse(sourceUpdatedAtUtc))return;
  const {record,rev}=await storage.read();if(record&&(Date.parse(validate(record).sourceUpdatedAtUtc)>Date.parse(sourceUpdatedAtUtc)||record.viewVersion===3&&Date.parse(record.sourceUpdatedAtUtc)===Date.parse(sourceUpdatedAtUtc))){install(record);lastError=null;return;}
  const grid=currentGrid(state,new Date(clock()).toISOString());
  const fields=['publicationId','platform','qty','gain','growthPercent','vpm','vpmDeltaPercent','direction','deltaLabel','observedAtUtc','baselineAtUtc','previousQty','excludedFromTotals','totalsExclusionReason','stale','source','scope','revision'];
  const publications=new Map(state.publications.map(p=>[p.publicationId,p])),metricNames=new Set(['likes','shares','comments','saves','attributed_follows','watch_time_seconds','average_watch_seconds']),metrics=new Map();
  for(const m of state.metricSnapshots||[]){if(!metricNames.has(m.metricName)||!metricNumber(m.metricValue)||!Number.isFinite(Date.parse(m.observationTimestampUtc)))continue;const k=JSON.stringify([m.publicationId,m.source,m.metricScope]),group=metrics.get(k)||[];group.push(m);metrics.set(k,group);}
  const next={schema:'GS-Cockpit-1',viewVersion:3,sourceUpdatedAtUtc,observedAtUtc:grid.observedAtUtc,collection:collectionStatus(state),detailRowsOmitted:0,rows:grid.rows.map(r=>({...Object.fromEntries(fields.map(k=>[k,r[k]])),source:bounded(r.source,160),scope:bounded(r.scope,160),title:shortTitle(r.title)}))};
  // Optional card details must never crowd base readings out of the 256KiB store.
  // Count each addition once instead of repeatedly serializing the whole checkpoint.
  let bytes=Buffer.byteLength(JSON.stringify(next));
  for(let i=0;i<grid.rows.length;i++){
   const r=grid.rows[i],pub=publications.get(r.publicationId)||{},measured={};
   for(const m of metrics.get(JSON.stringify([r.publicationId,r.source,r.scope]))||[]){if(Date.parse(m.observationTimestampUtc)===Date.parse(r.observedAtUtc))measured[m.metricName]=Number(m.metricValue);}
   const date=bounded(pub.publishedAtUtc,40),url=bounded(pub.publicationUrl,512),extra={...(date&&Number.isFinite(Date.parse(date))?{publishedAtUtc:date}:{}),...(url?{publicationUrl:url}:{}),...(Object.keys(measured).length?{metrics:measured}:{})};
   const base=next.rows[i],enriched={...base,...extra},added=Buffer.byteLength(JSON.stringify(enriched))-Buffer.byteLength(JSON.stringify(base));
   if(bytes+added<=239*1024){next.rows[i]=enriched;bytes+=added;}else if(added)next.detailRowsOmitted++;
  }
  await storage.save(next,rev);install(next);lastError=null;
 }
 async function observe(state){try{await publish(state);}catch(error){lastError={atUtc:new Date(clock()).toISOString(),code:error.status===409?'checkpoint_conflict':'checkpoint_write_unverified'};}}
 async function read({platform='',publicationId=''}={}){
  const snapshot=await load(),rows=snapshot.rows.filter(r=>publicationId?r.publicationId===publicationId:!platform||r.platform===platform).map(r=>({...r,stale:r.stale===true||!date(r.observedAtUtc)||clock()-Date.parse(r.observedAtUtc)>1800000})),counted=rows.filter(r=>!r.excludedFromTotals),known=counted.filter(r=>r.qty!==null),valid=counted.filter(r=>r.gain!==null),gain=valid.reduce((n,r)=>n+r.gain,0),baseline=valid.reduce((n,r)=>n+r.previousQty,0),aligned=new Set(valid.map(r=>r.baselineAtUtc+'|'+r.observedAtUtc));
  const totals={qty:known.length?known.reduce((n,r)=>n+r.qty,0):null,gain:valid.length?gain:null,growthPercent:baseline>0?100*gain/baseline:null,vpm:valid.length&&aligned.size===1&&valid.every(r=>r.vpm!==null)?valid.reduce((n,r)=>n+r.vpm,0):null};
  const stale=!!lastError||rows.some(r=>r.stale),hottest=rows.filter(r=>r.vpm!==null).sort((a,b)=>b.vpm-a.vpm)[0];
  return {schema:'GS-Performance-Widget-2',timezone:'America/Chicago',retrievedAtUtc:new Date(clock()).toISOString(),collection:snapshot.collection||{},totalCatalogViews:totals.qty,vpm:totals.vpm,viewsPerSecond:totals.vpm===null?null:totals.vpm/60,hourlyPace:totals.vpm===null?null:totals.vpm*60,todayViews:null,todayBaseline:'unavailable',followersToday:null,acceleration:null,hottestVideo:hottest?{title:hottest.title,publicationId:hottest.publicationId}:null,isBreakout:rows.some(r=>r.gain>=25&&r.vpm>=10&&r.direction==='up'),observedAtUtc:snapshot.observedAtUtc,stale,sourceLabel:'Current Facebook / Instagram checkpoint',providerDelayed:true,reportingNote:'Saved readings. Refresh can request a bounded Facebook API collection; Instagram readings retain their own source and observation times. Provider reporting may lag.',publications:snapshot.rows.map(r=>({publicationId:r.publicationId,publicationTitle:r.title,platform:r.platform})),platforms:[...new Set(snapshot.rows.map(r=>r.platform))],grid:{schema:'GS-Performance-Grid-3',rows,totals,observedAtUtc:snapshot.observedAtUtc,note:'One current checkpoint. Row count, ranking and watched releases are display choices; totals include all counted platform rows.'},checkpoint:{sourceUpdatedAtUtc:snapshot.sourceUpdatedAtUtc,retainedVersions:1,captionHistoryIncluded:false,lastError}};
 }
 return {read,observe,status:()=>({ready:!!current,sourceUpdatedAtUtc:current?.sourceUpdatedAtUtc||null,rows:current?.rows.length||0,lastError,retainedVersions:1})};
}
