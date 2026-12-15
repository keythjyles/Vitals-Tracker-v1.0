import test from 'node:test';
import assert from 'node:assert/strict';
import {createCipheriv,createHmac} from 'node:crypto';
import {createAuditMailboxFactory} from './gs-mail-audit.mjs';
import {auditBudget} from './gs-mail-audit-store.mjs';
import {createMailAuditStore,createLegacyMailAuditReader,createMailPacketStore,auditHash,MAIL_AUDIT_OWNER,MAIL_AUDIT_PROTOCOL,MAIL_AUDIT_PATH,MAIL_AUDIT_LEGACY_PATH} from './gs-mail-audit-store.mjs';
const env={GS_GMAIL_CLIENT_ID:'gmail-fixture-client',GS_GMAIL_CLIENT_SECRET:'gmail-fixture-secret',GOOGLE_OAUTH_CLIENT_ID:'drive-fixture-client',GS_COMMAND_SESSION_KEY:'fixture-encryption-key'};
function provider(){const files=new Map(),revisions=new Map(),calls=[];let seq=0,corrupt=false;
 const request=async(url,init)=>{assert.equal(init.redirect,'error');calls.push({url,init});const arg=JSON.parse(init.headers['dropbox-api-arg']);
  if(url.endsWith('/upload')){const current=files.get(arg.path);if((arg.mode['.tag']==='add'&&current)||(arg.mode['.tag']==='update'&&current?.meta.rev!==arg.mode.update))return new Response('{}',{status:409});
   const raw=String(init.body),meta={rev:'revision-'+ ++seq,path_lower:arg.path.toLowerCase(),size:Buffer.byteLength(raw)},file={raw,meta};files.set(arg.path,file);revisions.set(meta.rev,file);return Response.json(meta);}
  const found=arg.path.startsWith('rev:')?revisions.get(arg.path.slice(4)):files.get(arg.path);if(!found)return Response.json({error:{'.tag':'path',path:{'.tag':'not_found'}}},{status:409});
  return new Response(corrupt?found.raw+' ':found.raw,{headers:{'dropbox-api-result':JSON.stringify(found.meta)}});
 };return {request,files,revisions,calls,corrupt:()=>{corrupt=true;}};
}
const record=store=>({schema:'GS-Mail-Browser-Audit-3',mailbox:MAIL_AUDIT_OWNER,clientHash:store.clientHash,purpose:{id:'mail-browser-purpose-'+'a'.repeat(32)},receipts:[],privateBody:'Synthetic correspondence café 😀'});
const packet=(purpose='a',generation='b')=>({schema:'GS-Mail-Review-Packet-3',protocol:MAIL_AUDIT_PROTOCOL,mailbox:MAIL_AUDIT_OWNER,purposeId:'mail-browser-purpose-'+purpose.repeat(32),generation:'mail-browser-generation-'+generation.repeat(32),items:[{itemId:'mail-item-'+'c'.repeat(32),message:{bodyComplete:true,bodies:[{text:'Synthetic secret body café 😀'}]}}]});
test('whole state is authenticated ciphertext; real add/update CAS and exact revision-byte readback reject stale or damaged saves',async()=>{
 const p=provider(),s=createMailAuditStore(async()=>'fixture-dropbox-token',{env,request:p.request}),data=record(s);assert.deepEqual(await s.read(),{data:null,rev:null});
 const rev=await s.save(data,null);assert.equal(rev,'revision-1');assert.deepEqual((await s.read()).data,data);const uploaded=p.files.get(MAIL_AUDIT_PATH).raw;assert.equal(uploaded.includes(data.privateBody),false);assert.equal(uploaded.includes(data.purpose.id),false);assert.equal(JSON.parse(uploaded).schema,'GS-Mail-Browser-State-Encrypted-3');
 await assert.rejects(s.save(data,null),/reload_required/);data.receipts.push({eventId:'changed'});assert.equal(await s.save(data,rev),'revision-2');await assert.rejects(s.save(data,rev),/reload_required/);
 const other=createMailAuditStore(async()=>'fixture-token',{env:{...env,GS_GMAIL_CLIENT_ID:'another-client'},request:p.request});await assert.rejects(other.read(),/storage_invalid/);
 p.corrupt();await assert.rejects(s.read(),/storage_invalid/);
});
test('immutable encrypted packets bind fixed path, purpose, generation and exact saved revision/hash; duplicate create never overwrites',async()=>{
 const p=provider(),s=createMailPacketStore(async()=>'fixture-token',{env,request:p.request}),data=packet(),proof=await s.create(data);assert.deepEqual((await s.read(data.purposeId,data.generation,null,proof)).data,data);
 await assert.rejects(s.create(data),/reload_required/);assert.equal(p.files.size,1);await assert.rejects(s.read(data.purposeId,data.generation,null,{...proof,encryptedHash:'0'.repeat(64)}),/packet_changed/);
 const original=[...p.files.keys()][0],other=original.replace('mail-browser-purpose-'+'a'.repeat(32),'mail-browser-purpose-'+'d'.repeat(32));const raw=p.files.get(original);p.files.set(other,{raw:raw.raw,meta:{...raw.meta,path_lower:other.toLowerCase()}});
 await assert.rejects(s.read(packet('d').purposeId,data.generation),/storage_invalid/);assert.equal([...p.files.values()][0].raw.includes('Synthetic secret body'),false);
 await assert.rejects(async()=>s.read('../arbitrary',data.generation),/scope_invalid/);
});
test('legacy original Drive-purpose ciphertext can only be read under exact old client/AAD and exposes no save capability',async()=>{
 const p=provider(),hash=auditHash(env.GOOGLE_OAUTH_CLIENT_ID),purpose='GS mail audit private Drive binding v1:kjiles71@gmail.com:'+hash,key=createHmac('sha256',env.GS_COMMAND_SESSION_KEY).update(purpose).digest(),iv=Buffer.alloc(12,7),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from(purpose));
 const data={schema:'GS-Mail-Audit-1',owner:'kjiles71@gmail.com',clientHash:hash,binding:{refreshToken:null,revokedAt:'2026-12-15T18:33:47Z'},receipts:[{eventId:'original-preserved'}]},bytes=Buffer.concat([cipher.update(JSON.stringify(data)),cipher.final()]),raw=JSON.stringify({schema:'GS-Mail-Audit-Encrypted-1',sealed:Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString('base64url')});
 p.files.set(MAIL_AUDIT_LEGACY_PATH,{raw,meta:{path_lower:MAIL_AUDIT_LEGACY_PATH.toLowerCase(),rev:'original-stopped-revision',size:Buffer.byteLength(raw)}});const s=createLegacyMailAuditReader(async()=>'fixture-token',{env,request:p.request});assert.equal(s.save,undefined);assert.deepEqual((await s.read()).data,data);assert.equal(p.calls.some(c=>c.url.endsWith('/upload')),false);
 await assert.rejects(createLegacyMailAuditReader(async()=>'fixture-token',{env:{...env,GOOGLE_OAUTH_CLIENT_ID:'different-client'},request:p.request}).read(),/storage_invalid/);
});

