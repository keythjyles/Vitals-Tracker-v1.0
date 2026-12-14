import test from 'node:test';
import assert from 'node:assert/strict';
import {createInstructionReader,INSTRUCTIONS_URL} from './gs-command-instructions.mjs';
test('canonical source is fixed, concurrent reads share one request and expired content refreshes',async()=>{
 let time=0,calls=0,body='Current owner instructions';
 const read=createInstructionReader({now:()=>time,fetchImpl:async(url,options)=>{assert.equal(url,INSTRUCTIONS_URL);assert.ok(options.signal);calls++;return {ok:true,text:async()=>body};},readBundled:async()=>'Bundled old copy'});
 const pair=await Promise.all([read(),read()]);assert.equal(calls,1);assert.equal(pair[0].state,'CANONICAL');
 assert.equal((await read()).state,'CANONICAL_CACHED');assert.equal(calls,1);
 time=60001;body='New owner instructions';assert.equal((await read()).text,body);assert.equal(calls,2);
});
test('refresh failure labels retained canonical evidence stale and cold fallback explicitly',async()=>{
 let fail=true,time=0;
 const read=createInstructionReader({now:()=>time,fetchImpl:async()=>{if(fail)throw Error('private error sentinel');return {ok:true,text:async()=>'Canonical saved text'};},readBundled:async()=>'Bundled text'});
 let r=await read();assert.equal(r.state,'BUNDLED_FALLBACK');assert.equal(r.observedAt,null);assert.equal(JSON.stringify(r).includes('private error sentinel'),false);
 fail=false;r=await read();assert.equal(r.state,'CANONICAL');const observed=r.observedAt;
 time=60001;fail=true;r=await read();assert.equal(r.state,'STALE_CANONICAL');assert.equal(r.text,'Canonical saved text');assert.equal(r.observedAt,observed);
});
test('invalid or unsuccessful canonical response never masquerades as current policy',async()=>{
 for(const response of [{ok:false,text:async()=>'error'},{ok:true,text:async()=>''},{ok:true,text:async()=>'x'.repeat(250001)}]){
  const read=createInstructionReader({fetchImpl:async()=>response,readBundled:async()=>'Verified bundled fallback'});
  assert.equal((await read()).state,'BUNDLED_FALLBACK');
 }
});
