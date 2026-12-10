import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createHash} from 'node:crypto';
import {emptyState,PerformanceStore,createMemoryAdapter,upsertPublication,appendMetricSnapshot} from './gs-performance-store.mjs';
import {computeResonanceProfile,validateResonanceInput,computeEngagementRates,computeFreshness,computeRollingVelocities,computeWatchTime} from './gs-performance-math.mjs';
import {widgetSummary,dailyDelta,midnightUtc} from './gs-performance-accounting.mjs';
import {ingestBatch,extractScreenshotMetrics} from './gs-performance-ingest.mjs';
import {createPerformanceExtra} from './gs-performance-extra.mjs';
import {createPerformanceRoute} from './gs-performance-route.mjs';
import {recordOrderAndFirstSaleAlert} from './gs-performance-collectors.mjs';
import {createEvidenceStorage} from './gs-performance-ingest.mjs';
const at='2026-12-10T17:00:00Z';
const pub=(s,id,platform='instagram')=>upsertPublication(s,{publicationId:id,platform,platformAccountId:'gs',nativePublicationId:id,publicationTitle:id});
const snap=(s,id,value,time='2026-12-10T17:00:00Z',scope='platform_native')=>appendMetricSnapshot(s,{publicationId:id,metricName:'views',metricValue:value,source:'test',observationTimestampUtc:time,metricScope:scope});
test('catalog excludes overlapping combined Meta and preserves missing rather than zero',()=>{
  const s=emptyState();pub(s,'ig');pub(s,'fb','facebook');pub(s,'combined');pub(s,'unknown');snap(s,'ig',100);snap(s,'fb',30);snap(s,'combined',130,at,'cross_post_combined');
  const a=widgetSummary(s,at);assert.equal(a.totalCatalogViews,130);assert.equal(a.coverage.excluded.length,2);assert.equal(a.vpm,null);assert.equal(a.todayViews,null);assert.equal(a.followersToday,null);assert.equal(a.viewsPerSecond,null);
  assert.equal(widgetSummary(emptyState(),at).totalCatalogViews,null);
  assert.equal(widgetSummary(s,at,{platform:'youtube',publicationId:'ig'}).totalCatalogViews,100);
});
test('Central exact-midnight, partial baseline, true observed zero, summer and DST boundaries',()=>{
  assert.equal(midnightUtc(at),'2026-12-10T06:00:00.000Z');assert.equal(midnightUtc('2026-07-10T17:00:00Z'),'2026-07-10T05:00:00.000Z');
  assert.equal(midnightUtc('2026-11-01T17:00:00Z'),'2026-11-01T05:00:00.000Z');assert.equal(midnightUtc('2026-03-08T17:00:00Z'),'2026-03-08T06:00:00.000Z');
  let d=dailyDelta([{observationTimestampUtc:'2026-12-10T06:00:00Z',metricValue:100},{observationTimestampUtc:at,metricValue:130}],at);assert.equal(d.increase,30);assert.equal(d.baseline,'midnight');
  d=dailyDelta([{observationTimestampUtc:'2026-12-10T10:00:00Z',metricValue:100},{observationTimestampUtc:at,metricValue:100}],at);assert.equal(d.increase,0);assert.equal(d.baseline,'partial');
  assert.equal(dailyDelta([{observationTimestampUtc:at,metricValue:0}],at).increase,null);
});
test('null engagement and missing watch time remain unavailable; old reports stale; sparse windows not mislabeled',()=>{
  assert.equal(computeEngagementRates({views:100,likes:null}).likesPerView,null);assert.equal(computeEngagementRates({views:100,likes:null}).interactionsPerView,null);
  assert.equal(computeWatchTime({views:null}).watchHours,null);
  assert.equal(computeFreshness({lastObservationUtc:'2026-12-10T16:59:00Z',providerTimestampUtc:'2026-12-09T17:00:00Z',nowIso:at}).status,'stale');
  const points=[{metricName:'views',metricScope:'platform_native',metricValue:1,observationTimestampUtc:'2026-12-01T17:00:00Z'},{metricName:'views',metricScope:'platform_native',metricValue:2,observationTimestampUtc:at}];assert.equal(computeRollingVelocities(points,'platform_native')['5'],null);
});
test('partial likes denominator and modelled conditional Ovation / Fan anchor formulas are distinct',()=>{
  const input={bins:[{startSec:42,endSec:43,retentionPct:21.26,likeShare:0.047,likeCount:0.047*169},{startSec:57,endSec:58,retentionPct:14.57,likeShare:0.038,likeCount:0.038*169}],totalViews:1584,sampleSize:1584,totalLikes:169,durationSeconds:61};
  const relative=computeResonanceProfile(input);assert.equal(relative.ovationScale,'relative_like_share_index');assert.equal(relative.bins[0].conditionalResponsePct,null);
  const actual=computeResonanceProfile({...input,cohortCompatible:true});assert.ok(Math.abs(actual.bins[0].conditionalResponsePct-2.35866425)<1e-6);assert.ok(Math.abs(actual.bins[1].fanScore-2.60016311)<1e-6);assert.equal(actual.bins[1].elapsedWatchSeconds,57);
  assert.equal(actual.conditionalResponseStatus,'modelled_estimate');assert.equal(actual.conditionalResponseIsVerified,false);assert.ok(actual.bins[0].confidenceFlags.includes('modelled_estimate'));
  const partial=computeResonanceProfile({bins:[{startSec:0,endSec:1,retentionPct:50,likeCount:10}],totalLikes:100,totalViews:1000,durationSeconds:60});assert.equal(partial.bins[0].likeSharePct,10);assert.equal(partial.bins[0].resonanceIndex,0.2);assert.equal(partial.likesCoverage,0.1);
});
test('cohort compatibility alone cannot assert verified native response counts',()=>{
 const input={bins:[{startSec:42,endSec:43,retentionPct:20,likeCount:5}],totalViews:1000,totalLikes:20,durationSeconds:61,cohortCompatible:true};
 const declared=computeResonanceProfile(input);assert.equal(declared.conditionalResponseStatus,'declared_estimate');assert.equal(declared.conditionalResponseIsVerified,false);assert.ok(declared.bins[0].lowConfidence);
 assert.throws(()=>validateResonanceInput({...input,cohortStatus:'verified'}),/matched_native_cohort_provenance_required/);
 const cohortEvidence={kind:'native_matched_counts',sourceReference:'isolated-test-fixture-not-live-native-proof',observedAtUtc:at};
 const verified=computeResonanceProfile({...input,cohortStatus:'verified',cohortEvidence});assert.equal(verified.conditionalResponseIsVerified,true);assert.equal(verified.bins[0].conditionalResponsePct,2.5);
 const modelled=computeResonanceProfile({...input,cohortStatus:'verified',cohortEvidence,bins:[{...input.bins[0],likeCount:5.5}]});assert.equal(modelled.conditionalResponseStatus,'modelled_estimate');assert.equal(modelled.conditionalResponseIsVerified,false);
 for(const p of [declared,verified,modelled])assert.ok(Math.abs(p.bins[0].fanScore-p.bins[0].ovationValue*42/61)<0.000001);
});
test('incompatible cohort counts remain raw and never become a percentage above100',()=>{
 const bins=[{startSec:42,endSec:43,retentionPct:1,likeCount:20}],input={bins,totalViews:1000,totalLikes:100,durationSeconds:61,cohortCompatible:true,cohortStatus:'verified',cohortEvidence:{kind:'native_matched_counts',sourceReference:'contradictory-fixture-not-live',observedAtUtc:at}};
 const p=computeResonanceProfile(input);assert.equal(p.conditionalResponseStatus,'inconsistent_counts');assert.equal(p.conditionalResponseIsVerified,false);assert.equal(p.bins[0].conditionalResponsePct,null);assert.equal(p.bins[0].fanScore,null);assert.ok(p.bins[0].confidenceFlags.includes('incompatible_cohort_counts'));assert.equal(p.bins[0].resonanceIndex,20);assert.deepEqual(p.rawBins,bins);
 const exceedsTotal=computeResonanceProfile({...input,totalLikes:10,bins:[{...bins[0],retentionPct:50}]});assert.equal(exceedsTotal.bins[0].ovationValue,null);assert.ok(exceedsTotal.bins[0].confidenceFlags.includes('incompatible_cohort_counts'));
 const zeroTotal=computeResonanceProfile({...input,totalLikes:0,bins:[{...bins[0],retentionPct:50}]});assert.equal(zeroTotal.conditionalResponseIsVerified,false);assert.equal(zeroTotal.bins[0].conditionalResponsePct,null);
 for(const key of ['totalLikes','totalViews','sampleSize'])assert.throws(()=>validateResonanceInput({...input,[key]:-1}),/invalid_resonance_counts/);
 const relative=computeResonanceProfile({...input,cohortCompatible:false});assert.equal(relative.bins[0].resonanceIndex,20);assert.ok(relative.bins[0].fanScore>1);
});
test('tiny retention and gaps never generate artificial spikes; smoothing retains raw source',()=>{
  const bins=[{startSec:0,endSec:1,retentionPct:50,likeCount:10},{startSec:1,endSec:2,retentionPct:null,likeCount:20},{startSec:2,endSec:3,retentionPct:0.001,likeCount:5}];
  for(const w of [0,3,7,11]){const x=computeResonanceProfile({bins,totalLikes:100,totalViews:1000,durationSeconds:60,smoothingSeconds:w});assert.equal(x.bins[1].ovationValue,null);assert.equal(x.bins[2].fanScore,null);assert.deepEqual(x.rawBins,bins);}
});
test('connected-provider batch ingestion deduplicates images/source batches and preserves null fields',()=>{
  const s=emptyState(),b={schema:'GS-Performance-Observation-Batch-2',source:'metricool_mcp',observedAtUtc:at,publications:[{platform:'tiktok',metricScope:'platform_native',nativePublicationId:'123',platformAccountId:'gs',metrics:{views:100,likes:null,saves:0}}]};
  assert.equal(ingestBatch(s,b).inserted,2);assert.equal(ingestBatch(s,b).duplicate,true);assert.equal(s.metricSnapshots.length,2);assert.equal(s.metricSnapshots.find(x=>x.metricName==='likes'),undefined);assert.equal(s.metricSnapshots[0].providerReportingTimestampUtc,null);
  const x=extractScreenshotMetrics('Reel insights\nViews 83,584\nLikes 169\nComments 15\nShares 42');assert.equal(x.metrics.views,83584);assert.equal(x.metrics.likes,169);
  assert.ok(extractScreenshotMetrics('Views 100\nViews 200').ambiguous.includes('views'));
});
test('pending orders remain unconfirmed and missing costs unknown; fulfillment revision records one sale',()=>{
  const s=emptyState();let r=recordOrderAndFirstSaleAlert(s,{externalOrderId:'order1',revenueCents:2000,confirmedSale:false,fulfillmentStatus:'pending'});assert.equal(r.firstSaleAlertInserted,false);assert.equal(r.order.estimatedProfitCents,null);
  r=recordOrderAndFirstSaleAlert(s,{externalOrderId:'order1',confirmedSale:true,fulfillmentStatus:'fulfilled'});assert.equal(r.firstSaleAlertInserted,true);assert.equal(s.orders.length,1);assert.equal(s.orders[0].confirmedSale,true);assert.equal(s.orders[0].revenueCents,2000);
  r=recordOrderAndFirstSaleAlert(s,{externalOrderId:'order1',confirmedSale:true,fulfillmentStatus:'fulfilled'});assert.equal(r.firstSaleAlertInserted,false);
  recordOrderAndFirstSaleAlert(s,{externalOrderId:'order1',refundStatus:'refunded'});assert.equal(s.orders[0].refundStatus,'refunded');
});
test('inbox continues beyond100 processed files and ingests the next actual batch',async()=>{
  const files=Array.from({length:100},(_,i)=>({'.tag':'file',id:'id:'+i,rev:'1',size:100,name:i+'.json'}));let continuation=false;
  const e=createEvidenceStorage(async()=>'fixture',async(url)=>{
    if(url.endsWith('/list_folder'))return Response.json({entries:files,has_more:true,cursor:'next'});
    if(url.endsWith('/list_folder/continue')){continuation=true;return Response.json({entries:[{'.tag':'file',id:'id:101',rev:'2',size:100,name:'101.json'}],has_more:false});}
    return Response.json({schema:'GS-Performance-Observation-Batch-2',publications:[],observedAtUtc:at});
  });const batches=await e.readInbox(files.map(f=>f.id+':'+f.rev));assert.equal(continuation,true);assert.equal(batches.length,1);assert.equal(batches[0].id,'id:101');
});
test('real HTTP pair/exchange read token is one-use, cannot mutate, cannot bypass owner auth; screenshot duplicate retained',async()=>{
  const state=emptyState();pub(state,'ig');snap(state,'ig',100);
  const store=new PerformanceStore(createMemoryAdapter(state)),authenticate=req=>req.headers.authorization==='Bearer owner'?{kind:'owner'}:req.headers.authorization==='Bearer worker'?{kind:'worker',scopes:['command.read']}:null;
  const extra=createPerformanceExtra({store,authenticate,evidence:{save:async(hash,bytes)=>({sha256:hash,bytes:bytes.length,path:'private-test'})},env:{GS_COMMAND_SESSION_KEY:'isolated-fixture-test-secret'},now:()=>at});
  const original=createPerformanceRoute({store,authenticate,now:()=>at});
  const server=http.createServer(async(req,res)=>{const url=new URL(req.url,'http://localhost');if(await extra(req,res,url))return;if(await original(req,res,url))return;res.writeHead(404).end();});await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port;
  const post=(p,b,token='owner')=>fetch(base+p,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(b)});
  try{
    assert.equal((await post('/api/gs-performance/manual-observations',{publicationId:'ig',views:999,observationTimestampUtc:at},'worker')).status,403);
    const verifier='v'.repeat(43),challenge=createHash('sha256').update(verifier).digest('base64url');
    const p=await post('/api/gs-performance/widget/pair',{challenge,state:'s'.repeat(24)});assert.equal(p.status,201);const pair=await p.json();
    assert.equal((await post('/api/gs-performance/widget/exchange',{code:pair.code,verifier:'x'.repeat(43)},'')).status,403);
    const r=await post('/api/gs-performance/widget/exchange',{code:pair.code,verifier},'');assert.equal(r.status,201);const token=(await r.json()).token;
    assert.equal((await fetch(base+'/api/gs-performance/widget',{headers:{authorization:'Bearer '+token}})).status,200);
    assert.equal((await fetch(base+'/api/gs-performance/summary',{headers:{authorization:'Bearer '+token}})).status,401);
    assert.equal((await post('/api/gs-performance/settings',{autoCollect:false},token)).status,403);
    assert.equal((await post('/api/gs-performance/widget/exchange',{code:pair.code,verifier},'')).status,403);
    const image=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),Buffer.alloc(50)]).toString('base64'),b={imageDataUrl:'data:image/png;base64,'+image,publicationId:'ig',metricScope:'platform_native',confirmIdentity:true,ocrText:'Views 100\nLikes 10',ocrConfidence:98};
    const shot=await (await post('/api/gs-performance/screenshots',b)).json();assert.equal(shot.receipt.status,'ingested');
    const heldImage=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),Buffer.alloc(51)]).toString('base64');
    const held=await (await post('/api/gs-performance/screenshots',{...b,imageDataUrl:'data:image/png;base64,'+heldImage,publicationId:'',confirmIdentity:false})).json();
    assert.equal(held.receipt.status,'needs_review');
    const resolved=await (await post('/api/gs-performance/screenshots/'+held.receipt.sha256+'/resolve',{publicationId:'ig',metricScope:'platform_native',confirmIdentity:true})).json();assert.equal(resolved.receipt.status,'ingested');
    const repeat=await (await post('/api/gs-performance/screenshots',b)).json();assert.equal(repeat.duplicate,true);assert.equal((await store.read()).screenshots.length,2);
    const summary=await (await fetch(base+'/api/gs-performance/summary',{headers:{authorization:'Bearer owner'}})).json();assert.equal(summary.totalCatalogViews,100);
  }finally{await new Promise(r=>server.close(r));}
});

