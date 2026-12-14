import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import {verifyCommandGithubIdentity,AI_AUDIENCE,REPOSITORY} from './gs-command-github-identity.mjs';
import {HELPERS,REQUEST_ROOT,publicBoard,loadInitialImport,applyGithubBoardRequest,createGithubBoardBridge} from './gs-command-github.mjs';
import {emptyLedger,CommandError} from './gs-command.mjs';
const keys=generateKeyPairSync('rsa',{modulusLength:2048});
const jwk={...keys.publicKey.export({format:'jwk'}),kid:'fixture-key',alg:'RS256',use:'sig'};
const now=1800000000;
test('public instruction identity binds effective served bytes rather than stored historical instructions',()=>{
 const s=emptyLedger();s.instructions='Old instructions';
 const view=publicBoard(s,'fixture','Current — instructions');
 assert.equal(view.instructionPolicy.sha256,createHash('sha256').update(view.instructions).digest('hex'));
 assert.equal(view.instructionPolicy.bytes,Buffer.byteLength(view.instructions));
 assert.notEqual(publicBoard(s,'fixture','Changed').instructionPolicy.sha256,view.instructionPolicy.sha256);
 assert.equal(s.instructions,'Old instructions');
});
const claims=()=>({iss:'https://token.actions.githubusercontent.com',aud:AI_AUDIENCE,sub:'repo:'+REPOSITORY+':ref:refs/heads/main',
 repository:REPOSITORY,repository_id:'1122008805',repository_owner_id:'251250579',actor_id:'251250579',ref:'refs/heads/main',
 event_name:'push',workflow_ref:REPOSITORY+'/.github/workflows/gs-command.yml@refs/heads/main',runner_environment:'github-hosted',
 exp:now+300,iat:now,nbf:now-5,sha:'b'.repeat(40),workflow_sha:'b'.repeat(40),run_id:'123',jti:'fixture-jti'});
