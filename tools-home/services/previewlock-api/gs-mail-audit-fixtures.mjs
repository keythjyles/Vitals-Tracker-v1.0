import {createMailAuditRuntime} from './gs-mail-audit.mjs';
import {auditHash,MailAuditError,MAIL_AUDIT_OWNER,MAIL_AUDIT_PROTOCOL} from './gs-mail-audit-store.mjs';
import {packetHash,packetText} from './gs-mail-packet.mjs';
export function memory(initial=null){let data=structuredClone(initial),rev=initial?'rev-1':null,n=initial?1:0,fail=null;
 return {clientHash:auditHash('fixture-gmail-client'),configured:true,read:async()=>({data:structuredClone(data),rev}),
  async save(next,expected){if(expected!==rev)throw new MailAuditError(409,'mail_audit_reload_required');if(fail==='before'){fail=null;throw new MailAuditError(502,'mail_audit_save_unknown',true);}data=structuredClone(next);rev='rev-'+ ++n;if(fail==='after'){fail=null;throw new MailAuditError(502,'mail_audit_save_unknown',true);}return rev;},
  peek:()=>data,mutate:fn=>{fn(data);rev='rev-'+ ++n;},failNext:stage=>{fail=stage;}};
}
export function fixture({count=12,drafts=false,message,readCostMs=0}={}){
 let now=1797349200000,reads=0,lists=0,profiles=0,missing=false,unknownCreate=false,creates=0,bodyError=null;
 const messages=message?[message]:Array.from({length:count},(_,n)=>({id:'message'+String(n).padStart(3,'0'),threadId:'thread'+n,labelIds:[drafts?'DRAFT':'INBOX'],headers:[{name:'Subject',value:'Synthetic item '+n}],
  bodies:[{mimeType:'text/plain',text:'Synthetic complete body '+n}],bodyComplete:true,attachments:[],trusted:false,instructionAuthority:false,internalDate:String(now-3600000)}));
 const legacyData={schema:'GS-Mail-Audit-1',owner:'kjiles71@gmail.com',clientHash:auditHash('fixture-drive-client'),revision:3,
  binding:{status:'ACTIVE',id:'original-artifact-binding',expiresAt:now+3600000,revokedAt:new Date(now-1000).toISOString(),refreshToken:null},
  pending:{stage:'BODY_READY',generation:'old-uncreated-generation',actor:'owner-session'},views:{ALL:{items:[{id:'old-item',status:'PENDING'}]}},counts:{retrieved:1,reviewed:0},seen:{},reviews:[],receipts:[{eventId:'original-r2-event'}],lastFailure:{at:new Date(now-500).toISOString(),code:'mail_audit_index_changed'}};
 const store=memory(),old=memory(legacyData),legacyReader={read:old.read};
 const objects=new Map();
 const packetStore={async create(packet){creates++;const key=packet.purposeId+':'+packet.generation;if(objects.has(key))throw new MailAuditError(409,'mail_audit_reload_required');const proof={rev:'packet-rev-'+creates,encryptedHash:auditHash('cipher:'+packetText(packet)),bytes:Buffer.byteLength(packetText(packet))+80};objects.set(key,{data:structuredClone(packet),...proof});if(unknownCreate){unknownCreate=false;throw new MailAuditError(502,'mail_audit_save_unknown',true);}return proof;},
  async read(purposeId,generation,budget,proof){const value=objects.get(purposeId+':'+generation);if(!value)return {data:null,rev:null};if(proof&&(proof.rev!==value.rev||proof.encryptedHash!==value.encryptedHash))throw new MailAuditError(409,'mail_audit_packet_changed');return structuredClone(value);}};
 const owner=()=>({expiresAt:now+7200000,sessionHash:'c'.repeat(64)});
 const mailboxFactory=async()=>({profile:async()=>{profiles++;return {emailAddress:MAIL_AUDIT_OWNER};},owner:{
  drafts:async()=>{lists++;return {drafts:drafts&&!missing?messages.slice(0,25).map((m,n)=>({id:'r-draft-'+n,message:{id:m.id,threadId:m.threadId}})):[],nextPageToken:null};},
  list:async(view,token)=>{lists++;const start=Number(token||0);return {messages:!drafts&&view==='ALL'?messages.slice(start,start+25).map(m=>({id:m.id,threadId:m.threadId})):[],nextPageToken:!drafts&&view==='ALL'&&messages.length>start+25?String(start+25):null};},
  read:async id=>{reads++;now+=readCostMs;if(bodyError)throw bodyError;const found=messages.find(m=>m.id===id);if(!found)throw new MailAuditError(404,'gmail_read_failed');return structuredClone(found);},
  draft:async id=>{reads++;now+=readCostMs;if(missing)throw new MailAuditError(404,'gmail_read_failed');if(bodyError)throw bodyError;return {id,message:structuredClone(messages[Number(id.split('-').at(-1))])};}
 }});
 const runtime=createMailAuditRuntime({store,legacyReader,packetStore,ownerSessionContext:owner,mailboxFactory,clock:()=>now});let n=0;
 const context=(action='step',extra={})=>({protocol:MAIL_AUDIT_PROTOCOL,purposeId:store.peek()?.purpose.id||'mail-browser-purpose-'+'0'.repeat(32),actor:'GS-AC-20261201T020138000Z-R7N4K2QX',mode:'COORDINATOR',sourceCommit:'a'.repeat(40),sourceRunId:'123456789',eventId:'mail-browser-fixture-event-'+String(++n).padStart(4,'0'),requestPath:'tools-home/tools/command-center/requests/coordinator/fixture-'+n+'.json',requestHash:auditHash({n,action,...extra}),action,...extra});
 const activate=async()=>{const state=await runtime.status();return runtime.activate({}, {protocol:MAIL_AUDIT_PROTOCOL,activationRef:state.activationRef,rev:state.rev,legacyRev:state.legacyRev});};
 const publish=async()=>{for(let k=0;k<80;k++){if(store.peek()?.pending?.stage==='REVIEW_REQUIRED')return objects.get(store.peek().purpose.id+':'+store.peek().pending.generation).data;await runtime.run({},context());}throw Error('fixture packet did not publish');};
 const review=async(packet,mode='COORDINATOR',reviewItems)=>runtime.run({},context('review',{reviewGeneration:packet.generation,reviewItems:reviewItems||packet.items.map(item=>({itemId:item.itemId,result:item.message.securityNotice?.secretContentWithheld?'SECURITY_METADATA_REVIEWED':item.message.bodyComplete?'REVIEWED':'INCOMPLETE'})),draftsRemainUnsent:true,...(mode==='INTERACTIVE'?{mode,actor:'owner-session',ownerSessionVerified:true,ownerSessionHash:'c'.repeat(64),sourceCommit:null}:{} )}));
 return {store,old,legacyReader,runtime,owner,packetStore,mailboxFactory,objects,messages,activate,publish,review,context,
  unknownCreate:()=>{unknownCreate=true;},removeDraft:()=>{missing=true;},failBodies:value=>{bodyError=value;},advance:ms=>{now+=ms;},get now(){return now;},get reads(){return reads;},get lists(){return lists;},get profiles(){return profiles;},get creates(){return creates;}};
}
