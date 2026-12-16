import {scopedViewPoints,countedPublications} from './gs-performance-accounting.mjs';

export function performanceGrid(state,nowIso=new Date().toISOString(),platform=''){
 const rows=[];let excludedHistory=0;
 const {excluded}=countedPublications(state,{platform,atIso:nowIso});
 const exclusions=new Map(excluded.map(row=>[row.publicationId,row.reason]));
 for(const pub of state.publications){
  if(!['facebook','instagram'].includes(pub.platform)||(platform&&pub.platform!==platform))continue;
  // Descriptive screenshot placeholders are history, not additional native posts.
  if(pub.platform==='facebook'&&state.facebookGraphPageId&&(!/^\d{5,40}$/.test(pub.nativePublicationId||'')||pub.platformAccountId!==state.facebookGraphPageId)){excludedHistory++;continue;}
  const {points,scope}=scopedViewPoints(pub,state,nowIso),current=points.at(-1),previous=points.at(-2),before=points.at(-3);
  const qty=current?Number(current.metricValue):null,gain=previous?qty-Number(previous.metricValue):null;
  const minutes=previous?(Date.parse(current.observationTimestampUtc)-Date.parse(previous.observationTimestampUtc))/60000:null;
  const priorMinutes=before?(Date.parse(previous.observationTimestampUtc)-Date.parse(before.observationTimestampUtc))/60000:null;
  const vpm=minutes>0?gain/minutes:null,priorVpm=priorMinutes>0?(Number(previous.metricValue)-Number(before.metricValue))/priorMinutes:null;
  const revision=gain!==null&&gain<0;
  let delta=null,direction='neutral',deltaLabel='—';
  if(!revision&&vpm!==null&&priorVpm!==null&&priorVpm>=0){
   if(priorVpm===0&&vpm>0){direction='up';deltaLabel='↑ NEW';}
   else if(priorVpm===0&&vpm===0){delta=0;deltaLabel='0.0%';}
   else if(priorVpm>0){delta=(vpm/priorVpm-1)*100;direction=delta>0?'up':delta<0?'down':'neutral';deltaLabel=(delta>0?'↑ +':delta<0?'↓ ':'')+delta.toFixed(1)+'%';}
  }
  const totalsExclusionReason=exclusions.get(pub.publicationId)||null;
  rows.push({publicationId:pub.publicationId,title:pub.publicationTitle,platform:pub.platform,qty,gain,growthPercent:previous&&Number(previous.metricValue)>0?100*gain/Number(previous.metricValue):null,vpm,priorVpm,vpmDeltaPercent:delta,direction,deltaLabel:revision?'REV':deltaLabel,revision,observedAtUtc:current?.observationTimestampUtc||null,baselineAtUtc:previous?.observationTimestampUtc||null,previousBaselineAtUtc:before?.observationTimestampUtc||null,previousQty:previous?Number(previous.metricValue):null,scope:scope||null,source:current?.source||null,excludedFromTotals:totalsExclusionReason!==null,totalsExclusionReason,stale:!current||Date.parse(nowIso)-Date.parse(current.observationTimestampUtc)>1800000});
 }
 rows.sort((a,b)=>(b.gain??-Infinity)-(a.gain??-Infinity)||(b.qty??-Infinity)-(a.qty??-Infinity)||a.publicationId.localeCompare(b.publicationId));
 const counted=rows.filter(r=>!r.excludedFromTotals),valid=counted.filter(r=>r.gain!==null),known=counted.filter(r=>r.qty!==null),baseline=valid.reduce((s,r)=>s+r.previousQty,0),gain=valid.reduce((s,r)=>s+r.gain,0);
 const intervals=new Set(valid.filter(r=>r.vpm!==null).map(r=>r.baselineAtUtc+'|'+r.observedAtUtc));
 const totalVpm=valid.length&&intervals.size===1&&valid.every(r=>r.vpm!==null)?valid.reduce((s,r)=>s+r.vpm,0):null;
 return {schema:'GS-Performance-Grid-3',columns:['Title','Qty','Gain','Growth %','VPM','VPM Δ%'],timezone:'America/Chicago',rows,totals:{count:rows.length,observedCount:known.length,excludedCount:rows.length-counted.length,qty:known.length?known.reduce((s,r)=>s+r.qty,0):null,gain:valid.length?gain:null,growthPercent:baseline>0?100*gain/baseline:null,vpm:totalVpm,vpmDeltaPercent:null},observedAtUtc:rows.map(r=>r.observedAtUtc).filter(Boolean).sort().at(-1)||null,generatedAtUtc:nowIso,excludedHistoricalFacebookRows:excludedHistory,note:'Facebook API quantities are lifetime Reel plays including replays, within the discovered Page inventory. API reporting can lag. Combined Meta counts are excluded from TOTAL because overlap is unverified; unverified scopes and missing readings are excluded too. Individual rows remain visible. Mixed intervals have no exact combined VPM.'};
}