function token(payload=claims(),header={alg:'RS256',typ:'JWT',kid:'fixture-key'}){
 const a=Buffer.from(JSON.stringify(header)).toString('base64url'),b=Buffer.from(JSON.stringify(payload)).toString('base64url');
 return 'Bearer '+a+'.'+b+'.'+sign('RSA-SHA256',Buffer.from(a+'.'+b),keys.privateKey).toString('base64url');
}
test('GitHub workload identity verifies issuer signature audience immutable repo and approved push workflow',async()=>{
 const verify=authorization=>verifyCommandGithubIdentity(authorization,{getKeys:async()=>[jwk],now});
 assert.equal((await verify(token())).actorId,'251250579');
 const branch={...claims(),ref:'refs/heads/gs-command-center-r1',sub:'repo:keythjyles@251250579/Vitals-Tracker-v1.0@1122008805:ref:refs/heads/gs-command-center-r1',
 workflow_ref:REPOSITORY+'/.github/workflows/gs-command.yml@refs/heads/gs-command-center-r1'};
 assert.equal((await verify(token(branch))).ref,branch.ref);
 for(const patch of [{aud:'other'},{repository_id:'other'},{repository_owner_id:'other'},{event_name:'pull_request'},{ref:'refs/pull/1/merge'},
  {runner_environment:'self-hosted'},{workflow_ref:'other/workflow'},{workflow_sha:'a'.repeat(40)},{exp:now-1},{iat:now-601},{nbf:now+100},{sub:'repo:attacker/fork:ref:refs/heads/main'}])
  await assert.rejects(()=>verify(token({...claims(),...patch})),/Unauthorized/);
 await assert.rejects(()=>verify(token(claims(),{alg:'none',typ:'JWT',kid:'fixture-key'})),/Unauthorized/);
 await assert.rejects(()=>verify(token().slice(0,-8)+'forgedxx'),/Unauthorized/);
});
const source=(slug,id)=>({actorId:'251250579',commit:'b'.repeat(40),runId:'123',path:REQUEST_ROOT+slug+'/'+id+'.json'});
const request=(event,sessionId,automationId)=>({schema:'GS-Command-Request-1',sessionId,...(automationId?{automationId}:{}),event});
const helperId=i=>'GS-A'+i+'-20261201T000000000Z-TEST000'+i;
function register(state,slug,i){
 const h=HELPERS[slug],id=helperId(i),event={id:'register-fixture-'+slug,type:'register',sessionId:id,role:h.role,workerType:'scheduled',sessionRef:h.id,label:'Fixture '+slug};
 return {id,state:applyGithubBoardRequest(state,request(event,id,h.id),source(slug,event.id)).next};
}
test('source import preserves every observed identity and original block with idempotence',async()=>{
 const initial=await loadInitialImport();
 const state=applyGithubBoardRequest(emptyLedger(),{schema:'GS-Command-Request-1',operation:'initialize'},source('command','initialize-fixture-001'),initial).next;
 assert.equal(Object.keys(state.sessions).length,13);
 assert.equal(state.events.length,initial.snapshot.content.blocks.length);
 assert.deepEqual(state.imports[0].snapshot,initial.snapshot);
 assert.equal(state.sessions['GS-A0-20261201T093044453Z-Z2IL7GL3'].workerType,'implementation');
 assert.ok(Object.values(state.tasks).every(t=>t.ownerId!=='GS-A0-20261201T093044453Z-Z2IL7GL3'));
 assert.equal(applyGithubBoardRequest(state,{schema:'GS-Command-Request-1',operation:'initialize'},source('command','initialize-fixture-001'),initial).next,state);
 assert.throws(()=>applyGithubBoardRequest(emptyLedger(),{schema:'GS-Command-Request-1',operation:'initialize'},{...source('command','initialize-fixture-001'),actorId:'other'},initial),/github_owner_required/);
});
test('scheduled transport binds automation immutable identity and support-only operations',()=>{
 const h=HELPERS.pighead,r=register(emptyLedger(),'pighead',1),state=r.state;
 const event={id:'checkin-fixture-pighead',type:'checkin',status:'PAUSED',text:'Actual fixture saved report',nextAction:'Wait for next scheduled run',task:'GS-001',supportOnly:true};
 const input=request(event,r.id,h.id),next=applyGithubBoardRequest(state,input,source('pighead',event.id)).next;
 assert.equal(next.sessions[r.id].status,'PAUSED');
 assert.equal(next.events.at(-1).receipt.automationId,h.id);
 assert.equal(applyGithubBoardRequest(next,input,source('pighead',event.id)).next,next);
 assert.throws(()=>applyGithubBoardRequest(state,{...input,automationId:HELPERS.turkey.id},source('pighead',event.id)),/automation_mismatch/);
 assert.throws(()=>applyGithubBoardRequest(state,request({...event,type:'assign'},r.id,h.id),source('pighead',event.id)),/support_only_worker/);
 assert.throws(()=>applyGithubBoardRequest(state,request({...event,type:'mail_send'},r.id,h.id),source('pighead',event.id)),/invalid_board_request/);
 assert.throws(()=>applyGithubBoardRequest(state,request({...event,supportOnly:false},r.id,h.id),source('pighead',event.id)),/support_only_worker/);
 assert.throws(()=>applyGithubBoardRequest(state,input,source('pighead','different-event-001')),/event_path_mismatch/);
 assert.throws(()=>applyGithubBoardRequest(state,request({id:'register-other-001',type:'register',sessionId:r.id,role:'00',workerType:'chat',sessionRef:'other',label:'Other'},r.id,h.id),source('pighead','register-other-001')),/identity_mismatch/);
 assert.deepEqual(state.tasks,{});
});
test('public board omits mail grants private messages source snapshots and unrelated account records',()=>{
 const state=emptyLedger();
 state.mail.secret={mail:{role:'00'},raw:'PRIVATE_MAIL_BODY',token:'PRIVATE_TOKEN'};
 state.imports.push({snapshot:{content:{blocks:[{id:'unrelated',markdown:'PRIVATE_SOURCE'}]}},secret:'PRIVATE_SOURCE'});
 state.events.push({id:'private-message-0001',actor:'owner',at:'2026-01-01',input:{type:'message',privateTo:'someone',text:'PRIVATE_MESSAGE'}});
 const text=JSON.stringify(publicBoard(state,'r1','Public guide'));
 for(const secret of ['PRIVATE_MAIL_BODY','PRIVATE_TOKEN','PRIVATE_SOURCE','PRIVATE_MESSAGE'])assert.ok(!text.includes(secret));
 assert.equal(JSON.parse(text).instructions,'Public guide');
});
test('cutover requires a persisted scheduled check-in from every existing helper',async()=>{
 const initial=await loadInitialImport(),admin={schema:'GS-Command-Request-1',operation:'finalize'};
 let state=applyGithubBoardRequest(emptyLedger(),{schema:'GS-Command-Request-1',operation:'initialize'},source('command','initialize-fixture-001'),initial).next;
 assert.throws(()=>applyGithubBoardRequest(state,admin,source('command','finalize-fixture-0001')),/helper_acceptance_incomplete/);
 let i=0;
 for(const slug of Object.keys(HELPERS)){
  const r=register(state,slug,i++);state=r.state;
  const event={id:'acceptance-checkin-'+slug,type:'checkin',status:'PAUSED',text:'Actual fixture support checkpoint',nextAction:'Next run'};
  state=applyGithubBoardRequest(state,request(event,r.id,HELPERS[slug].id),source(slug,event.id)).next;
 }
 const final=applyGithubBoardRequest(state,admin,source('command','finalize-fixture-0001')).next;
 assert.equal(final.authority.state,'COMMAND');
 assert.equal(Object.keys(final.sessions).length,13+Object.keys(HELPERS).length);
 assert.equal(applyGithubBoardRequest(final,admin,source('command','finalize-fixture-0001')).next,final);
 assert.throws(()=>applyGithubBoardRequest(final,{schema:'GS-Command-Request-1',operation:'delete'},source('command','delete-fixture-00001')),/invalid_migration_operation/);
});
test('HTTP bridge requires GitHub identity current revision and verified storage save',async()=>{
 let state=emptyLedger(),writes=0,rev=null;
 const slug='coordinator',h=HELPERS[slug],id=helperId(0),event={id:'register-http-fixture',type:'register',sessionId:id,role:h.role,workerType:'scheduled',sessionRef:h.id,label:'HTTP fixture'};
 const input=request(event,id,h.id),path=source(slug,event.id).path;
 const store={read:async()=>({ledger:structuredClone(state),rev}),save:async(next,expected)=>{writes++;assert.equal(expected,rev);state=next;return rev='saved-r1';}};
 const route=createGithubBoardBridge(null,{store,verify:async header=>{if(header!=='fixture')throw Error();return source(slug,event.id);},readSource:async()=>input,getInstructions:async()=>''});
 async function run(auth,body,pathname='/api/gs-command/github',method='POST'){
  const req=Readable.from([JSON.stringify(body)]);req.method=method;req.headers=auth?{authorization:auth}:{};
  const res={writeHead(status){this.status=status;},end(value){this.data=JSON.parse(value);}};
  await route(req,res,new URL('https://fixture.test'+pathname));return res;
 }
 assert.equal((await run(null,{path,rev:null})).status,401);assert.equal(writes,0);
 assert.equal((await run('fixture',{path,rev:'stale'})).status,409);assert.equal(writes,0);
 const saved=await run('fixture',{path,rev:null});assert.equal(saved.status,200);assert.equal(saved.data.persisted,true);assert.equal(writes,1);
 const again=await run('fixture',{path,rev:null});assert.equal(again.data.idempotent,true);assert.equal(writes,1);
 assert.equal((await run(null,{},'/api/gs-command/public','GET')).status,200);
 assert.equal((await run(null,{},'/api/gs-command/public','POST')).status,405);
 const failed=createGithubBoardBridge(null,{store:{read:store.read,save:async()=>{throw Error('do not disclose this provider detail');}},verify:async()=>source(slug,event.id),readSource:async()=>request({...event,id:'register-http-another',sessionId:helperId(5),sessionRef:h.id},helperId(5),h.id)});
 // A source/identity conflict fails before any misleading successful receipt.
 const req=Readable.from([JSON.stringify({path,rev})]);req.method='POST';req.headers={authorization:'fixture'};
 const res={writeHead(s){this.status=s;},end(v){this.data=JSON.parse(v);}};
 await failed(req,res,new URL('https://fixture.test/api/gs-command/github'));assert.notEqual(res.data.persisted,true);
});

