import test from 'node:test';
import assert from 'node:assert/strict';
import {principal,applyEvent,emptyLedger} from './gs-command.mjs';
const id='GS-A3-20261130T160000000Z-ABCDEFGH';
const reg={id:'fixture-register-001',type:'register',role:'03',agentId:id};
test('auth fails closed and rejects ambiguous worker keys',()=>{
 assert.equal(principal('Bearer x',{}),null);
 assert.equal(principal('Bearer x',{GS_COMMAND_WORKER_03_TOKEN:'x'}),'03');
 assert.equal(principal('Bearer x',{GS_COMMAND_WORKER_03_TOKEN:'x',GS_COMMAND_WORKER_04_TOKEN:'x'}),null);
});
test('identity immutable and scoped',()=>{
 assert.throws(()=>applyEvent(emptyLedger(),reg,'04'));
 const s=applyEvent(emptyLedger(),reg,'03');
 assert.equal(s.agents['03'].id,id);
 assert.equal(applyEvent(s,reg,'03'),s);
 assert.throws(()=>applyEvent(s,{...reg,id:'fixture-register-002',agentId:id.replace('ABCDEFGH','ABCDEFGI')},'03'));
});
test('only owner assigns and only assigned worker checks in',()=>{
 let s=applyEvent(emptyLedger(),reg,'03');
 const a={id:'fixture-assignment-01',type:'assign',role:'03',task:'GS-003'};
 assert.throws(()=>applyEvent(s,a,'03'));
 s=applyEvent(s,a,'owner');
 const c={id:'fixture-checkin-0001',type:'checkin',task:'GS-003',status:'PAUSED',text:'Synthetic checkpoint'};
 assert.throws(()=>applyEvent(s,{...c,task:'GS-004'},'03'));
 s=applyEvent(s,c,'03');
 assert.equal(s.agents['03'].status,'PAUSED');
 assert.equal(s.events.length,3);
});
