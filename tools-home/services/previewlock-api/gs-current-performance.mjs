import {performanceGrid} from './gs-performance-grid.mjs';
import {PERFORMANCE_RESERVE} from './gs-capacity.mjs';
export const CURRENT_PERFORMANCE_PATH='/Grill Sergeant/GS Performance Monitor/current-state.json';
function latestOnly(points,key){const current=new Map();for(const p of points||[]){const k=key(p),old=current.get(k);if(!old||Date.parse(p.observationTimestampUtc)>=Date.parse(old.observationTimestampUtc))current.set(k,p);}return [...current.values()];}
function finishGrid(grid,rows){const counted=rows.filter(r=>!r.excludedFromTotals),known=counted.filter(r=>r.qty!==null),valid=counted.filter(r=>r.gain!==null),gain=valid.reduce((n,r)=>n+r.gain,0),baseline=valid.reduce((n,r)=>n+r.previousQty,0),aligned=new Set(valid.map(r=>r.baselineAtUtc+'|'+r.observedAtUtc));return {...grid,rows,totals:{qty:known.length?known.reduce((n,r)=>n+r.qty,0):null,gain:valid.length?gain:null,growthPercent:baseline>0?100*gain/baseline:null,vpm:valid.length&&aligned.size===1&&valid.every(r=>r.vpm!==null)?valid.reduce((n,r)=>n+r.vpm,0):null},observedAtUtc:rows.map(r=>r.observedAtUtc).filter(Boolean).sort().at(-1)||null};}
export function currentGrid(state,nowIso=new Date().toISOString(),platform=''){
 if(!state.currentGrid)return performanceGrid(state,nowIso,platform);
 return finishGrid(state.currentGrid,state.currentGrid.rows.filter(r=>!platform||r.platform===platform).map(r=>({...r,stale:!r.observedAtUtc||Date.parse(nowIso)-Date.parse(r.observedAtUtc)>1800000})));
}
export function compactCurrentState(state,nowIso=new Date().toISOString()){
 const old=new Map((state.currentGrid?.rows||[]).map(r=>[r.publicationId,r])),grid=performanceGrid(state,nowIso);
 grid.rows=grid.rows.map(r=>{
  const before=old.get(r.publicationId);if(!before||r.source!==before.source||r.scope!==before.scope||r.qty===null||before.qty===null)return r;
  const elapsed=(Date.parse(r.observedAtUtc)-Date.parse(before.observedAtUtc))/60000;
  if(elapsed===0){const {title,stale,excludedFromTotals,totalsExclusionReason}=r;return {...before,title,stale,excludedFromTotals,totalsExclusionReason};}
  if(!(elapsed>0))return r;
  // A second process can finish the same provider cycle during a rolling
  // deployment. Fold that sub-minute observation into the existing window;
  // it is not a new five-minute baseline. Only one comparison is retained.
  const sameWindow=r.source?.startsWith('facebook_graph:')&&elapsed<1;
  const previousQty=sameWindow?before.previousQty:before.qty,baselineAtUtc=sameWindow?before.baselineAtUtc:before.observedAtUtc,minutes=(Date.parse(r.observedAtUtc)-Date.parse(baselineAtUtc))/60000;
  if(previousQty===null||!Number.isFinite(previousQty)||!(minutes>0))return {...r,gain:null,growthPercent:null,vpm:null,priorVpm:null,vpmDeltaPercent:null,direction:'neutral',deltaLabel:'—',revision:false,previousQty:null,baselineAtUtc:null};
  const gain=r.qty-previousQty,vpm=gain/minutes,priorVpm=sameWindow?before.priorVpm??null:before.vpm,revision=Boolean(sameWindow&&before.revision)||gain<0||r.qty<before.qty;let direction='neutral',delta=null,deltaLabel=revision?'REV':'—';
  if(!revision&&priorVpm!==null&&priorVpm>=0){if(priorVpm===0&&vpm>0){direction='up';deltaLabel='↑ NEW';}else if(priorVpm===0){delta=0;deltaLabel='0.0%';}else{delta=(vpm/priorVpm-1)*100;direction=delta>0?'up':delta<0?'down':'neutral';deltaLabel=(delta>0?'↑ +':delta<0?'↓ ':'')+delta.toFixed(1)+'%';}}
  return {...r,gain,growthPercent:previousQty>0?100*gain/previousQty:null,vpm,priorVpm,vpmDeltaPercent:delta,direction,deltaLabel,revision,previousQty,baselineAtUtc,previousBaselineAtUtc:undefined};
 });
 // One processed current row per publication carries its last comparison;
 // each raw metric group also retains only its latest observed counter.
 state.currentGrid=finishGrid(grid,grid.rows);
 state.metricSnapshots=latestOnly(state.metricSnapshots,x=>JSON.stringify([x.publicationId,x.source,x.metricScope,x.metricName]));
 state.accountSnapshots=latestOnly(state.accountSnapshots,x=>JSON.stringify([x.accountId,x.source,x.metricName]));
 return state;
}
export function createCurrentPerformanceAdapter({archive,active,capacity=null,clock=Date.now}){
 let migrated=false;
 return {lightweight:true,async read(){
  const value=await active.read();if(value.rev){if(value.state.currentModel?.schema!=='GS-Current-Comparison-1')throw Error('current_model_identity_unverified');migrated=true;return value;}
  await capacity?.requireHeadroom(PERFORMANCE_RESERVE);
  const baseline=await archive.read(),state=compactCurrentState(baseline.state,new Date(clock()).toISOString());
  state.currentModel={schema:'GS-Current-Comparison-1',retainedReadingsPerMetric:1,archivePath:'/Grill Sergeant/GS Performance Monitor/state.json',archiveRev:baseline.rev,migratedAtUtc:new Date(clock()).toISOString()};
  try{const receipt=await active.write(state,null),check=await active.read();if(check.rev!==receipt.rev||JSON.stringify(check.state)!==JSON.stringify(state))throw Error('current_migration_readback_unverified');migrated=true;return check;}
  catch(error){if(error.status===409){const check=await active.read();if(check.rev&&check.state.currentModel?.schema==='GS-Current-Comparison-1'){migrated=true;return check;}}throw error;}
 },async write(state,expectedRev){compactCurrentState(state,new Date(clock()).toISOString());return active.write(state,expectedRev);},status:()=>({migrated,path:CURRENT_PERFORMANCE_PATH,archivePreserved:true})};
}
