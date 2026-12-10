// GS Live Performance Monitor — R1
// Pure mathematical, velocity, breakout, projection, and Creative Resonance calculations.
// Zero external dependencies. All timestamps processed in UTC.

const numeric = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
export const PROJECTION_HORIZONS_MINUTES = [15, 30, 60, 180, 360, 720, 1440];
export const ROLLING_WINDOWS_MINUTES = [5, 15, 30, 60, 1440];

export function round(value, digits = 3) {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function elapsedMinutes(startIso, endIso) {
  const start = Date.parse(startIso);
  const end = Date.parse(endIso);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return (end - start) / 60000;
}

/**
 * Compute VPM between two comparable cumulative view observations.
 * Flags counter revisions when newViews < prevViews without treating them as negative traffic.
 */
export function computeIntervalVelocity(prevObs, currObs) {
  if (!prevObs || !currObs) return null;
  const mins = elapsedMinutes(prevObs.timestampUtc, currObs.timestampUtc);
  if (!Number.isFinite(mins) || mins <= 0) return null;
  const delta = Number(currObs.value) - Number(prevObs.value);
  if (!Number.isFinite(delta)) return null;

  const isCounterRevision = delta < 0;
  const vpm = isCounterRevision ? null : delta / mins;
  return {
    prevTimestampUtc: prevObs.timestampUtc,
    currTimestampUtc: currObs.timestampUtc,
    elapsedMinutes: round(mins, 3),
    prevValue: Number(prevObs.value),
    currValue: Number(currObs.value),
    deltaViews: delta,
    vpm: round(vpm, 4),
    hourlyPace: vpm===null?null:round(vpm * 60, 2),
    isCounterRevision
  };
}

/**
 * Compute percentage change between current VPM and previous VPM.
 * Zero-denominator safe: never divides by zero.
 */
export function computeVelocityChange(prevVpm, currVpm) {
  if (!Number.isFinite(currVpm) || !Number.isFinite(prevVpm)) {
    return { percentChange: null, absoluteDeltaVpm: null, renewedActivity: false, zeroBaseline: false };
  }
  const absoluteDeltaVpm = round(currVpm - prevVpm, 4);
  if (prevVpm <= 0) {
    return {
      percentChange: null,
      absoluteDeltaVpm,
      renewedActivity: currVpm > 0,
      zeroBaseline: true
    };
  }
  const pct = ((currVpm - prevVpm) / prevVpm) * 100;
  return {
    percentChange: round(pct, 2),
    absoluteDeltaVpm,
    renewedActivity: false,
    zeroBaseline: false
  };
}

/**
 * Build chronological velocity series from comparable cumulative view snapshots.
 * Compatible scopes are never mixed.
 */
export function buildVelocitySeries(snapshots, preferredScope = null) {
  if (!Array.isArray(snapshots) || snapshots.length === 0) return [];
  const scope = preferredScope || snapshots[0].metricScope;
  const filtered = snapshots
    .filter(s => s.metricName === 'views' && s.metricScope === scope && numeric(s.metricValue))
    .map(s => ({
      timestampUtc: s.observationTimestampUtc,
      providerTimestampUtc: s.providerReportingTimestampUtc || null,
      value: Number(s.metricValue),
      qualityStatus: s.qualityStatus || 'verified_live',
      source: s.source
    }))
    .sort((a, b) => Date.parse(a.timestampUtc) - Date.parse(b.timestampUtc));

  const series = [];
  for (let i = 1; i < filtered.length; i++) {
    const interval = computeIntervalVelocity(filtered[i - 1], filtered[i]);
    if (!interval) continue;
    const prevVpm = series.length > 0 ? series[series.length - 1].vpm : null;
    const accel = prevVpm !== null ? computeVelocityChange(prevVpm, interval.vpm) : null;
    series.push({
      ...interval,
      velocityChangePct: accel ? accel.percentChange : null,
      absoluteDeltaVpm: accel ? accel.absoluteDeltaVpm : null,
      renewedActivity: accel ? accel.renewedActivity : false,
      qualityStatus: filtered[i].qualityStatus,
      source: filtered[i].source
    });
  }
  return series;
}

/**
 * Compute rolling velocity over actual measured intervals (no fabricated samples).
 * Returns VPM for 5, 15, 30, 60, and 1440 minute windows if at least two comparable
 * observations span a relevant window up to the latest observation.
 */
export function computeRollingVelocities(snapshots, preferredScope = null) {
  if (!Array.isArray(snapshots) || snapshots.length < 2) {
    return Object.fromEntries(ROLLING_WINDOWS_MINUTES.map(w => [String(w), null]));
  }
  const scope = preferredScope || snapshots[0].metricScope;
  const points = snapshots
    .filter(s => s.metricName === 'views' && s.metricScope === scope && numeric(s.metricValue))
    .map(s => ({ ts: Date.parse(s.observationTimestampUtc), iso: s.observationTimestampUtc, val: Number(s.metricValue) }))
    .filter(p => Number.isFinite(p.ts))
    .sort((a, b) => a.ts - b.ts);

  if (points.length < 2) {
    return Object.fromEntries(ROLLING_WINDOWS_MINUTES.map(w => [String(w), null]));
  }

  const latest = points[points.length - 1];
  const result = {};
  for (const windowMin of ROLLING_WINDOWS_MINUTES) {
    const targetTs = latest.ts - windowMin * 60000;
    // Find the closest point at or before targetTs, or the earliest point within 1.5x window if none before
    let anchor = null;
    for (let i = points.length - 2; i >= 0; i--) {
      if (points[i].ts <= targetTs) {
        anchor = points[i];
        break;
      }
    }
    if (!anchor) {
      // Check if we have an observation covering at least 50% of the requested window
      const earliest = points[0];
      const spanMin = (latest.ts - earliest.ts) / 60000;
      if (spanMin >= windowMin * 0.5 && spanMin > 0) {
        anchor = earliest;
      }
    }
    if (!anchor || anchor.ts >= latest.ts || (latest.ts-anchor.ts)/60000 > windowMin*1.5) {
      result[String(windowMin)] = null;
      continue;
    }
    const mins = (latest.ts - anchor.ts) / 60000;
    const delta = latest.val - anchor.val;
    if (delta < 0) {
      result[String(windowMin)] = { vpm: null, hourlyPace: null, actualSpanMinutes: round(mins, 2), isCounterRevision: true };
    } else {
      const vpm = delta / mins;
      result[String(windowMin)] = {
        vpm: round(vpm, 4),
        hourlyPace: round(vpm * 60, 2),
        deltaViews: delta,
        actualSpanMinutes: round(mins, 2),
        partialWindow: mins < windowMin,
        isCounterRevision: false
      };
    }
  }
  return result;
}

/**
 * Compute engagement rates with explicit denominators.
 */
export function computeEngagementRates(metrics) {
  const rate=(num,denom,label)=> numeric(num)&&numeric(denom)&&Number(denom)>0?{rate:round(Number(num)/Number(denom),6),percentage:round(Number(num)/Number(denom)*100,3),denominator:label}:null;
  const complete=['likes','shares','comments','saves'].every(k=>numeric(metrics[k]));
  const interactions=numeric(metrics.interactions)?Number(metrics.interactions):complete?['likes','shares','comments','saves'].reduce((s,k)=>s+Number(metrics[k]),0):null;
  return {likesPerView:rate(metrics.likes,metrics.views,'views'),sharesPerView:rate(metrics.shares,metrics.views,'views'),commentsPerView:rate(metrics.comments,metrics.views,'views'),savesPerView:rate(metrics.saves,metrics.views,'views'),interactionsPerView:rate(interactions,metrics.views,'views'),interactionsPerReach:rate(interactions,metrics.reach,'reached_accounts'),followsPerView:rate(metrics.attributedFollows,metrics.views,'views'),followsPerReach:rate(metrics.attributedFollows,metrics.reach,'reached_accounts')};
}

/**
 * Watch time calculation: prefers measured watch time; otherwise computes explicit estimate.
 */
export function computeWatchTime({ views, measuredWatchSeconds = null, assumedAvgWatchSeconds = 20 }) {
  if (measuredWatchSeconds !== null && measuredWatchSeconds !== undefined && Number.isFinite(Number(measuredWatchSeconds)) && Number(measuredWatchSeconds) >= 0) {
    const sec = Number(measuredWatchSeconds);
    return {
      watchHours: round(sec / 3600, 3),
      watchSeconds: sec,
      isEstimated: false,
      label: 'Measured watch time'
    };
  }
  const v = Number(views);
  const avg = Number(assumedAvgWatchSeconds);
  if (!numeric(views) || !Number.isFinite(v) || v < 0 || !Number.isFinite(avg) || avg <= 0) {
    return { watchHours: null, watchSeconds: null, isEstimated: true, assumedAvgWatchSeconds: avg, label: 'Unavailable' };
  }
  const estSec = v * avg;
  return {
    watchHours: round(estSec / 3600, 3),
    watchSeconds: round(estSec, 1),
    isEstimated: true,
    assumedAvgWatchSeconds: avg,
    label: `Estimated (${avg}s assumed avg watch)`
  };
}

/**
 * Safe organic/paid split: only subtracts paid from total when scopes are compatible.
 */
export function computeOrganicPaidSplit({ totalViews, paidViews, organicViews = null, compatibleScope = false }) {
  const total = (totalViews !== null && totalViews !== undefined && Number.isFinite(Number(totalViews))) ? Number(totalViews) : null;
  const paid = (paidViews !== null && paidViews !== undefined && Number.isFinite(Number(paidViews))) ? Number(paidViews) : null;
  const organicExplicit = (organicViews !== null && organicViews !== undefined && Number.isFinite(Number(organicViews))) ? Number(organicViews) : null;

  if (organicExplicit !== null) {
    return { totalViews: total, paidViews: paid, organicViews: organicExplicit, derived: false, compatibleScope: true };
  }
  if (compatibleScope && total !== null && paid !== null && total >= paid) {
    return { totalViews: total, paidViews: paid, organicViews: total - paid, derived: true, compatibleScope: true };
  }
  return {
    totalViews: total,
    paidViews: paid,
    organicViews: null,
    derived: false,
    compatibleScope: false,
    note: 'Organic views not derived because total and paid scopes are not verified compatible.'
  };
}

/**
 * Conditional constant-rate milestone projections.
 * Suppressed when velocity <= 0.
 */
export function computeProjections({ currentViews, currentVpm, targetMilestones = [1000, 5000, 10000, 25000, 50000, 100000, 250000, 500000, 1000000] }) {
  const v = Number(currentViews);
  const vpm = Number(currentVpm);
  if (!Number.isFinite(v) || !Number.isFinite(vpm) || vpm <= 0) {
    return {
      conditional: true,
      suppressed: true,
      reason: 'non_positive_velocity',
      horizons: [],
      nextMilestones: []
    };
  }
  const horizons = PROJECTION_HORIZONS_MINUTES.map(minutes => ({
    horizonMinutes: minutes,
    projectedViews: Math.round(v + vpm * minutes),
    conditional: true
  }));

  const nextMilestones = targetMilestones
    .filter(m => m > v)
    .slice(0, 4)
    .map(targetViews => ({
      targetViews,
      remainingViews: targetViews - v,
      estimatedMinutes: round((targetViews - v) / vpm, 1),
      conditional: true
    }));

  return {
    conditional: true,
    suppressed: false,
    basisVpm: round(vpm, 4),
    disclaimer: 'Conditional constant-rate projection only; not a guaranteed prediction.',
    horizons,
    nextMilestones
  };
}

/**
 * Freshness status based on observation age and provider refresh behavior.
 */
export function computeFreshness({lastObservationUtc,providerTimestampUtc=null,expectedIntervalMinutes=30,nowIso=new Date().toISOString()}) {
  const collectionAge=lastObservationUtc?elapsedMinutes(lastObservationUtc,nowIso):null;
  const providerAge=providerTimestampUtc?elapsedMinutes(providerTimestampUtc,nowIso):null;
  if(collectionAge===null||collectionAge<0)return {status:'stale',ageMinutes:null,label:'No reliable observation timestamp',providerTimestampUtc};
  const age=Math.max(collectionAge,providerAge??0),status=age>Math.max(60,expectedIntervalMinutes*3)?'stale':age>Math.max(20,expectedIntervalMinutes*1.5)?'aging':'fresh';
  return {status,ageMinutes:round(age,1),collectionAgeMinutes:round(collectionAge,1),providerAgeMinutes:round(providerAge,1),providerTimestampUtc,lastObservationUtc,reportingTimeKnown:providerAge!==null,label:`${status} observation (${Math.round(collectionAge)}m); provider ${providerAge===null?'report time unknown':Math.round(providerAge)+'m old'}`};
}

/**
 * Breakout & lifecycle state detection.
 * Avoids false breakouts from 1-2 views; requires meaningful sample count and absolute growth.
 */
export function detectLifecycleState({
  currentViews = 0,
  velocitySeries = [],
  rolling = {},
  publishedAtUtc = null,
  nowIso = new Date().toISOString(),
  freshness = { status: 'fresh' },
  baselineVpm = 1.0,
  minViewsForBreakout = 100,
  minAbsoluteDeltaForBreakout = 50
}) {
  if (freshness.status === 'stale' && velocitySeries.length < 2) {
    return { state: 'potential_reporting_delay', label: 'Potential reporting delay', isBreakout: false };
  }

  const recent = velocitySeries.slice(-3);
  const latest = recent[recent.length - 1] || null;
  const prev = recent.length >= 2 ? recent[recent.length - 2] : null;
  const ageHours = publishedAtUtc ? (elapsedMinutes(publishedAtUtc, nowIso) || 0) / 60 : null;

  if (!latest) {
    return { state: ageHours !== null && ageHours < 24 ? 'initial_distribution' : 'dormant', label: ageHours !== null && ageHours < 24 ? 'Initial distribution' : 'Dormant content', isBreakout: false };
  }

  // Check if all recent intervals had zero delta
  const allZero = recent.every(r => r.deltaViews === 0);
  if (allZero && freshness.status === 'stale') {
    return { state: 'potential_reporting_delay', label: 'Potential reporting delay', isBreakout: false };
  }
  if (allZero) {
    return { state: 'dormant', label: 'Dormant content', isBreakout: false };
  }

  const currVpm = latest.vpm || 0;
  const prevVpm = prev ? (prev.vpm || 0) : 0;
  const r60 = rolling['60']?.vpm ?? currVpm;

  // Meaningful volume guard: do not treat 1->2 views as a breakout
  const hasMeaningfulVolume = currentViews >= minViewsForBreakout && latest.deltaViews >= minAbsoluteDeltaForBreakout;

  // Renewed distribution of older content (>72h old)
  if (ageHours !== null && ageHours >= 72 && hasMeaningfulVolume && prevVpm <= 0.2 && currVpm >= Math.max(2, baselineVpm)) {
    return { state: 'renewed_distribution', label: 'Renewed distribution', isBreakout: true, reason: `Older content (${Math.round(ageHours)}h) resumed growth at ${round(currVpm, 2)} VPM` };
  }

  // Accelerating breakout: VPM doubles relative to meaningful baseline or sustained acceleration
  if (hasMeaningfulVolume && ((prevVpm >= 1 && currVpm >= prevVpm * 2) || (currVpm >= baselineVpm * 2 && recent.length >= 2 && currVpm > prevVpm))) {
    return { state: 'accelerating', label: 'Accelerating distribution', isBreakout: true, reason: `Velocity jumped to ${round(currVpm, 2)} VPM` };
  }

  if (ageHours !== null && ageHours < 6 && currVpm > 0) {
    return { state: 'initial_distribution', label: 'Initial distribution', isBreakout: false };
  }

  if (prev && currVpm < prevVpm * 0.5 && prevVpm >= 2) {
    return { state: 'slowdown', label: 'Distribution slowdown', isBreakout: false };
  }

  if (r60 >= 0.5 || currVpm >= 0.5) {
    return { state: 'sustained_circulation', label: 'Sustained circulation', isBreakout: false };
  }

  return { state: 'dormant', label: 'Dormant content', isBreakout: false };
}

/**
 * CREATIVE RESONANCE MODULE
 * Measures relative emotional/creative effectiveness per playback timestamp bin:
 * Audience-adjusted resonance index = share of timestamped likes / fraction of audience remaining.
 * Pointwise Fan Score adds elapsed / duration weighting to the selected Ovation scale.
 * Flags small remaining audiences and sparse engagement counts.
 */
export function validateResonanceInput(input){
  if(!Array.isArray(input.bins)||input.bins.length>10000||!numeric(input.durationSeconds)||Number(input.durationSeconds)<=0)throw Object.assign(Error('invalid_resonance_duration_or_bins'),{status:400});
  for(const key of ['totalViews','totalLikes','sampleSize'])if(input[key]!==null&&input[key]!==undefined&&(!numeric(input[key])||Number(input[key])<0))throw Object.assign(Error('invalid_resonance_counts'),{status:400});
  let previousEnd=0;
  for(const b of [...input.bins].sort((a,b)=>Number(a.startSec)-Number(b.startSec))){
    if(!numeric(b.startSec)||!numeric(b.endSec)||Number(b.startSec)<0||Number(b.endSec)<Number(b.startSec)||Number(b.endSec)>Number(input.durationSeconds)||Number(b.startSec)<previousEnd)throw Object.assign(Error('overlapping_or_invalid_resonance_bins'),{status:400});
    previousEnd=Number(b.endSec);
    for(const key of ['retentionFraction','retentionPct','likeShare','likeSharePct'])if(b[key]!==null&&b[key]!==undefined&&(!numeric(b[key])||Number(b[key])<0||Number(b[key])>100))throw Object.assign(Error('invalid_resonance_scale'),{status:400});
    if(b.likeCount!==null&&b.likeCount!==undefined&&(!numeric(b.likeCount)||Number(b.likeCount)<0))throw Object.assign(Error('invalid_like_count'),{status:400});
  }
  if(input.cohortCompatible===true&&(!(numeric(input.sampleSize)||numeric(input.totalViews))||!numeric(input.totalLikes)))throw Object.assign(Error('matched_cohort_counts_required'),{status:400});
  if(input.cohortCompatible===true&&input.cohortStatus==='verified'&&!hasMatchedCohortEvidence(input.cohortEvidence))throw Object.assign(Error('matched_native_cohort_provenance_required'),{status:400});
  return true;
}
const hasMatchedCohortEvidence=e=>e?.kind==='native_matched_counts'&&typeof e.sourceReference==='string'&&e.sourceReference.trim().length>0&&e.sourceReference.length<=2000&&Number.isFinite(Date.parse(e.observedAtUtc));
export function computeResonanceProfile({bins=[],totalViews=null,totalLikes=null,sampleSize=null,durationSeconds=null,cohortCompatible=false,cohortStatus='unverified',cohortEvidence=null,smoothingSeconds=0}) {
  const fraction=(v,p)=>numeric(v)?Number(v)>1?Number(v)/100:Number(v):numeric(p)?Number(p)/100:null;
  const denominator=numeric(totalLikes)&&Number(totalLikes)>0?Number(totalLikes):null;
  const knownTotalLikes=numeric(totalLikes)&&Number(totalLikes)>=0?Number(totalLikes):null;
  const invalidCounts=[totalLikes,totalViews,sampleSize].some(v=>v!==null&&v!==undefined&&(!numeric(v)||Number(v)<0));
  const sample=numeric(sampleSize)?Number(sampleSize):numeric(totalViews)?Number(totalViews):null;
  const duration=numeric(durationSeconds)&&Number(durationSeconds)>0?Number(durationSeconds):null;
  // A compatibility checkbox is a declaration, not evidence of native matching counts.
  const modelled=/model|estimat|approxim|fixture/i.test(cohortStatus)||[sample,denominator,...bins.map(b=>b.likeCount)].some(v=>numeric(v)&&!Number.isInteger(Number(v)));
  const incompatibleCounts=(likes,remaining)=>invalidCounts||(likes!==null&&((remaining!==null&&likes>remaining+0.000001)||(knownTotalLikes!==null&&likes>knownTotalLikes+0.000001)));
  const inconsistentCounts=cohortCompatible===true&&bins.some(b=>{const retention=fraction(b.retentionFraction,b.retentionPct);return incompatibleCounts(numeric(b.likeCount)?Number(b.likeCount):null,retention!==null&&sample!==null?retention*sample:null);});
  const conditionalResponseStatus=cohortCompatible!==true?'unverified':inconsistentCounts?'inconsistent_counts':modelled?'modelled_estimate':cohortStatus==='verified'&&hasMatchedCohortEvidence(cohortEvidence)?'verified_native_counts':'declared_estimate';
  const conditionalResponseIsVerified=conditionalResponseStatus==='verified_native_counts';
  const computed=bins.map(b=>{
    const t=numeric(b.startSec)?Number(b.startSec):null,end=numeric(b.endSec)?Number(b.endSec):t;
    const retention=fraction(b.retentionFraction,b.retentionPct),likes=numeric(b.likeCount)&&Number(b.likeCount)>=0?Number(b.likeCount):null;
    const share=numeric(b.likeShare)?fraction(b.likeShare):numeric(b.likeSharePct)?Number(b.likeSharePct)/100:likes!==null&&denominator?likes/denominator:null;
    const remaining=retention!==null&&sample!==null?retention*sample:null;
    const unstable=retention===null||retention<0.01||retention>1||(remaining!==null&&remaining<10);
    const index=!unstable&&share!==null?share/retention:null;
    const incompatible=cohortCompatible===true&&incompatibleCounts(likes,remaining);
    const conditional=!unstable&&!incompatible&&cohortCompatible===true&&remaining>0&&likes!==null?likes/remaining*100:null;
    const ovation=cohortCompatible===true?conditional:index;
    const weight=t!==null&&duration?Math.max(0,Math.min(1,t/duration)):null;
    const flags=[...(unstable?['unstable_remaining_audience']:[]),...(incompatible?['incompatible_cohort_counts']:[]),...(retention!==null&&retention<0.1?['small_remaining_audience']:[]),...(likes!==null&&likes<3?['sparse_like_count']:[]),...(sample===null||sample<30?['small_sample_size']:[]),...(cohortCompatible!==true?['cohort_not_verified']:!conditionalResponseIsVerified?[conditionalResponseStatus]:[])];
    return {startSec:t,endSec:end,elapsedWatchSeconds:t,retentionFraction:retention,retentionPct:retention===null?null:round(retention*100,4),likeCount:likes,likeShare:share,likeSharePct:share===null?null:round(share*100,4),resonanceIndex:round(index,6),ovationValue:round(ovation,6),conditionalResponsePct:round(conditional,6),fanScore:ovation!==null&&weight!==null?round(ovation*weight,6):null,watchDurationWeight:weight,absoluteWeightedWatchSeconds:ovation!==null&&t!==null?round(ovation*t,6):null,lowConfidence:flags.length>0,confidenceFlags:flags};
  }).sort((a,b)=>a.startSec-b.startSec);
  const window=[0,3,7,11].includes(Number(smoothingSeconds))?Number(smoothingSeconds):0;
  const fields=['retentionPct','likeSharePct','ovationValue','fanScore'];
  const smoothed=computed.map((b,i)=>{
    if(!window)return {...b};
    const candidates=computed.filter(x=>Math.abs(x.startSec-b.startSec)<=window/2);
    const out={...b};
    for(const f of fields){
      // A missing center point remains missing; no interpolation over missing observations or temporal gaps.
      if(b[f]===null){out[f]=null;continue;}
      const valid=candidates.filter(x=>x[f]!==null);
      const gaps=candidates.some((x,j)=>j>0&&x.startSec-candidates[j-1].endSec>1.5);
      out[f]=gaps?b[f]:round(valid.reduce((sum,x)=>sum+x[f],0)/valid.length,6);
    }
    return out;
  });
  const reliable=computed.filter(b=>b.resonanceIndex!==null&&!b.confidenceFlags.includes('unstable_remaining_audience'));
  return {metricVersion:2,cohortSemanticsVersion:1,totalViews:numeric(totalViews)?Number(totalViews):null,totalLikes:numeric(totalLikes)?Number(totalLikes):null,sampleSize:sample,durationSeconds:duration,cohortCompatible:cohortCompatible===true,cohortStatus,cohortEvidence:hasMatchedCohortEvidence(cohortEvidence)?structuredClone(cohortEvidence):null,conditionalResponseStatus,conditionalResponseIsVerified,ovationScale:cohortCompatible===true?'percent_remaining_audience':'relative_like_share_index',fanScoreFormula:'Ovation(t) × elapsedSeconds / durationSeconds',globalSampleConfidence:sample>=100?'high':sample>=30?'moderate':'low',meanResonanceIndex:reliable.length?round(reliable.reduce((a,b)=>a+b.resonanceIndex,0)/reliable.length,6):null,peakReliableBin:reliable.reduce((a,b)=>!a||b.resonanceIndex>a.resonanceIndex?b:a,null),smoothingSeconds:window,rawBins:structuredClone(bins),bins:smoothed,unsmoothedBins:computed,likesCoverage:denominator?round(bins.filter(b=>numeric(b.likeCount)).reduce((a,b)=>a+Number(b.likeCount),0)/denominator,6):null};
}