test('GitHub read requests return only the public projection and cannot smuggle a mutation',async()=>{
 const state=emptyLedger();state.mail.secret={raw:'DO_NOT_PUBLISH'};
 let writes=0,source={schema:'GS-Command-Request-1',operation:'read',automationId:HELPERS.analytics.id};
 const path=REQUEST_ROOT+'analytics/read-http-fixture-001.json';
 const route=createGithubBoardBridge(null,{store:{read:async()=>({ledger:state,rev:'r1'}),save:async()=>{writes++;}},verify:async()=>({actorId:'251250579',commit:'b'.repeat(40),runId:'123'}),readSource:async()=>source,getInstructions:async()=>'Read guide'});
 async function run(){
  const req=Readable.from([JSON.stringify({path})]);req.method='POST';req.headers={authorization:'fixture'};
  const res={writeHead(s){this.status=s;},end(s){this.text=s;this.data=JSON.parse(s);}};
  await route(req,res,new URL('https://fixture.test/api/gs-command/github'));return res;
 }
 const good=await run();assert.equal(good.status,200);assert.equal(good.data.boardSnapshot.rev,'r1');assert.ok(!good.text.includes('DO_NOT_PUBLISH'));assert.equal(writes,0);
 source={...source,event:{type:'message',text:'not allowed in a read'}};assert.equal((await run()).status,403);assert.equal(writes,0);
 source={schema:'GS-Command-Request-1',operation:'read',automationId:HELPERS.pighead.id};assert.equal((await run()).status,403);
});

