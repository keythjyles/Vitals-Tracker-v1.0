import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {emptyLedger,applyEvent} from './gs-command.mjs';
import {createGithubBoardBridge,applyGithubBoardRequest,HELPERS} from './gs-command-github.mjs';
import {StorageRuntimeError} from './storage-runtime.mjs';

const owner={kind:'owner'};
const rootId='GS-A0-20261206T182651299Z-XCSXGF7M';
function registered(id,workerType='chat',ref='fixture:'+id){
 let state=emptyLedger();
 state=applyEvent(state,{id:'fixture-register-'+id,type:'register',sessionId:id,role:'00',workerType,sessionRef:ref,label:'Storage fixture',provenance:'Fixture owner'},owner);
 return state;
}
function input(id,eventId='storage-bridge-request-0001',automationId){return {schema:'GS-Command-Request-1',operation:'storage',sessionId:id,...(automationId?{automationId}:{}),event:{id:eventId,type:'message',text:'Actual storage operation'},storage:{action:'plan',data:{}}};}
async function call(state,body,path,storageRuntime,authorization='fixture',actorId='251250579'){
 const bridge=createGithubBoardBridge(null,{store:{read:async()=>({ledger:state,rev:'r1'})},verify:async a=>{if(a!=='fixture')throw Error();return {actorId,commit:'b'.repeat(40)};},readSource:async()=>body,storageRuntime,getInstructions:async()=>''});
 const req=Readable.from([JSON.stringify({path,rev:'r1'})]);req.method='POST';req.headers={authorization};
 const res={writeHead(status){this.status=status;},end(value){this.data=JSON.parse(value);}};
 await bridge(req,res,new URL('https://fixture.test/api/gs-command/github'));return res;
}
test('storage bridge permits only exact registered implementation or bound scheduled storage actor',async()=>{
 let calls=0;const runtime={run:async()=>{calls++;return {persisted:true,eventId:'storage-bridge-request-0001',operation:'storage'};}};
 let state=registered(rootId),body=input(rootId),path='tools-home/tools/command-center/requests/chat/'+body.event.id+'.json';
 assert.equal((await call(state,body,path,runtime)).status,200);assert.equal(calls,1);
 const other='GS-A0-20261206T000000000Z-OTHER001';state=registered(other);body=input(other);
 assert.equal((await call(state,body,path,runtime)).status,403);assert.equal(calls,1);
 const scheduled='GS-A0-20261206T000000000Z-STORAGE1';state=registered(scheduled,'scheduled',HELPERS.storage.id);body=input(scheduled,undefined,HELPERS.storage.id);path='tools-home/tools/command-center/requests/storage/'+body.event.id+'.json';
 assert.equal((await call(state,body,path,runtime)).status,200);assert.equal(calls,2);
 assert.equal((await call(state,{...body,automationId:HELPERS.coordinator.id},path,runtime)).status,403);
 assert.equal((await call(state,body,path,runtime,'bad')).status,401);
 assert.equal((await call(state,body,path,runtime,'fixture','attacker')).status,403);assert.equal(calls,2);
 state.sessions[scheduled].status='RETIRED';assert.equal((await call(state,body,path,runtime)).status,403);assert.equal(calls,2);
});
test('storage request path and type cannot smuggle another operation or actor',async()=>{
 let calls=0;const runtime={run:async()=>{calls++;return {persisted:true};}};const state=registered(rootId),body=input(rootId),prefix='tools-home/tools/command-center/requests/';
 for(const path of [prefix+'command/'+body.event.id+'.json',prefix+'engineering/'+body.event.id+'.json',prefix+'chat/different-storage-event-001.json'])assert.equal((await call(state,body,path,runtime)).status,400);
 assert.equal((await call(state,{...body,event:{...body.event,type:'assign'}},prefix+'chat/'+body.event.id+'.json',runtime)).status,400);assert.equal(calls,0);
});
test('storage scheduled helper cannot enter production coordinator work',()=>{
 const id='GS-A0-20261206T000000000Z-STORAGE1',state=registered(id,'scheduled',HELPERS.storage.id),event={id:'storage-production-denied-0001',type:'production_checkpoint',supportOnly:true};
 assert.throws(()=>applyGithubBoardRequest(state,{schema:'GS-Command-Request-1',sessionId:id,automationId:HELPERS.storage.id,event},{actorId:'251250579',path:'tools-home/tools/command-center/requests/storage/'+event.id+'.json'}),/storage_support_only/);
});
test('project completion and finished production batch enqueue storage review in the same board save',()=>{
 let state=registered(rootId);
 state=applyEvent(state,{id:'storage-assignment-done-001',type:'assign',task:'GS-STORAGE-FIXTURE',ownerId:rootId,status:'DONE',reason:'Completed fixture'},owner);
 assert.equal(state.storageJobs.filter(j=>j.projectId==='GS-STORAGE-FIXTURE').length,1);
 state=applyEvent(state,{id:'storage-followup-message-001',type:'message',text:'A later update'},owner);
 assert.equal(state.storageJobs.filter(j=>j.projectId==='GS-STORAGE-FIXTURE').length,1);
});

test('storage failures preserve actionable safe status codes and suppress unexpected provider details',async()=>{
 const state=registered(rootId),body=input(rootId),path='tools-home/tools/command-center/requests/chat/'+body.event.id+'.json';
 const safe=await call(state,body,path,{run:async()=>{throw new StorageRuntimeError(409,'storage_asset_changed');}});
 assert.equal(safe.status,409);assert.equal(safe.data.error,'storage_asset_changed');
 const hidden=await call(state,body,path,{run:async()=>{throw Error('PRIVATE_PROVIDER_TOKEN');}});
 assert.equal(hidden.status,502);assert.equal(hidden.data.error,'github_board_unavailable');assert.ok(!JSON.stringify(hidden).includes('PRIVATE_PROVIDER_TOKEN'));
});
