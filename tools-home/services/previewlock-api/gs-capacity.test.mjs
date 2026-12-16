import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createCapacityMonitor,PERFORMANCE_RESERVE} from './gs-capacity.mjs';
import {createPerformanceViews} from './gs-performance-views.mjs';
import {PerformanceStore,emptyState} from './gs-performance-store.mjs';
const MiB=1048576;
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
function monitor(used=120*MiB,options={}){return createCapacityMonitor({probe:async()=>({processRssBytes:used,cgroupCurrentBytes:used,cgroupLimitBytes:512*MiB,cgroupLimitKnown:1,inactiveFileBytes:0}),gc:null,log:()=>{},...options});}
test('memory protection rejects a cold history load before any adapter effect',async()=>{
 const capacity=monitor(350*MiB);let reads=0,writes=0;const store=new PerformanceStore({read:async()=>{reads++;return {state:emptyState()};},write:async()=>{writes++;}},{capacity});
 await assert.rejects(store.read(),{status:503});await assert.rejects(store.update(()=>{}),{status:503});assert.equal(reads,0);assert.equal(writes,0);assert.equal((await capacity.status()).protection.deferrals,2);
});
test('bounded GC recovery resamples RSS and never substitutes free heap for headroom',async()=>{
 let used=350*MiB,gcs=0;const c=monitor(0,{probe:async()=>({processRssBytes:used,cgroupCurrentBytes:used,cgroupLimitBytes:512*MiB,cgroupLimitKnown:1,inactiveFileBytes:0}),gc:()=>{gcs++;used=180*MiB;}});
 assert.equal(await c.run('load',PERFORMANCE_RESERVE,async()=>42),42);assert.equal(gcs,1);assert.equal((await c.status()).protection.gcRecoveryCount,1);
 used=350*MiB;await assert.rejects(c.run('load',PERFORMANCE_RESERVE,async()=>{throw Error('not admitted');}),{status:503});assert.equal(gcs,1);
});
test('unknown cgroup accounting fails closed for heavy work and remains readable',async()=>{
 const c=monitor(0,{probe:async()=>({processRssBytes:80*MiB,cgroupCurrentBytes:null,cgroupLimitKnown:0})});await assert.rejects(c.run('load',1,async()=>42),{status:503});assert.equal((await c.status()).memory.level,'UNKNOWN');
});
test('one heavy lease includes projection serialization and bounded queue survives failures',async()=>{
 const c=monitor(),hold=deferred();let second=false;const first=c.run('first',1,async()=>{await hold.promise;return 1;}),next=c.run('second',1,async()=>{second=true;return 2;});await new Promise(setImmediate);assert.equal(second,false);hold.resolve();assert.deepEqual(await Promise.all([first,next]),[1,2]);await assert.rejects(c.run('bad',1,async()=>{throw Error('provider failure');}));assert.equal(await c.run('good',1,async()=>3),3);
});
test('sequential app polling reuses only the compact projection and authentic observation times',async()=>{
 let reads=0,at=Date.parse('2026-12-16T18:00:00Z');const state=emptyState();state.publications.push({publicationId:'p',publicationTitle:'Heading\n'+'caption '.repeat(1000),platform:'instagram'});const store=new PerformanceStore({read:async()=>{reads++;return {state:structuredClone(state),rev:'1'};}}),views=createPerformanceViews({store,clock:()=>at});
 const first=await views.read('widget');for(let i=0;i<8;i++){at+=30000;const result=await views.read('widget');assert.equal(result.observedAtUtc,first.observedAtUtc);assert.equal(result.readCache.generatedAtUtc,first.readCache.generatedAtUtc);assert.equal(result.publications[0].publicationTitle,'Heading');}
 assert.equal(reads,1);assert.ok(views.stats().bytes<10000);at+=61000;await views.read('widget');assert.equal(reads,2);
});
test('changed and uncertain writes invalidate projections while stale protected fallback keeps original time',async()=>{
 let at=Date.parse('2026-12-16T18:00:00Z'),stored=emptyState(),rev=1,pressure=false,unknown=false;const capacity=monitor(0,{probe:async()=>({processRssBytes:(pressure?350:120)*MiB,cgroupCurrentBytes:(pressure?350:120)*MiB,cgroupLimitBytes:512*MiB,cgroupLimitKnown:1,inactiveFileBytes:0})});
 const store=new PerformanceStore({read:async()=>({state:structuredClone(stored),rev}),write:async s=>{stored=structuredClone(s);rev++;if(unknown)throw Error('unknown upload outcome');return {persisted:true,rev};}},{capacity}),views=createPerformanceViews({store,capacity,clock:()=>at});
 const first=await views.read('health');await store.update(s=>{s.publications.push({publicationId:'new'});});at+=1000;assert.equal((await views.read('health')).publicationsCount,1);
 unknown=true;await assert.rejects(store.update(s=>{s.publications.push({publicationId:'unknown'});}));at+=1000;assert.equal((await views.read('health')).publicationsCount,2);
 pressure=true;at+=301000;const stale=await views.read('health');assert.equal(stale.readCache.stale,true);assert.notEqual(stale.readCache.generatedAtUtc,new Date(at).toISOString());assert.equal(stale.publicationsCount,2);assert.equal(first.publicationsCount,0);
});
test('simultaneous cache polls share one load and a late old-generation result cannot poison the cache',async()=>{
 const hold=deferred();let reads=0;const store={generation:0,inspect:async project=>{reads++;await hold.promise;return project(emptyState());}},views=createPerformanceViews({store});const a=views.read('health'),b=views.read('health');await new Promise(setImmediate);assert.equal(reads,1);store.generation++;hold.resolve();assert.equal((await a).readCache.stale,true);await b;assert.equal(views.stats().entries,0);await views.read('health');assert.equal(reads,2);
});
test('cache count/bytes and telemetry remain bounded across many filters and samples',async()=>{
 const store={generation:0,inspect:async fn=>fn(emptyState())},views=createPerformanceViews({store,maxEntries:3,maxBytes:5000});for(let i=0;i<25;i++)await views.read('widget',{publicationId:String(i)});assert.ok(views.stats().entries<=3);assert.ok(views.stats().bytes<=5000);const c=monitor();for(let i=0;i<150;i++)await c.sample();assert.equal((await c.status()).samples.length,120);
});
test('traffic accounting measures response bodies and excludes private query strings',async()=>{
 const c=monitor(),server=http.createServer((req,res)=>{c.track(req,res);res.write('abc');res.end('def');});await new Promise(r=>server.listen(0,'127.0.0.1',r));try{const r=await fetch(`http://127.0.0.1:${server.address().port}/api/gs-performance/widget?token=PRIVATE`);assert.equal(await r.text(),'abcdef');const s=await c.status();assert.equal(s.traffic[0].responseBytes,6);assert.equal(s.traffic[0].requests,1);assert.ok(!JSON.stringify(s).includes('PRIVATE'));}finally{await new Promise(r=>server.close(r));}
});
