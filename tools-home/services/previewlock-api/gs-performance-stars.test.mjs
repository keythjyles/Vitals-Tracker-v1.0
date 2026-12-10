import test from 'node:test';
import assert from 'node:assert/strict';
import {appendStarsReport,starsSummary} from './gs-performance-stars.mjs';
import {ingestBatch} from './gs-performance-ingest.mjs';
const now='2026-12-10T18:00:00Z';
const report=(reportId,stars,more={})=>({reportId,stars,kind:'cumulative',source:'acceptance_fixture_only',coverage:'lifetime',observedAtUtc:now,...more});
test('Stars monetary anchors use whole Stars and exact integer cents',()=>{
  for(const [stars,dollars] of [[100,1],[1000,10],[10000,100],[100000,1000]]){
    const s={};appendStarsReport(s,report('r',stars));const a=starsSummary(s,now);assert.equal(a.starsRevenueTotalCents,stars);assert.equal(a.starsRevenueTotalCents/100,dollars);assert.equal(a.starsPaidOutCents,null);assert.equal(a.starsToday,null);
  }
  for(const n of [null,undefined,'100',-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])assert.throws(()=>appendStarsReport({},report('bad',n)));
});
test('Missing balances stay unknown; observed zero remains zero; scope stays separate',()=>{
  assert.equal(starsSummary({},now).starsReceived,null);const s={};appendStarsReport(s,report('zero',0));assert.equal(starsSummary(s,now).starsReceived,0);
  appendStarsReport(s,report('video',1000,{publicationId:'fb_video'}));assert.equal(starsSummary(s,now).starsReceived,0);assert.equal(starsSummary(s,now,{publicationId:'fb_video'}).starsReceived,1000);assert.equal(starsSummary(s,now,{platform:'instagram'}).starsReceived,null);
});
test('Cumulative and daily absolute snapshots never sum repeated totals',()=>{
  const s={};appendStarsReport(s,report('c1',100,{observedAtUtc:'2026-12-10T06:00:00Z'}));appendStarsReport(s,report('c2',150));
  appendStarsReport(s,report('d1',50,{kind:'daily',dayCentral:'2026-12-10'}));appendStarsReport(s,report('d2',70,{kind:'daily',dayCentral:'2026-12-10',observedAtUtc:'2026-12-10T18:01:00Z'}));
  let a=starsSummary(s,'2026-12-10T18:02:00Z');assert.equal(a.starsReceived,150);assert.equal(a.starsToday,70);assert.equal(a.starsRevenueTodayCents,70);assert.equal(a.baseline,'reported_central_day');
  assert.equal(appendStarsReport(s,report('c2',150)).duplicate,true);assert.throws(()=>appendStarsReport(s,report('c2',160)),/revision/);
});
test('Central midnight, daylight saving, partial baselines and counter corrections',()=>{
  for(const [base,later] of [['2026-12-10T06:00:00Z',now],['2026-07-10T05:00:00Z','2026-07-10T18:00:00Z']]){const s={};appendStarsReport(s,report('a',100,{observedAtUtc:base}));appendStarsReport(s,report('b',150,{observedAtUtc:later}));const a=starsSummary(s,later);assert.equal(a.starsToday,50);assert.equal(a.baseline,'midnight');}
  const s={};appendStarsReport(s,report('a',100,{observedAtUtc:'2026-12-10T12:00:00Z'}));appendStarsReport(s,report('b',90));const a=starsSummary(s,now);assert.equal(a.starsToday,-10);assert.equal(a.baseline,'partial');assert.equal(a.corrections[0].change,-10);
  assert.throws(()=>appendStarsReport({},report('bad',1,{kind:'daily',dayCentral:'2026-02-31'})));
});
test('Native events deduplicate; delayed observations use actual received time',()=>{
  const s={};const event=report('a',100,{kind:'event',nativeEventId:'provider1',receivedAtUtc:'2026-12-10T05:59:00Z'});appendStarsReport(s,event);assert.equal(appendStarsReport(s,{...event,reportId:'b'}).duplicate,true);assert.equal(starsSummary(s,now).starsToday,null);
  appendStarsReport(s,report('c',20,{kind:'event',nativeEventId:'provider2',receivedAtUtc:'2026-12-10T06:00:00Z'}));const a=starsSummary(s,now);assert.equal(a.starsToday,20);assert.equal(a.starsReceived,null);assert.equal(a.baseline,'observed_events_partial');
});
test('Payout cash is distinct from estimated earned revenue',()=>{
  const s={};appendStarsReport(s,report('earned',1000));appendStarsReport(s,{reportId:'cash',kind:'payout_cumulative',cashCents:0,coverage:'lifetime',source:'acceptance_fixture_only',observedAtUtc:now});const a=starsSummary(s,now);assert.equal(a.starsRevenueTotalCents,1000);assert.equal(a.starsPaidOutCents,0);
});
test('Observation inbox supports idempotent Stars-only reports with source provenance',()=>{
  const s={starsReports:[],ingestionReceipts:[]};const b={schema:'GS-Performance-Observation-Batch-2',source:'acceptance_fixture_only',observedAtUtc:now,publications:[],starsReports:[report('inbox',1000)]};ingestBatch(s,b);assert.equal(ingestBatch(s,b).duplicate,true);assert.equal(s.starsReports.length,1);assert.equal(starsSummary(s,now).source,'acceptance_fixture_only');
});
test('Incompatible source or coverage never creates false daily growth',()=>{
  const s={};appendStarsReport(s,report('lifetime',1000,{observedAtUtc:'2026-12-10T06:00:00Z'}));appendStarsReport(s,report('month',100,{coverage:'month_to_date'}));
  let a=starsSummary(s,now);assert.equal(a.starsReceived,1000);assert.equal(a.starsToday,0);assert.equal(a.corrections.length,0);
  appendStarsReport(s,report('other_source',50,{source:'other_fixture',observedAtUtc:'2026-12-10T17:00:00Z'}));a=starsSummary(s,now);assert.equal(a.starsReceived,50);assert.equal(a.starsToday,null);assert.equal(a.corrections.length,0);
});
test('Explicit Facebook video overrides stale platform selector; per-balance evidence stays accurate',()=>{
  const s={publications:[{publicationId:'fb',platform:'facebook'}]};appendStarsReport(s,report('v',100,{publicationId:'fb',observedAtUtc:'2026-12-09T18:00:00Z'}));appendStarsReport(s,{reportId:'cash',kind:'payout_cumulative',cashCents:0,source:'fixture',coverage:'lifetime',publicationId:'fb',observedAtUtc:now});
  const a=starsSummary(s,now,{publicationId:'fb',platform:'instagram'});assert.equal(a.starsReceived,100);assert.equal(a.metricEvidence.total[0].observedAtUtc,'2026-12-09T18:00:00.000Z');assert.equal(a.metricEvidence.paidOut[0].observedAtUtc,'2026-12-10T18:00:00.000Z');
});

test('Provider period zero is preserved without inventing daily, lifetime or payout zero',()=>{
 const s={};appendStarsReport(s,{reportId:'native-december',kind:'earnings_period',cashCents:0,stars:0,periodStartDate:'2026-12-01',periodEndDate:'2026-12-10',source:'native_facebook_observed',reportingTimezone:'provider_unspecified',observedAtUtc:now});
 const a=starsSummary(s,now);assert.equal(a.periodEarnings.cashCents,0);assert.equal(a.periodEarnings.reportedStars,0);assert.equal(a.starsToday,null);assert.equal(a.starsReceived,null);assert.equal(a.starsPaidOutCents,null);assert.equal(a.periodEarnings.reportingTimezone,'provider_unspecified');
});
