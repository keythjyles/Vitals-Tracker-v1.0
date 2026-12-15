import test from 'node:test';
import assert from 'node:assert/strict';
import {runBoardDelivery} from './github-board-job.mjs';
const commit='b'.repeat(40),actor='GS-A0-20261215T064338000Z-E26B55E3';
const id='delivery-fixture-event-0001',path='tools-home/tools/command-center/requests/chat/'+id+'.json';
const input={schema:'GS-Command-Request-1',sessionId:actor,event:{id,type:'checkin',status:'BLOCKED',text:'Fixture'}};
const protocol='GS-Mail-Browser-Audit-3',purposeId='mail-browser-purpose-'+'a'.repeat(32),auditInput={...input,operation:'mail_audit',protocol,purposeId,event:{...input.event,type:'message'}};
const response=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers});
function harness({paths=[path],documents={},sourceInput=input,snapshotHook,postHook,identityHook,sourceHook,auditHealthHook,budgetMs=240000}={}){
 let time=0,rev='r1',saved=null;
 const rows=[],posts=[],logs=[],calls=[];
 const doc=new Map([[path,JSON.stringify(sourceInput)],...Object.entries(documents)]);
 const env={GS_REQUEST_PATHS:JSON.stringify(paths),GITHUB_SHA:commit,GITHUB_RUN_ID:'fixture-run',
  ACTIONS_ID_TOKEN_REQUEST_URL:'https://identity.fixture/token',ACTIONS_ID_TOKEN_REQUEST_TOKEN:'PRIVATE_REQUEST_TOKEN'};
 const board=()=>({rev,receipts:structuredClone(rows),sessions:{[actor]:{id:actor,status:'BLOCKED'}}});
 const persist=(p=path)=>{const eventId=p.split('/').at(-1).slice(0,-5);rows.push({eventId,requestPath:p,actor,commit});rev='r'+(rows.length+1);};
 const h={env,rows,posts,logs,calls,board,persist,get artifact(){return saved;},get elapsed(){return time;},advance:ms=>{time+=ms;}};
 h.run=()=>runBoardDelivery({env,budgetMs,now:()=>time,wait:async ms=>{time+=ms;},log:line=>logs.push(line),
  readLocal:async p=>{if(!doc.has(p))throw Error('ENOENT');return doc.get(p);},
  writeReceipt:async(name,text)=>{assert.equal(name,'gs-command-receipts.json');saved=JSON.parse(text);},
  request:async(url,init)=>{
   url=String(url);calls.push({url,method:init.method||'GET',authorization:init.headers?.authorization,signal:init.signal});
   if(url.startsWith('https://identity.fixture/'))return identityHook?identityHook(h):response({value:'PRIVATE_IDENTITY'});
   if(url.includes('raw.githubusercontent.com/')){
    const p=url.split('/'+commit+'/')[1];
    return sourceHook?sourceHook(h,url):new Response(doc.has(p)?doc.get(p):JSON.stringify(sourceInput));
   }
   if(url.includes('/api/gs-command/public'))return snapshotHook?snapshotHook(h):response(board());
   if(url.includes('/api/gs-command/mail-health'))return auditHealthHook?auditHealthHook(h):response({schema:'GS-Mail-Audit-Health-3',protocol,purposeId,status:'SCANNING',receipts:rows.map(row=>({...row,sourceCommit:row.commit}))});
   assert.ok(url.endsWith('/api/gs-command/github'));const body=JSON.parse(init.body);posts.push(body);
   if(postHook)return postHook(h,body);
   persist(body.path);return response({persisted:true,eventId:body.path.split('/').at(-1).slice(0,-5),operation:'checkin',actor,sourceCommit:commit,rev});
  }});
 return h;
}
test('temporary snapshot502 and429 retry before a single authenticated POST',async()=>{
 let n=0;const h=harness({snapshotHook:h=>++n===1?response({error:'command_public_unavailable'},502):n===2?response({error:'rate_limited'},429,{'retry-after':'2'}):response(h.board())});
 const r=await h.run();assert.equal(r.receipts[0].ok,true);assert.equal(h.posts.length,1);assert.equal(h.rows.length,1);
 assert.deepEqual(h.artifact,r);assert.ok(!h.logs.join('').includes('PRIVATE_'));
});
for(const variant of ['conflict','server','transport'])test('canonical mail audit is opaque and never replays after '+variant,async()=>{
 const h=harness({sourceInput:auditInput,postHook:()=>{
  if(variant==='transport')throw Error('synthetic lost audit response');
  return response({error:variant==='conflict'?'mail_audit_reload_required':'mail_audit_unavailable'},variant==='conflict'?409:502);
 }});const r=await h.run();assert.equal(h.posts.length,1);assert.equal(r.receipts[0].ok,false);assert.equal(r.receipts[0].outcome,'UNVERIFIED');
});
test('accepted audit verifies aggregate-only exact source receipt via independent health GET and omits unexpected private fields',async()=>{
 let healthReads=0;const h=harness({sourceInput:auditInput,postHook:(h,b)=>{
  h.persist(b.path);return response({persisted:true,eventId:id,operation:'mail_audit',protocol,purposeId,actor,sourceCommit:commit,auditRev:'synthetic-private-revision',
   health:{body:'PRIVATE_FIXTURE_EMAIL_BODY'},receipt:{messageId:'PRIVATE_MESSAGE_ID'}});
 },auditHealthHook:h=>++healthReads===1?response({error:'mail_audit_health_unavailable'},502):response({schema:'GS-Mail-Audit-Health-3',protocol,purposeId,
  status:'REVIEW_REQUIRED',receipts:[{eventId:id,protocol,purposeId,actor,sourceCommit:commit,requestPath:path,status:'REVIEW_REQUIRED',reviewGeneration:'mail-browser-generation-'+'b'.repeat(32)}],unexpected:{body:'PRIVATE_FIXTURE_BODY'}})});
 const r=await h.run();assert.equal(r.receipts[0].ok,true);assert.equal(r.receipts[0].auditState,'REVIEW_REQUIRED');assert.equal(h.posts.length,1);assert.equal(healthReads,2);
 assert.equal(r.receipts[0].reviewGeneration,'mail-browser-generation-'+'b'.repeat(32));
 assert.equal(JSON.stringify(r).includes('PRIVATE_'),false);assert.equal(h.logs.join('').includes('PRIVATE_'),false);
});
test('old-commit audit receipt cannot verify the current pinned request and does not cause POST retry',async()=>{
 const h=harness({sourceInput:auditInput,postHook:()=>response({persisted:true,eventId:id,operation:'mail_audit',protocol,purposeId,actor,sourceCommit:'a'.repeat(40)}),
  auditHealthHook:()=>response({schema:'GS-Mail-Audit-Health-3',protocol,purposeId,receipts:[{eventId:id,protocol,purposeId,actor,sourceCommit:'a'.repeat(40),requestPath:path,status:'SCANNING'}]})});
 const r=await h.run();assert.equal(r.receipts[0].ok,false);assert.equal(r.receipts[0].persisted,true);assert.equal(r.receipts[0].outcome,'SAVED_UNVERIFIED');assert.equal(h.posts.length,1);
});
test('exhausted public reads preserve failure receipt without attempting a POST',async()=>{
 const h=harness({snapshotHook:()=>response({error:'command_public_unavailable'},503)});const r=await h.run();
 assert.equal(h.posts.length,0);assert.equal(r.receipts[0].outcome,'NOT_ATTEMPTED');assert.equal(r.receipts[0].status,503);assert.deepEqual(h.artifact,r);
});
test('temporary POST502 before persistence retries only the same immutable ordinary request',async()=>{
 const h=harness({postHook:(h,b)=>{if(h.posts.length===1)return response({error:'github_board_unavailable'},502);h.persist(b.path);return response({persisted:true,eventId:id,operation:'checkin',actor,sourceCommit:commit});}});
 const r=await h.run();assert.equal(r.receipts[0].ok,true);assert.equal(h.posts.length,2);assert.equal(h.rows.length,1);
 assert.deepEqual(h.posts.map(p=>p.path),[path,path]);assert.equal(h.calls.filter(c=>c.url.startsWith('https://identity.fixture/')).length,2);
});
test('committed POST with lost response reconciles exact receipt without a second POST',async()=>{
 const h=harness({postHook:(h,b)=>{h.persist(b.path);throw Error('PRIVATE_PROVIDER_URL_AND_TOKEN');}});
 const r=await h.run();assert.equal(r.receipts[0].ok,true);assert.equal(r.receipts[0].reconciled,true);assert.equal(h.posts.length,1);assert.equal(h.rows.length,1);
 assert.ok(!JSON.stringify(r).includes('PRIVATE_'));
});
test('committed POST with malformed JSON response is reconciled without replay',async()=>{
 const h=harness({postHook:(h,b)=>{h.persist(b.path);return new Response('not-json',{status:200});}});
 const r=await h.run();assert.equal(r.receipts[0].reconciled,true);assert.equal(h.posts.length,1);
});
test('accepted write retries verification GET only after502 and a temporarily missing receipt',async()=>{
 let reads=0;const h=harness({snapshotHook:h=>{
  reads++;if(h.posts.length&&reads===2)return response({error:'command_public_unavailable'},502);
  if(h.posts.length&&reads===3)return response({...h.board(),receipts:[]});return response(h.board());
 }});
 const r=await h.run();assert.equal(r.receipts[0].readbackVerified,true);assert.equal(h.posts.length,1);assert.equal(reads,4);
});
test('unavailable readback retains known persisted result and never repeats POST',async()=>{
 const h=harness({snapshotHook:h=>h.posts.length?response({error:'command_public_unavailable'},502):response(h.board())});
 const r=await h.run();assert.equal(r.receipts[0].ok,false);assert.equal(r.receipts[0].persisted,true);
 assert.equal(r.receipts[0].outcome,'SAVED_UNVERIFIED');assert.equal(h.posts.length,1);
});
test('an old receipt or wrong actor cannot reconcile this uncertain commit',async()=>{
 const h=harness({postHook:(h,b)=>{if(h.posts.length===1)return response({error:'github_board_unavailable'},502);h.persist(b.path);return response({persisted:true,eventId:id,operation:'checkin',actor,sourceCommit:commit});}});
 h.rows.push({eventId:id,requestPath:path,actor,commit:'a'.repeat(40)});
 const r=await h.run();assert.equal(r.receipts[0].ok,true);assert.equal(h.posts.length,2);
});
for(const [status,error] of [[401,'unauthorized'],[403,'support_only_worker'],[409,'event_id_conflict']]){
 test('terminal '+status+' '+error+' is not retried',async()=>{
  const h=harness({postHook:()=>response({error},status)});const r=await h.run();
  assert.equal(h.posts.length,1);assert.equal(r.receipts[0].ok,false);assert.equal(r.receipts[0].error,error);
 });
}
for(const variant of ['conflict','server','transport']){
 test('storage operation in chat namespace never replays after '+variant,async()=>{
  const h=harness({sourceInput:{...input,operation:'storage'},postHook:()=>{
   if(variant==='transport')throw Error('unknown provider effect');
   return response({error:variant==='conflict'?'reload_required':'github_board_unavailable'},variant==='conflict'?409:502);
  }});const r=await h.run();assert.equal(h.posts.length,1);assert.equal(r.receipts[0].ok,false);assert.equal(r.receipts[0].outcome,'UNVERIFIED');
 });
}
test('reducer reload conflict refreshes revision and preserves event identity',async()=>{
 const h=harness({postHook:(h,b)=>{if(h.posts.length===1)return response({error:'reload_required'},409);h.persist(b.path);return response({persisted:true,eventId:id,operation:'checkin',actor});}});
 const r=await h.run();assert.equal(r.receipts[0].ok,true);assert.equal(h.posts.length,2);assert.equal(h.rows.length,1);
});
test('identity failure leaves honest artifact and proceeds to later independent paths',async()=>{
 const second='tools-home/tools/command-center/requests/chat/delivery-second-event-0002.json';
 const doc={...input,event:{...input.event,id:'delivery-second-event-0002'}};
 let n=0;const h=harness({paths:[path,second],documents:{[second]:JSON.stringify(doc)},identityHook:()=>++n===1?response({error:'unauthorized'},401):response({value:'PRIVATE_IDENTITY'})});
 const r=await h.run();assert.equal(r.receipts.length,2);assert.equal(r.receipts[0].postAttempts,0);assert.equal(r.receipts[1].ok,true);assert.equal(h.posts.length,1);assert.deepEqual(h.artifact,r);
});
test('source fallback reads the exact pinned commit and retries reads only',async()=>{
 let n=0;const h=harness({documents:{[path]:undefined},sourceHook:(h,url)=>{
  assert.ok(url.includes('/'+commit+'/'+path));return ++n===1?response({error:'busy'},502):new Response(JSON.stringify(input));
 }});
 const r=await h.run();assert.equal(r.receipts[0].ok,true);assert.equal(n,2); // Pinned remote bytes govern classification.
 let attempts=0;
 const fallback=harness({paths:['tools-home/tools/command-center/requests/chat/delivery-source-fallback-01.json'],
  sourceInput:{...input,event:{...input.event,id:'delivery-source-fallback-01'}},sourceHook:(h,url)=>{assert.ok(url.includes('/'+commit+'/'));return ++attempts===1?response({error:'busy'},502):new Response(JSON.stringify({...input,event:{...input.event,id:'delivery-source-fallback-01'}}));}});
 const f=await fallback.run();assert.equal(f.receipts[0].ok,true);assert.equal(fallback.posts.length,1);assert.equal(attempts,2);
});
test('overall deadline leaves later paths not attempted and still saves artifact',async()=>{
 const second='tools-home/tools/command-center/requests/chat/delivery-deadline-event-02.json';
 const h=harness({paths:[path,second],documents:{[second]:JSON.stringify({...input,event:{...input.event,id:'delivery-deadline-event-02'}})},budgetMs:2000,
  snapshotHook:h=>{h.advance(1500);return response({error:'busy'},502);}});
 const r=await h.run();assert.equal(h.posts.length,0);assert.equal(r.receipts.length,2);assert.ok(r.receipts.every(x=>x.outcome==='NOT_ATTEMPTED'));assert.deepEqual(h.artifact,r);
});
test('read operation repeats safe read POSTs and returns public projection',async()=>{
 const h=harness({sourceInput:{schema:input.schema,operation:'read',automationId:'chat:'+actor},postHook:h=>{
  if(h.posts.length===1)return response({error:'github_board_unavailable'},502);
  return response({persisted:true,operation:'read',eventId:id,rev:'r1',boardSnapshot:h.board()});
 }});
 const r=await h.run();assert.equal(r.receipts[0].ok,true);assert.equal(r.receipts[0].operation,'read');assert.equal(h.posts.length,2);assert.equal(h.rows.length,0);
 assert.ok(h.logs.some(x=>JSON.parse(x).type==='GS-Command-Public-Read-1'));
});
test('invalid input and unsupported operation fail closed with no POST',async()=>{
 for(const sourceInput of [{...input,event:{...input.event,id:'other-event-0000001'}},{...input,operation:'mail_send'}]){
  const h=harness({sourceInput});const r=await h.run();assert.equal(h.posts.length,0);assert.equal(r.receipts[0].error,'invalid_request_source');
 }
 const h=harness();h.env.GS_REQUEST_PATHS='bad JSON';const r=await h.run();assert.equal(r.receipts[0].error,'invalid_request_paths');assert.deepEqual(h.artifact,r);
});

