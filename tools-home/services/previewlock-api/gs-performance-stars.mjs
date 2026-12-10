// Owner-confirmed activation; balances enter only through attributable observations.
import {createHash} from 'node:crypto';
import {chicagoToUtcIso} from './gs-performance-store.mjs';
const dayOf=iso=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(iso));
const int=n=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
const stamp=s=>Number.isFinite(Date.parse(s));
const validDay=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')&&stamp(s+'T12:00:00Z')&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s;
const kinds=['cumulative','daily','event','payout_cumulative','earnings_period'];
export function appendStarsReport(state,input) {
  if(!input||!kinds.includes(input.kind)||!stamp(input.observedAtUtc)||typeof input.reportId!=='string'||!input.reportId||input.reportId.length>200||typeof input.source!=='string'||!input.source||input.source.length>120)throw Error('invalid_stars_report');
  const cash=['payout_cumulative','earnings_period'].includes(input.kind);
  if(cash?!int(input.cashCents):!int(input.stars))throw Error('stars_require_nonnegative_whole_numbers_and_integer_cents');
  if(input.kind==='event'&&(typeof input.nativeEventId!=='string'||!input.nativeEventId||!stamp(input.receivedAtUtc)))throw Error('native_star_event_id_and_received_time_required');
  if(input.kind==='daily'&&!validDay(input.dayCentral))throw Error('central_day_required');
  if(input.kind==='earnings_period'&&(!validDay(input.periodStartDate)||!validDay(input.periodEndDate)||input.periodEndDate<input.periodStartDate))throw Error('explicit_period_required');
  const report={reportId:input.reportId,accountId:String(input.accountId||'facebook_gs'),kind:input.kind,observedAtUtc:new Date(input.observedAtUtc).toISOString(),source:input.source,publicationId:input.publicationId||null,coverage:String(input.coverage||'unspecified'),sourceReference:input.sourceReference||null};
  if(cash)report.cashCents=input.cashCents;else report.stars=input.stars;
  if(input.kind==='event'){report.nativeEventId=input.nativeEventId;report.receivedAtUtc=new Date(input.receivedAtUtc).toISOString();}
  if(input.kind==='daily')report.dayCentral=input.dayCentral;
  if(input.kind==='earnings_period'){report.periodStartDate=input.periodStartDate;report.periodEndDate=input.periodEndDate;report.reportingTimezone=String(input.reportingTimezone||'provider_unspecified');if(input.stars!==undefined){if(!int(input.stars))throw Error('invalid_period_stars');report.reportedStars=input.stars;}}
  const hash=createHash('sha256').update(JSON.stringify(report)).digest('hex');state.starsReports||=[];
  const old=state.starsReports.find(r=>r.reportId===report.reportId||(report.nativeEventId&&r.nativeEventId===report.nativeEventId&&r.accountId===report.accountId));
  if(old){
    if(old.sha256===hash||(report.nativeEventId&&old.stars===report.stars&&old.publicationId===report.publicationId&&old.receivedAtUtc===report.receivedAtUtc))return {duplicate:true,reportId:old.reportId};
    throw Error('conflicting_star_report_requires_new_revision_id');
  }
  report.sha256=hash;state.starsReports.push(report);return {duplicate:false,reportId:report.reportId};
}
export function starsSummary(state,nowIso,filter={}) {
  const selected=filter.publicationId?(state.publications||[]).find(p=>p.publicationId===filter.publicationId):null;
  const applies=filter.publicationId?(!selected||selected.platform==='facebook'):(!filter.platform||filter.platform==='facebook');
  // Catalog shows account-wide observations. Per-video scopes never overlap those totals.
  const reports=(state.starsReports||[]).filter(r=>Date.parse(r.observedAtUtc)<=Date.parse(nowIso)&&(filter.publicationId?r.publicationId===filter.publicationId:!r.publicationId)).sort((a,b)=>Date.parse(a.observedAtUtc)-Date.parse(b.observedAtUtc));
  const empty={activation:'owner_confirmed_2026-12-10',contractCentsPerStar:1,applicable:applies,starsReceived:null,starsToday:null,starsRevenueTodayCents:null,starsRevenueTotalCents:null,starsPaidOutCents:null,baseline:'unavailable',observedAtUtc:null,source:null,coverage:[],corrections:[],metricEvidence:{},periodEarnings:null,nativeFeedConnected:false};
  if(!applies||!reports.length)return empty;
  const today=dayOf(nowIso),[year,month,day]=today.split('-').map(Number),midnight=Date.parse(chicagoToUtcIso(year,month,day,0,0));
  const accounts=[...new Set(reports.map(r=>r.accountId))],totals=[],dailies=[],payouts=[],baselines=[],corrections=[],evidence={total:[],today:[],paidOut:[]};
  const proof=r=>({accountId:r.accountId,observedAtUtc:r.observedAtUtc,source:r.source,coverage:r.coverage,sourceReference:r.sourceReference});
  for(const account of accounts){
    const rs=reports.filter(r=>r.accountId===account),allCs=rs.filter(r=>r.kind==='cumulative'&&r.coverage==='lifetime'),last=allCs.at(-1);
    // A source/definition switch is not a comparable growth interval.
    const cs=last?allCs.filter(r=>r.source===last.source&&r.coverage===last.coverage):[];
    const paid=rs.filter(r=>r.kind==='payout_cumulative'&&r.coverage==='lifetime').at(-1);
    if(last){totals.push(last.stars);evidence.total.push(proof(last));}if(paid){payouts.push(paid.cashCents);evidence.paidOut.push(proof(paid));}
    for(const kind of ['cumulative','daily','payout_cumulative']){
      const groups=new Map();for(const r of rs.filter(r=>r.kind===kind)){const key=[r.source,r.coverage,kind==='daily'?r.dayCentral:'all'].join('|'),prev=groups.get(key),field=kind==='payout_cumulative'?'cashCents':'stars';if(prev&&r[field]<prev[field])corrections.push({accountId:account,kind,dayCentral:r.dayCentral||null,change:r[field]-prev[field],reportId:r.reportId});groups.set(key,r);}
    }
    const daily=rs.filter(r=>r.kind==='daily'&&r.dayCentral===today).at(-1);
    if(daily){dailies.push(daily.stars);baselines.push('reported_central_day');evidence.today.push(proof(daily));continue;}
    const events=rs.filter(r=>r.kind==='event'&&Date.parse(r.receivedAtUtc)<=Date.parse(nowIso)&&dayOf(r.receivedAtUtc)===today);
    if(events.length){dailies.push(events.reduce((n,r)=>n+r.stars,0));baselines.push('observed_events_partial');evidence.today.push(proof(events.at(-1)));continue;}
    const current=cs.filter(r=>Date.parse(r.observedAtUtc)>=midnight),first=current[0];
    if(current.length>1){dailies.push(current.at(-1).stars-first.stars);baselines.push(Date.parse(first.observedAtUtc)===midnight?'midnight':'partial');evidence.today.push(proof(current.at(-1)));}
    else if(first&&Date.parse(first.observedAtUtc)===midnight){dailies.push(0);baselines.push('midnight');evidence.today.push(proof(first));}
    else baselines.push('unavailable');
  }
  const sum=xs=>xs.length&&Number.isSafeInteger(xs.reduce((a,b)=>a+b,0))?xs.reduce((a,b)=>a+b,0):null;
  const starsReceived=sum(totals),starsToday=sum(dailies),period=reports.filter(r=>r.kind==='earnings_period').at(-1);
  return {...empty,starsReceived,starsToday,starsRevenueTodayCents:starsToday,starsRevenueTotalCents:starsReceived,starsPaidOutCents:sum(payouts),baseline:[...new Set(baselines)].join(' + ')||'unavailable',observedAtUtc:reports.at(-1).observedAtUtc,source:[...new Set(reports.map(r=>r.source))].join(' · '),coverage:[...new Set(reports.map(r=>r.coverage))],corrections,metricEvidence:evidence,periodEarnings:period?{cashCents:period.cashCents,periodStartDate:period.periodStartDate,periodEndDate:period.periodEndDate,reportingTimezone:period.reportingTimezone,reportedStars:period.reportedStars??null,...proof(period)}:null,nativeFeedConnected:false};
}