test('partial dedicated Gmail client config selects the identical established Google fallback identity for new AAD',async()=>{
 const p=provider(),partial={GS_GMAIL_CLIENT_ID:'incomplete-dedicated',GOOGLE_OAUTH_CLIENT_ID:'actual-fallback-client',GOOGLE_OAUTH_CLIENT_SECRET:'fallback-secret',GS_COMMAND_SESSION_KEY:'fixture-key'},s=createMailAuditStore(async()=>'fixture-token',{env:partial,request:p.request});assert.equal(s.clientHash,auditHash(partial.GOOGLE_OAUTH_CLIENT_ID));const data=record(s);await s.save(data,null);assert.deepEqual((await s.read()).data,data);
 const configured=createMailAuditStore(async()=>'fixture-token',{env:{...partial,GS_GMAIL_CLIENT_SECRET:'now-dedicated'},request:p.request});assert.equal(configured.clientHash,auditHash(partial.GS_GMAIL_CLIENT_ID));await assert.rejects(configured.read(),/storage_invalid/);
});

test('audit refuses disconnected fixed grant even when ordinary Gmail environment fallback token exists',async()=>{
 const config={...env,GS_GMAIL_REFRESH_TOKEN:'old-environment-token'},calls=[],factory=createAuditMailboxFactory({env:config,getToken:async()=>'fixture-dropbox',clientHash:auditHash(config.GS_GMAIL_CLIENT_ID),request:async(url,init)=>{calls.push(url);assert.equal(init.redirect,'error');return Response.json({error:{'.tag':'path',path:{'.tag':'not_found'}}},{status:409});}}),budget=auditBudget();
 try{await assert.rejects(factory(budget),/current_grant_unavailable/);assert.equal(calls.length,1);assert.ok(calls.every(url=>url.includes('dropboxapi.com')));}finally{budget.close();}
});
test('disconnect after factory creation is checked again before OAuth/body transport and never falls back to environment grant',async()=>{
 const config={...env,GS_GMAIL_REFRESH_TOKEN:'old-environment-token'},hash=auditHash(config.GS_GMAIL_CLIENT_ID),iv=Buffer.alloc(12,4),cipher=createCipheriv('aes-256-gcm',createHmac('sha256',config.GS_COMMAND_SESSION_KEY).update('GS Gmail private grant v1').digest(),iv);cipher.setAAD(Buffer.from('GS Gmail v1:'+MAIL_AUDIT_OWNER+':'+hash));const plain={kind:'gmail-grant',mailbox:MAIL_AUDIT_OWNER,refreshToken:'current-sealed-token',scopes:['https://www.googleapis.com/auth/gmail.readonly','https://www.googleapis.com/auth/gmail.send']},bytes=Buffer.concat([cipher.update(JSON.stringify(plain)),cipher.final()]),record={schema:1,mailbox:MAIL_AUDIT_OWNER,clientHash:hash,sealedGrant:Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString('base64url')};let reads=0;const calls=[];
 const factory=createAuditMailboxFactory({env:config,getToken:async()=>'fixture-token',clientHash:hash,request:async(url,init)=>{calls.push(url);assert.equal(init.redirect,'error');return ++reads===1?Response.json(record,{headers:{'dropbox-api-result':JSON.stringify({rev:'current-grant-rev'})}}):Response.json({error:{'.tag':'path',path:{'.tag':'not_found'}}},{status:409});}}),budget=auditBudget();try{const mailbox=await factory(budget);await assert.rejects(mailbox.profile(),/current_grant_unavailable/);assert.equal(calls.length,2);assert.equal(calls.some(url=>url.includes('googleapis.com')),false);}finally{budget.close();}
});