test('long Retry-After is honored, and an over-budget instruction defers without an early retry',async()=>{
 let n=0;const waits=[];
 const h=harness({snapshotHook:h=>++n===1?response({error:'busy'},429,{'retry-after':'60'}):response(h.board())});
 const r=await h.run();assert.equal(r.receipts[0].ok,true);assert.ok(h.elapsed>=60000);
 const over=harness({budgetMs:2000,snapshotHook:()=>response({error:'busy'},429,{'retry-after':'60'})});
 const pending=await over.run();assert.equal(over.posts.length,0);
 assert.equal(over.calls.filter(c=>c.url.includes('/public')).length,1);
 assert.equal(pending.receipts[0].error,'retry_after_exceeds_deadline');
});
test('pinned storage classification overrides any stale local board file',async()=>{
 const h=harness({sourceHook:()=>new Response(JSON.stringify({...input,operation:'storage'})),postHook:()=>response({error:'github_board_unavailable'},502)});
 const r=await h.run();assert.equal(h.posts.length,1);assert.equal(r.receipts[0].outcome,'UNVERIFIED');
});
test('raw source429 preserves provider delay before another pinned-source read',async()=>{
 let n=0;const h=harness({sourceHook:()=>++n===1?response({error:'busy'},429,{'retry-after':'60'}):new Response(JSON.stringify(input))});
 const r=await h.run();assert.equal(r.receipts[0].ok,true);assert.equal(n,2);assert.ok(h.elapsed>=60000);assert.equal(h.posts.length,1);
});
test('non-JSON proxy503 preserves Retry-After before another snapshot read',async()=>{
 let n=0;const h=harness({snapshotHook:h=>++n===1?new Response('<html>busy</html>',{status:503,headers:{'retry-after':'60'}}):response(h.board())});
 const r=await h.run();assert.equal(r.receipts[0].ok,true);assert.ok(h.elapsed>=60000);assert.equal(h.posts.length,1);
});

test('delayed R2 source and wrong-purpose health are rejected without replay or false read verification',async()=>{
 const delayed=harness({sourceInput:{...input,operation:'mail_audit',event:{...input.event,type:'message'}}});assert.equal((await delayed.run()).receipts[0].error,'invalid_request_source');assert.equal(delayed.posts.length,0);
 const wrong=harness({sourceInput:auditInput,postHook:()=>response({persisted:true,eventId:id,operation:'mail_audit',protocol,purposeId,actor,sourceCommit:commit}),auditHealthHook:()=>response({schema:'GS-Mail-Audit-Health-3',protocol,purposeId:'mail-browser-purpose-'+'f'.repeat(32),receipts:[{eventId:id,protocol,purposeId,actor,sourceCommit:commit,requestPath:path}]})});assert.equal((await wrong.run()).receipts[0].ok,false);assert.equal(wrong.posts.length,1);
});
