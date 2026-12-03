import test from 'node:test';
import assert from 'node:assert/strict';
import {validateMediaInsert,validateMediaInsertOrigin,mediaInsertURL} from '../media-insert.mjs';
const origin=()=>({id:'media-insert-test-20261203',createdAt:'2026-12-03T16:00:00Z',sha256:'a'.repeat(64),seconds:1.16,frame:29,fps:25,origin:{tool:'Camera',toolId:'GS-TOOL-CAMLOCK',release:'V1.8',sourceName:'Source.mp4',sourceKind:'original'}});
test('specialist recipe retains editing decisions without account credentials or private playback links',()=>{
 const record={...origin(),checkpoint:{path:[{t:0,x:.2,z:1.3}],trim:{start:1,end:2},apiKey:'private',nested:{refreshToken:'private',url:'https://private/playback',name:'keep'}},origin:{...origin().origin,authorization:'private'}};
 const saved=validateMediaInsertOrigin(record);
 assert.deepEqual(saved.checkpoint,{path:[{t:0,x:.2,z:1.3}],trim:{start:1,end:2},nested:{name:'keep'}});
 assert.equal(saved.origin.authorization,undefined);assert.equal(saved.origin.sourceKind,'original');
 assert.equal(record.checkpoint.apiKey,'private','validation never mutates original checkpoint');
});
test('saved provenance preserves native frames and seconds independently',()=>{
 const saved=validateMediaInsertOrigin({...origin(),fps:24,frame:28,seconds:28/24});
 assert.equal(saved.frame,28);assert.equal(saved.seconds,28/24);assert.equal(saved.fps,24);
 for(const field of ['seconds','frame','fps'])assert.throws(()=>validateMediaInsertOrigin({...origin(),[field]:-1}));
});
test('staging refuses missing or mismatched actual media bytes',()=>{
 const valid={...origin(),schema:'GS-MediaInsert-1',name:'test.wav',size:2,blob:new Blob(['ok']),mime:'audio/wav'};
 assert.equal(validateMediaInsert(valid),valid);
 assert.throws(()=>validateMediaInsert({...valid,blob:undefined}));
 assert.throws(()=>validateMediaInsert({...valid,size:3}));
});
test('composition URLs contain only an opaque valid handoff reference',()=>{
 const target=new URL(mediaInsertURL(origin().id));
 assert.equal(target.searchParams.get('mediaInsert'),origin().id);
 assert.equal([...target.searchParams].length,1);
 assert.throws(()=>mediaInsertURL('../private?token=secret'));
});
