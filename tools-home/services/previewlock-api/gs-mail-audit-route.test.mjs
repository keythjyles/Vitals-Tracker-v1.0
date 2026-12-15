import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {Readable} from 'node:stream';
import {createCommandAuth} from './gs-command-auth.mjs';
import {createMailAuditOwnerRoute} from './gs-mail-audit-route.mjs';
import {fixture} from './gs-mail-audit-fixtures.mjs';
import {packetText,packetHash} from './gs-mail-packet.mjs';
import {MAIL_AUDIT_PROTOCOL} from './gs-mail-audit-store.mjs';
const origin='https://gs-previewlock-api.onrender.com',key='fixture-command-cookie-key',env={GS_COMMAND_SESSION_KEY:key,GS_COMMAND_OWNER_TOKEN:'owner-bearer-fixture-00000000000000000000'};
function cookie(now,extra={}){const body=Buffer.from(JSON.stringify({kind:'owner',email:'kjiles71@gmail.com',expires:now+3600000,...extra})).toString('base64url');return '__Host-gs-command='+body+'.'+createHmac('sha256',key).update('GS Command v2:'+body).digest('base64url');}
async function harness(){const h=fixture({message:{id:'private-message',threadId:'private-thread',headers:[{name:'Subject',value:'<script>unsafe</script> '+'x'.repeat(500)}],bodies:[{mimeType:'text/plain',text:'café 😀 </textarea><img src="https://invalid.test/leak">'}],bodyComplete:true,labelIds:['TRASH'],attachments:[]}});await h.activate();const packet=await h.publish(),auth=createCommandAuth({env,clock:()=>h.now}),route=createMailAuditOwnerRoute({authenticate:auth.authenticate,ownerSessionContext:auth.ownerSessionContext,runtime:h.runtime});
 const run=async(path,{method='GET',headers={},body}={})=>{const req=Readable.from(body?[JSON.stringify(body)]:[]);Object.assign(req,{method,headers:{cookie:cookie(h.now),...headers}});let status,responseHeaders,text;await route(req,{writeHead(s,v){status=s;responseHeaders=v;},end(v){text=String(v);}},new URL(path,origin));return {status,headers:responseHeaders,text,json:()=>JSON.parse(text)};};return {...h,auth,packet,run};}
test('only genuine Command owner cookie can read private packet and internal expiry context never exports the cookie',async()=>{
 const h=await harness(),url='/api/gs-mail/audit/packet?purpose='+h.packet.purposeId+'&generation='+h.packet.generation;
 const req={method:'GET',headers:{cookie:cookie(h.now)}},context=h.auth.ownerSessionContext(req);assert.deepEqual(Object.keys(context).sort(),['expiresAt','sessionHash']);assert.match(context.sessionHash,/^[a-f0-9]{64}$/);assert.equal(JSON.stringify(context).includes(cookie(h.now)),false);
 for(const headers of [{cookie:''},{cookie:cookie(h.now,{email:'other@example.test'})},{authorization:'Bearer '+env.GS_COMMAND_OWNER_TOKEN},{cookie:cookie(h.now,{expires:h.now})}]){const r=await h.run(url,{headers});assert.ok([401,403].includes(r.status));assert.equal(r.text.includes('private-message'),false);}
 const r=await h.run(url);assert.equal(r.status,200);assert.equal(r.text,packetText(h.packet));assert.equal(Buffer.byteLength(r.text),Buffer.byteLength(packetText(h.packet)));assert.equal(r.headers['x-gs-packet-sha256'],packetHash(h.packet));assert.match(r.headers['cache-control'],/private, no-store/);assert.equal(r.headers['referrer-policy'],'no-referrer');assert.equal(r.headers['access-control-allow-origin'],undefined);
});
test('private literal HTML has strict CSP, visible exact UTF8 textarea and phone wrapping with no executable email markup',async()=>{
 const h=await harness(),r=await h.run('/command/messages/audit/packet?purpose='+h.packet.purposeId+'&generation='+h.packet.generation);assert.equal(r.status,200);assert.match(r.headers['content-type'],/text\/html/);assert.match(r.headers['content-security-policy'],/script-src 'none'/);assert.match(r.headers['content-security-policy'],/connect-src 'none'/);assert.match(r.text,/class="mail-body"/);assert.match(r.text,/body class="initiative-page"/);assert.equal(r.text.includes('<img src='),false);assert.equal(r.text.includes('<script>unsafe'),false);assert.match(r.text,/packet-canonical-json/);assert.match(r.text,/café 😀/);
});
test('owner mutations require same-origin, exact R3 purpose/schema, no caller actor/mode; INTERACTIVE evidence remains separate',async()=>{
 const h=await harness(),body={protocol:MAIL_AUDIT_PROTOCOL,purposeId:h.packet.purposeId,id:'owner-review-fixture-0001',reviewGeneration:h.packet.generation,reviewItems:[{itemId:h.packet.items[0].itemId,result:'REVIEWED'}],draftsRemainUnsent:true},headers={origin,'x-gs-command':'1'};
 for(const variant of [{headers:{origin:'https://invalid.test','x-gs-command':'1'},body},{headers,body:{...body,mode:'COORDINATOR'}},{headers,body:{...body,protocol:'GS-Mail-Audit-1'}}]){const r=await h.run('/api/gs-mail/audit/interactive-review',{method:'POST',...variant});assert.ok([400,401,403].includes(r.status));}
 assert.equal((await h.run('/api/gs-mail/audit/review',{method:'POST',headers,body})).status,400);
 const r=await h.run('/api/gs-mail/audit/interactive-review',{method:'POST',headers,body});assert.equal(r.status,200);assert.equal(h.store.peek().counts.INTERACTIVE,1);assert.equal(h.store.peek().counts.COORDINATOR,0);assert.equal(h.store.peek().reviews[0].actor,'owner-session');
});
