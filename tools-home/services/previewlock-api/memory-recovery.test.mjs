import test from 'node:test';
import assert from 'node:assert/strict';
import {createCommandStore,emptyLedger} from './gs-command.mjs';
import {PerformanceStore,emptyState} from './gs-performance-store.mjs';
const gate=()=>{let resolve;return {promise:new Promise(r=>resolve=r),resolve};};
const commandResponse=(ledger,rev)=>({ok:true,headers:new Headers({'dropbox-api-result':JSON.stringify({rev})}),json:async()=>structuredClone(ledger)});
await test('Command shares only overlapping reads and later reads remain fresh',async()=>{
 let n=0;const hold=gate();const s=createCommandStore(async()=>'test',async()=>{n++;await hold.promise;return commandResponse(emptyLedger(),'r'+n);});
 const pending=Array.from({length:8},()=>s.read());await new Promise(setImmediate);assert.equal(n,1);hold.resolve();await Promise.all(pending);await s.read();assert.equal(n,2);
});
await test('Command failed read settles all waiters and next read recovers',async()=>{
 let n=0;const hold=gate();const s=createCommandStore(async()=>'test',async()=>{n++;if(n===1){await hold.promise;throw Error('provider offline');}return commandResponse(emptyLedger(),'next');});
 const pending=Promise.allSettled(Array.from({length:4},()=>s.read()));await new Promise(setImmediate);hold.resolve();const out=await pending;assert.equal(n,1);assert.ok(out.every(x=>x.status==='rejected'));assert.equal((await s.read()).rev,'next');assert.equal(n,2);
});
await test('Command completed save does not let new reader join older blocked flight',async()=>{
 const hold=gate();let content=JSON.stringify(emptyLedger()),rev='old',downloads=0;const s=createCommandStore(async()=>'test',async(url,init)=>{
  const arg=JSON.parse(init.headers['dropbox-api-arg']||'{}');
  if(url.endsWith('/files/upload')){content=init.body;rev='new';return {ok:true,json:async()=>({rev,path_lower:'/grill sergeant/command center/ledger.json',size:Buffer.byteLength(content)})};}
  if(url.endsWith('/files/download')){
   if(arg.path==='rev:new')return {ok:true,text:async()=>content};
   const captured=content,r=rev;if(++downloads===1)await hold.promise;
   return {ok:true,headers:new Headers({'dropbox-api-result':JSON.stringify({rev:r})}),json:async()=>JSON.parse(captured)};
  }throw Error('unexpected url');
 });
 const before=s.read();await new Promise(setImmediate);const changed=emptyLedger();changed.events.push({id:'independent-save-visible',actor:'owner',input:{type:'message',text:'new'}});await s.save(changed,'old');
 const after=s.read();await new Promise(setImmediate);const sawNew=downloads===2;hold.resolve();const [a,b]=await Promise.all([before,after]);assert.equal(sawNew,true);assert.equal(a.rev,'old');assert.equal(b.rev,'new');assert.equal(b.ledger.events.length,1);
});
await test('Performance shares overlapping read loads and future loads are fresh',async()=>{
 let n=0;const hold=gate();const s=new PerformanceStore({read:async()=>{n++;await hold.promise;return {state:emptyState(),rev:'r'+n};}});
 const pending=Array.from({length:8},()=>s.read());await new Promise(setImmediate);assert.equal(n,1);hold.resolve();await Promise.all(pending);await s.read();assert.equal(n,2);
});
await test('Performance failed read resets the flight without changing write queue',async()=>{
 let n=0;const hold=gate();const s=new PerformanceStore({read:async()=>{n++;if(n===1){await hold.promise;throw Error('provider offline');}return {state:emptyState(),rev:'new'};}});
 const pending=Promise.allSettled(Array.from({length:4},()=>s.read()));await new Promise(setImmediate);hold.resolve();const out=await pending;assert.equal(n,1);assert.ok(out.every(x=>x.status==='rejected'));assert.equal((await s.read())._rev,'new');
});
await test('Performance writes have isolated fresh state; readers retain old snapshot',async()=>{
 let stored=emptyState(),rev=1;stored.settings.marker='old';const s=new PerformanceStore({read:async()=>({state:structuredClone(stored),rev:String(rev)}),write:async(state,expected)=>{assert.equal(expected,String(rev));stored=structuredClone(state);return {rev:String(++rev),persisted:true};}});
 const old=await s.read();const output=await s.update(d=>{d.settings.marker='new';return 'mutator-result';});assert.equal(old.settings.marker,'old');assert.equal(output.result,'mutator-result');assert.equal((await s.read()).settings.marker,'new');assert.equal(await s._mutex,undefined);
});
await test('Performance successful write invalidates older pending read for NEW callers',async()=>{
 const hold=gate();let stored=emptyState(),rev=1,reads=0;stored.settings.marker='old';const s=new PerformanceStore({read:async()=>{const state=structuredClone(stored),r=rev;if(++reads===1)await hold.promise;return {state,rev:String(r)};},write:async(state,expected)=>{assert.equal(expected,String(rev));stored=structuredClone(state);return {rev:String(++rev),persisted:true};}});
 const before=s.read();await new Promise(setImmediate);await s.update(d=>{d.settings.marker='new';});const after=s.read();await new Promise(setImmediate);const fresh=reads===3;hold.resolve();const [a,b]=await Promise.all([before,after]);assert.equal(fresh,true);assert.equal(a.settings.marker,'old');assert.equal(b.settings.marker,'new');assert.equal(b._rev,'2');
});
await test('Performance 409 retry reloads provider data and preserves concurrent writer',async()=>{
 let stored=emptyState(),rev=1,reads=0,writes=0;const s=new PerformanceStore({read:async()=>{reads++;return {state:structuredClone(stored),rev:String(rev)};},write:async(state,expected)=>{writes++;if(writes===1){stored.settings.peer='kept';rev++;throw Object.assign(Error('conflict'),{status:409});}assert.equal(expected,String(rev));stored=structuredClone(state);return {rev:String(++rev),persisted:true};}});
 const out=await s.update(d=>{d.settings.ours='kept';return 'result';});assert.equal(reads,2);assert.equal(out.result,'result');assert.equal(stored.settings.peer,'kept');assert.equal(stored.settings.ours,'kept');assert.equal(await s._mutex,undefined);
});

test('Facebook-only collection does not load a second unused full history',async()=>{
 const {runCollectionCycle}=await import('./gs-performance-collectors.mjs');
 let calls=0;const result=await runCollectionCycle({store:{read:async()=>{throw Error('unused history load');}},facebookSource:{collect:async()=>{calls++;return {source:'facebook_graph:fixture',status:'success'};}},facebookOnly:true});
 assert.equal(calls,1);assert.equal(result.results[0].status,'success');assert.deepEqual(result.newAlerts,[]);
});
