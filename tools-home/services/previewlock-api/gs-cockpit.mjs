import {currentGrid} from './gs-current-performance.mjs';
const shortTitle=value=>Array.from(String(value||'').split(/\r?\n/).find(x=>x.trim())||'Untitled').slice(0,80).join('');
// One replaceable current checkpoint. No sequence, captions or metric history.
export function createCockpit({storage,clock=Date.now}={}){
 let current=null,flight=null,lastError=null;
 function validate(r){if(r?.schema!=='GS-Cockpit-1'||!Array.isArray(r.rows)||r.rows.length>5000||!Number.isFinite(Date.parse(r.sourceUpdatedAtUtc)))throw Error('cockpit_checkpoint_invalid');return r;}
 async function load(){if(current)return current;if(!flight)flight=(async()=>{const {record}=await storage.read();if(!record)throw Object.assign(Error('cockpit_checkpoint_starting'),{status:503});return current=validate(record);})();try{return await flight;}finally{flight=null;}}
 async function publish(state){
  const sourceUpdatedAtUtc=state.updatedAtUtc;if(!Number.isFinite(Date.parse(sourceUpdatedAtUtc)))return;
  if(current&&Date.parse(current.sourceUpdatedAtUtc)>=Date.parse(sourceUpdatedAtUtc))return;
  const {record,rev}=await storage.read();if(record&&Date.parse(validate(record).sourceUpdatedAtUtc)>=Date.parse(sourceUpdatedAtUtc)){current=record;lastError=null;return;}
  const grid=currentGrid(state,new Date(clock()).toISOString());
  const fields=['publicationId','platform','qty','gain','growthPercent','vpm','vpmDeltaPercent','direction','deltaLabel','observedAtUtc','baselineAtUtc','previousQty','excludedFromTotals','totalsExclusionReason','stale'];
  const next={schema:'GS-Cockpit-1',sourceUpdatedAtUtc,observedAtUtc:grid.observedAtUtc,rows:grid.rows.map(r=>({...Object.fromEntries(fields.map(k=>[k,r[k]])),title:shortTitle(r.title)}))};
  await storage.save(next,rev);current=next;lastError=null;
 }
 async function observe(state){try{await publish(state);}catch(error){lastError={atUtc:new Date(clock()).toISOString(),code:error.status===409?'checkpoint_conflict':'checkpoint_write_unverified'};}}
 async function read({platform='',publicationId=''}={}){
  const snapshot=await load(),rows=snapshot.rows.filter(r=>publicationId?r.publicationId===publicationId:!platform||r.platform===platform),counted=rows.filter(r=>!r.excludedFromTotals),known=counted.filter(r=>r.qty!==null),valid=counted.filter(r=>r.gain!==null),gain=valid.reduce((n,r)=>n+r.gain,0),baseline=valid.reduce((n,r)=>n+r.previousQty,0),aligned=new Set(valid.map(r=>r.baselineAtUtc+'|'+r.observedAtUtc));
  const totals={qty:known.length?known.reduce((n,r)=>n+r.qty,0):null,gain:valid.length?gain:null,growthPercent:baseline>0?100*gain/baseline:null,vpm:valid.length&&aligned.size===1&&valid.every(r=>r.vpm!==null)?valid.reduce((n,r)=>n+r.vpm,0):null};
  const stale=!!lastError||!snapshot.observedAtUtc||clock()-Date.parse(snapshot.observedAtUtc)>1800000,hottest=rows.filter(r=>r.vpm!==null).sort((a,b)=>b.vpm-a.vpm)[0];
  return {schema:'GS-Performance-Widget-2',timezone:'America/Chicago',totalCatalogViews:totals.qty,vpm:totals.vpm,viewsPerSecond:totals.vpm===null?null:totals.vpm/60,hourlyPace:totals.vpm===null?null:totals.vpm*60,todayViews:null,todayBaseline:'unavailable',followersToday:null,acceleration:null,hottestVideo:hottest?{title:hottest.title,publicationId:hottest.publicationId}:null,isBreakout:rows.some(r=>r.gain>=25&&r.vpm>=10&&r.direction==='up'),observedAtUtc:snapshot.observedAtUtc,stale,sourceLabel:'Current Facebook / Instagram checkpoint',providerDelayed:true,reportingNote:'Manual display. Latest saved reading compared with the previous checkpoint. Provider reporting may lag.',publications:snapshot.rows.map(r=>({publicationId:r.publicationId,publicationTitle:r.title,platform:r.platform})),platforms:[...new Set(snapshot.rows.map(r=>r.platform))],grid:{schema:'GS-Performance-Grid-3',rows,totals,observedAtUtc:snapshot.observedAtUtc,note:'Latest reading and comparison only. Quiet films are hidden in the light cockpit.'},checkpoint:{sourceUpdatedAtUtc:snapshot.sourceUpdatedAtUtc,retainedVersions:1,captionHistoryIncluded:false,lastError}};
 }
 return {read,observe,status:()=>({ready:!!current,sourceUpdatedAtUtc:current?.sourceUpdatedAtUtc||null,rows:current?.rows.length||0,lastError,retainedVersions:1})};
}