test('Verified first-import release mapping survives repeated provider refresh without invented observations',()=>{
 const s=emptyState();const b={schema:'GS-Performance-Observation-Batch-2',source:'publishing_registry_metadata',observedAtUtc:'2026-12-10T18:00:00Z',publications:[{platform:'facebook',platformAccountId:'fb',nativePublicationId:'known',metricScope:'facebook_specific',productionId:'verified-cut-a',versionLabel:'Cut A',designation:'primary',manualProductionOverride:true,manualVersionOverride:true,manualDesignationOverride:true,metrics:{}}]};
 ingestBatch(s,b);for(const time of ['18:01:00','18:02:00'])ingestBatch(s,{...b,source:'metricool_mcp',observedAtUtc:'2026-12-10T'+time+'Z',publications:[{...b.publications[0],productionId:'generic-provider',versionLabel:'Unmapped',designation:'unclassified',manualProductionOverride:false,manualVersionOverride:false,manualDesignationOverride:false}]});
 assert.equal(s.publications[0].productionId,'verified-cut-a');assert.equal(s.publications[0].versionLabel,'Cut A');assert.equal(s.publications[0].designation,'primary');assert.equal(s.metricSnapshots.length,0);
 ingestBatch(s,{...b,source:'publishing_registry_metadata',observedAtUtc:'2026-12-10T18:03:00Z'});assert.equal(s.accounts[0].connectionStatus,'connected');assert.equal(s.accounts[0].sourceProvider,'metricool_mcp');
});

test('Newer authorized fallback observations supersede old native history without stitching sources',()=>{
 const s=emptyState();ingestBatch(s,{schema:'GS-Performance-Observation-Batch-2',source:'youtube_data_api_v3',observedAtUtc:'2026-12-09T18:00:00Z',publications:[{platform:'youtube',platformAccountId:'yt',nativePublicationId:'known',metricScope:'platform_native',metrics:{views:100}}]});
 for(const [at,views] of [['2026-12-10T17:00:00Z',120],['2026-12-10T18:00:00Z',180]])ingestBatch(s,{schema:'GS-Performance-Observation-Batch-2',source:'metricool_mcp',observedAtUtc:at,publications:[{platform:'youtube',platformAccountId:'yt',nativePublicationId:'known',metricScope:'platform_native',metrics:{views}}]});
 const a=widgetSummary(s,'2026-12-10T18:00:00Z');assert.equal(a.totalCatalogViews,180);assert.equal(a.vpm,1);assert.equal(a.items[0].source,'metricool_mcp');assert.match(a.sourceLabel,/Delayed provider counters/);
});
