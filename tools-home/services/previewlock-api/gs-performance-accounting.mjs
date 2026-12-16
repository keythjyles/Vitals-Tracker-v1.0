// R2: measured daily accounting and conservative, disjoint catalog totals.
import {buildVelocitySeries, computeFreshness, round} from './gs-performance-math.mjs';
import {chicagoToUtcIso} from './gs-performance-store.mjs';
import {starsSummary} from './gs-performance-stars.mjs';
export const presentNumber = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
export function centralDay(iso) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(iso)).map(x=>[x.type,x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
export function midnightUtc(iso) { const [y,m,d]=centralDay(iso).split('-').map(Number);return chicagoToUtcIso(y,m,d,0,0); }
export function dailyDelta(points, nowIso, field='metricValue') {
  const midnight=Date.parse(midnightUtc(nowIso));
  const good=points.filter(p=>presentNumber(p[field])&&Number.isFinite(Date.parse(p.observationTimestampUtc))&&Date.parse(p.observationTimestampUtc)<=Date.parse(nowIso)).sort((a,b)=>Date.parse(a.observationTimestampUtc)-Date.parse(b.observationTimestampUtc));
  const today=good.filter(p=>Date.parse(p.observationTimestampUtc)>=midnight);
  if(!today.length)return {increase:null,baseline:'unavailable',baselineAtUtc:null,observedAtUtc:good.at(-1)?.observationTimestampUtc||null};
  const first=today[0],last=today.at(-1),exact=Date.parse(first.observationTimestampUtc)===midnight;
  const increase=today.length>1||exact?Number(last[field])-Number(first[field]):null;
  return {increase,baseline:exact?'midnight':'partial',baselineAtUtc:first.observationTimestampUtc,observedAtUtc:last.observationTimestampUtc,counterRevision:increase!==null&&increase<0};
}
export function scopedViewPoints(pub,state,atIso=null) {
  const all=state.metricSnapshots.filter(s=>s.publicationId===pub.publicationId&&s.metricName==='views'&&presentNumber(s.metricValue)&&(!atIso||Date.parse(s.observationTimestampUtc)<=Date.parse(atIso)));
  const nativeGraph=all.filter(s=>s.source?.startsWith('facebook_graph:fb_reels_total_plays:'));
  const candidates=nativeGraph.length?nativeGraph:all;
  const scope=['platform_native','cross_post_combined','facebook_specific','instagram_specific'].find(scope=>candidates.some(s=>s.metricScope===scope))||candidates[0]?.metricScope;
  // Switching sources is not a comparable interval. Select one consistent source/definition.
  const scoped=candidates.filter(s=>s.metricScope===scope);
  const source=scoped.sort((a,b)=>Date.parse(a.observationTimestampUtc)-Date.parse(b.observationTimestampUtc)||(a.source==='youtube_data_api_v3'?1:0)-(b.source==='youtube_data_api_v3'?1:0)).at(-1)?.source;
  return {scope,points:scoped.filter(s=>s.source===source).sort((a,b)=>Date.parse(a.observationTimestampUtc)-Date.parse(b.observationTimestampUtc))};
}
export function countedPublications(state,{platform='',publicationId='',atIso=null}={}) {
  const pubs=state.publications.filter(p=>(publicationId?p.publicationId===publicationId:(!platform||p.platform===platform)));
  const candidates=pubs.map(pub=>({pub,...scopedViewPoints(pub,state,atIso)}));
  const selected=[],excluded=[];
  for(const c of candidates){
    if(c.pub.platform==='facebook'&&state.facebookGraphPageId&&(!/^\d{5,40}$/.test(c.pub.nativePublicationId||'')||c.pub.platformAccountId!==state.facebookGraphPageId)){excluded.push({publicationId:c.pub.publicationId,reason:'unmapped_historical_facebook_identity'});continue;}
    if(!c.points.length){excluded.push({publicationId:c.pub.publicationId,reason:'no_observation'});continue;}
    if(!['platform_native','facebook_specific','instagram_specific','cross_post_combined'].includes(c.scope)){excluded.push({publicationId:c.pub.publicationId,reason:'unverified_metric_scope'});continue;}
    if(c.scope==='cross_post_combined'){
      // Never silently mix unknown overlapping Meta scopes. Without an explicit crosspostGroupId,
      // exclude combined totals from catalog accounting, but preserve individual detail.
      if(!publicationId){excluded.push({publicationId:c.pub.publicationId,reason:'combined_meta_requires_disjoint_mapping'});continue;}
    }
    const group=c.pub.crosspostGroupId;
    const combined=group&&selected.find(x=>x.pub.crosspostGroupId===group&&x.scope==='cross_post_combined');
    if(combined){excluded.push({publicationId:c.pub.publicationId,reason:'covered_by_combined_meta'});continue;}
    selected.push(c);
  }
  return {selected,excluded};
}
export function widgetSummary(state,nowIso=new Date().toISOString(),filter={}) {
  const {selected,excluded}=countedPublications(state,{...filter,atIso:nowIso});
  const items=selected.map(({pub,scope,points})=>{
    const latest=points.at(-1),series=buildVelocitySeries(points,scope),interval=series.at(-1),prev=series.at(-2);
    const freshness=computeFreshness({lastObservationUtc:latest.observationTimestampUtc,providerTimestampUtc:latest.providerReportingTimestampUtc,nowIso,expectedIntervalMinutes:pub.platform==='youtube'?30:120});
    const day=dailyDelta(points,nowIso);
    const recent=interval&&Date.parse(interval.currTimestampUtc)>Date.parse(nowIso)-3*3600000;
    const vpm=recent&&!interval.isCounterRevision?interval.vpm:null;
    return {publicationId:pub.publicationId,title:pub.publicationTitle,platform:pub.platform,currentViews:Number(latest.metricValue),day,vpm,freshness,scope,observedAtUtc:latest.observationTimestampUtc,acceleration:prev&&recent&&presentNumber(prev.vpm)&&presentNumber(interval.vpm)&&!prev.isCounterRevision&&!interval.isCounterRevision?round((interval.vpm-prev.vpm)/interval.elapsedMinutes,4):null,reportingCadence:latest.qualityStatus,source:latest.source};
  });
  const numericSum=xs=>xs.some(presentNumber)?round(xs.filter(presentNumber).reduce((a,b)=>a+Number(b),0),4):null;
  const hottest=items.filter(x=>x.vpm!==null).sort((a,b)=>b.vpm-a.vpm)[0]||null;
  const allMidnight=items.length>0&&items.every(x=>x.day.baseline==='midnight');
  const observedAtUtc=items.map(x=>x.observedAtUtc).filter(Boolean).sort().at(-1)||null;
  const selectedPlatforms=new Set(items.map(x=>x.platform));
  const followers=state.accounts.filter(a=>(!filter.platform||a.platform===filter.platform)&&selectedPlatforms.has(a.platform)).map(a=>{
    const p=state.accountSnapshots.filter(s=>s.accountId===a.accountId&&['followers','subscribers'].includes(s.metricName));return dailyDelta(p,nowIso).increase;
  });
  const vpm=numericSum(items.map(x=>x.vpm));
  const stars=starsSummary(state,nowIso,filter);
  const providerDelayed=items.some(x=>x.reportingCadence==='provider_delayed');
  const sourceLabel=([...new Set(items.map(x=>x.source))].join(' · ')||'No observations')+(providerDelayed?' · Delayed provider counters; report time unknown':'');
  return {schema:'GS-Performance-Widget-2',timezone:'America/Chicago',stars,starsReceived:stars.starsReceived,starsToday:stars.starsToday,starsRevenueTodayCents:stars.starsRevenueTodayCents,starsRevenueTotalCents:stars.starsRevenueTotalCents,starsPaidOutCents:stars.starsPaidOutCents,totalCatalogViews:numericSum(items.map(x=>x.currentViews)),todayViews:numericSum(items.map(x=>x.day.increase)),todayBaseline:allMidnight?'midnight':items.some(x=>x.day.baseline==='partial')?'partial':'unavailable',vpm,viewsPerSecond:vpm===null?null:round(vpm/60,4),hourlyPace:vpm===null?null:round(vpm*60,2),acceleration:numericSum(items.map(x=>x.acceleration)),followersToday:numericSum(followers),hottestVideo:hottest?{title:hottest.title,publicationId:hottest.publicationId}:null,isBreakout:items.some(x=>x.vpm>=2&&x.acceleration>0),observedAtUtc,stale:items.length===0||items.some(x=>x.freshness.status==='stale'),sourceLabel,providerDelayed,reportingNote:'Observation intervals; providers may batch or delay statistics. Unmapped combined Meta totals excluded.',coverage:{observed:items.length,registered:state.publications.length,excluded,midnight:items.filter(x=>x.day.baseline==='midnight').length,partial:items.filter(x=>x.day.baseline==='partial').length},publications:state.publications.map(p=>({publicationId:p.publicationId,publicationTitle:p.publicationTitle,platform:p.platform})),platforms:[...new Set(state.publications.map(p=>p.platform))],items};
}
