import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createNextdoor,prepareNext,shareUrl} from './gs-nextdoor.mjs';
import {emptyCommunications} from './gs-comms-store.mjs';
import {CommandError} from './gs-command.mjs';

function memory(){
 let data=emptyCommunications(),revision=1;
 data.messages=[{id:'existing-private-message',text:'PRIVATE HOUSEHOLD TEXT'}];
 data.sms.apiKey='PRIVATE CREDENTIAL';
 const store={async read(){return {data:structuredClone(data),rev:String(revision)};},
  async save(next,rev){if(rev!==String(revision))throw new CommandError(409,'conflict');data=structuredClone(next);return String(++revision);},
  async update(change){for(let n=0;n<4;n++){const current=await store.read(),next=await change(current.data);if(!next)return current;try{return {data:next,rev:await store.save(next,current.rev)};}catch(e){if(e.status!==409||n===3)throw e;}}}};
 return store;
}
async function invoke(route,path='',body,actor={kind:'owner'}){
 const req=Readable.from(body===undefined?[]:[Buffer.from(JSON.stringify(body))]);req.method=body===undefined?'GET':'POST';req.headers={actor};
 let status,raw;const res={writeHead(s){status=s;},end(b){raw=b;}};
 assert.equal(await route(req,res,new URL('/api/gs-nextdoor'+path,'https://gs-previewlock-api.onrender.com')),true);
 return {status,body:JSON.parse(raw)};
}
const at='2026-12-17T02:30:00Z';
test('concurrent preparation and restart consume a film only once; unrelated private data never leaks',async()=>{
 const store=memory(),options={store,authenticate:r=>r.headers.actor,clock:()=>Date.parse(at)};
 const app=createNextdoor(options);
 await Promise.all([app.runDue({force:true}),createNextdoor(options).runDue({force:true})]);
 const current=await store.read();assert.equal(current.data.nextdoor.drafts.length,1);assert.equal(current.data.messages[0].text,'PRIVATE HOUSEHOLD TEXT');assert.equal(current.data.sms.apiKey,'PRIVATE CREDENTIAL');
 const view=await invoke(app.route);assert.equal(view.status,200);assert.equal(JSON.stringify(view.body).includes('PRIVATE'),false);assert.equal(view.body.publishing.automatic,false);
 await createNextdoor(options).runDue({force:true});assert.equal((await store.read()).data.nextdoor.drafts.length,1);
});
test('due slots follow Central time, pause, and never backfill an outage or reuse films',()=>{
 const data=emptyCommunications();prepareNext(data,at);
 assert.equal(prepareNext(data,'2026-12-18T15:59:00Z').status,'NOT_DUE');
 assert.equal(prepareNext(data,'2026-12-18T16:00:00Z').status,'PREPARED');
 assert.equal(prepareNext(data,'2026-12-18T22:00:00Z').status,'NOT_DUE');
 assert.equal(prepareNext(data,'2027-01-15T18:00:00Z').status,'PREPARED');assert.equal(data.nextdoor.drafts.length,3);
 assert.equal(prepareNext(data,'2027-01-19T16:00:00Z').status,'NEEDS_FILM');assert.equal(data.nextdoor.drafts.length,3);
 data.nextdoor.settings.enabled=false;assert.equal(prepareNext(data,'2027-01-22T16:00:00Z').status,'PAUSED');
 const dst=emptyCommunications();prepareNext(dst,'2027-03-10T12:00:00Z');
 assert.equal(prepareNext(dst,'2027-03-19T15:00:00Z').status,'PREPARED');
});
test('owner auth, stale edits, long encoded text and malicious links fail without writes',async()=>{
 const store=memory(),app=createNextdoor({store,authenticate:r=>r.headers.actor,clock:()=>Date.parse(at)});await app.runDue({force:true});
 assert.equal((await invoke(app.route,'',undefined,null)).status,401);
 assert.equal((await invoke(app.route,'',undefined,{kind:'worker',scopes:['command.write']})).status,403);
 const current=await store.read(),draft=current.data.nextdoor.drafts[0];
 assert.equal((await invoke(app.route,'/draft',{rev:'stale',id:draft.id,version:0,title:'Wrong',body:'Wrong'})).status,409);
 assert.throws(()=>shareUrl('🙂'.repeat(500)));
 for(const url of ['javascript:alert(1)','https://nextdoor.com.evil.example/p/abc','https://nextdoor.com/p/abc?token=secret']){
  assert.equal((await invoke(app.route,'/receipt',{rev:current.rev,id:draft.id,version:1,url})).status,400);
 }
 assert.equal((await store.read()).rev,current.rev);
});
test('handoff and recorded link cannot claim publication, reopen a recorded post, or overwrite a receipt',async()=>{
 const store=memory(),app=createNextdoor({store,authenticate:r=>r.headers.actor,clock:()=>Date.parse(at)});await app.runDue({force:true});
 const current=await invoke(app.route),draft=current.body.drafts[0];
 const opened=await invoke(app.route,'/handoff',{id:draft.id,version:1,rev:current.body.rev});assert.equal(opened.status,200);assert.equal(opened.body.publicationVerified,false);
 const url=new URL(opened.body.shareUrl);assert.equal(url.origin,'https://nextdoor.com');assert.equal(url.searchParams.get('body'),draft.body);
 const reopened=await invoke(app.route,'/handoff',{id:draft.id,version:1,rev:opened.body.rev});assert.equal(reopened.body.drafts[0].handoffs.length,1);
 const receipt=await invoke(app.route,'/receipt',{id:draft.id,version:1,rev:reopened.body.rev,url:'https://nextdoor.com/p/fixture_post_1/'});assert.equal(receipt.status,200);assert.equal(receipt.body.drafts[0].state,'LINK_RECORDED');assert.equal(receipt.body.drafts[0].receipt.verification,'UNVERIFIED');
 assert.equal((await invoke(app.route,'/handoff',{id:draft.id,version:1,rev:receipt.body.rev})).status,409);
 assert.equal((await invoke(app.route,'/receipt',{id:draft.id,version:1,rev:receipt.body.rev,url:'https://nextdoor.com/p/different/'})).status,409);
});
test('manual operation ID is stable and schedule does not change household consent or messages',async()=>{
 const store=memory(),app=createNextdoor({store,authenticate:r=>r.headers.actor,clock:()=>Date.parse(at)});await app.runDue({force:true});
 const id='prepare-fixture-0001';await Promise.all([invoke(app.route,'/prepare',{id}),invoke(app.route,'/prepare',{id})]);
 const current=await invoke(app.route);assert.equal(current.body.drafts.length,2);
 const changed=await invoke(app.route,'/settings',{rev:current.body.rev,settingsVersion:1,enabled:false,days:[0],hour:18});assert.equal(changed.status,200);
 const all=(await store.read()).data;assert.equal(all.messages.length,1);assert.equal(all.sms.apiKey,'PRIVATE CREDENTIAL');assert.equal(all.nextdoor.settings.enabled,false);
});

test('unrelated communications writes and CAS retries preserve an edited caption; true draft conflicts still reject',async()=>{
 const store=memory(),app=createNextdoor({store,authenticate:r=>r.headers.actor,clock:()=>Date.parse(at)});await app.runDue({force:true});
 const initial=await invoke(app.route),draft=initial.body.drafts[0];
 await store.update(data=>{data.messages.push({id:'household-new-message',text:'unrelated'});return data;});
 let injected=false;const save=store.save;store.save=async(next,rev)=>{if(!injected){injected=true;await store.update(data=>{data.messages.push({id:'concurrent-household-write',text:'still unrelated'});return data;});}return save(next,rev);};
 const changed=await invoke(app.route,'/draft',{rev:initial.body.rev,id:draft.id,version:1,title:draft.title,body:'A saved local caption.'});
 assert.equal(changed.status,200);assert.equal(changed.body.drafts[0].body,'A saved local caption.');
 assert.equal((await store.read()).data.messages.length,3);
 const stale=await invoke(app.route,'/draft',{rev:initial.body.rev,id:draft.id,version:1,title:draft.title,body:'Stale replacement.'});assert.equal(stale.status,409);
});