test('owner-attested command management lets registered GS 00 coordinate without granting helpers manager scope',async()=>{
 const initial=await loadInitialImport();
 const state=applyGithubBoardRequest(emptyLedger(),{schema:'GS-Command-Request-1',operation:'initialize'},source('command','initialize-fixture-001'),initial).next;
 const operator='GS-A0-20261201T093044453Z-Z2IL7GL3';
 const event={id:'operator-assign-fixture-001',type:'assign',task:'GS-TEST-NEXT',ownerId:state.tasks['GS-001'].ownerId,reason:'Fixture next assignment',authorizationRef:'Explicit fixture owner direction'};
 const input={schema:'GS-Command-Request-1',operation:'manage',sessionId:operator,event};
 const changed=applyGithubBoardRequest(state,input,source('command',event.id)).next;
 assert.equal(changed.tasks['GS-TEST-NEXT'].ownerId,event.ownerId);
 assert.equal(changed.events.at(-1).receipt.requestedBy,operator);
 assert.equal(applyGithubBoardRequest(changed,input,source('command',event.id)).next,changed);
 assert.throws(()=>applyGithubBoardRequest(state,{...input,sessionId:state.tasks['GS-004'].ownerId},source('command',event.id)),/command_operator_denied/);
 assert.throws(()=>applyGithubBoardRequest(state,{...input,event:{...event,authorizationRef:''}},source('command',event.id)),/command_operator_denied/);
 assert.throws(()=>applyGithubBoardRequest(state,{...input,event:{...event,type:'register'}},source('command',event.id)),/command_operator_denied/);
 assert.throws(()=>applyGithubBoardRequest(state,{...input,event:{...event,type:'checkin'}},source('command',event.id)),/command_operator_denied/);
 assert.throws(()=>applyGithubBoardRequest(state,input,{...source('command',event.id),actorId:'other'}),/github_owner_required/);
});
