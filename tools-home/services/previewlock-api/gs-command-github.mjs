import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {applyEvent,emptyLedger,createCommandStore,validateLedger,CommandError,fail,readJson,json,SESSION_ID,ROLES} from './gs-command.mjs';
import {importBoard} from './gs-command-import.mjs';
import {verifyCommandGithubIdentity,REPOSITORY} from './gs-command-github-identity.mjs';
import {PRODUCTION_EVENTS, productionView} from './gs-production.mjs';
import {StorageRuntimeError} from './storage-runtime.mjs';
import {METHOD_EVENTS, methodsView} from './gs-methods.mjs';
import {createInstructionReader} from './gs-command-instructions.mjs';
import {authorizeMailAudit} from './gs-mail-audit.mjs';
import {auditAwait,auditBudget,MailAuditError} from './gs-mail-audit-store.mjs';
const readCanonicalInstructions=createInstructionReader();
export const HELPERS=Object.freeze({
 coordinator:{role:'00',id:'6b0d936a65a48191bdf9d232a41e426e'},
 pighead:{role:'01',id:'Automation_19fd9f1312908191a14b818e3cc64da7'},
 engineering:{role:'02',id:'Automation_7ebde98803f48191b502df06cf696bd9'},
 distribution:{role:'03',id:'Automation_ce7f857340408191b2b8aaa5debbfd60'},
 turkey:{role:'04',id:'Automation_175571b5dff081919f4a6cbf0bc5fa25'},
 analytics:{role:'05',id:'Automation_b88fcf6b34388191a53721a624c7ea7b'},
 storage:{role:'00',id:'Automation_69a3147511408191a0cc3b00a5c89c2c'}
});
export const REQUEST_ROOT='tools-home/tools/command-center/requests/';
export const LEGACY='https://chatgpt.com/space/page_7956e682ca0c8191a1bd33ca5299464c';
export const COMMAND='https://gs-previewlock-api.onrender.com/command/';
const allowed=new Set(['register','checkin','message','acknowledge','handoff','assign','retire',...PRODUCTION_EVENTS,...METHOD_EVENTS]);
const own=(o,k)=>Object.hasOwn(o,k);
const clean=(obj,keys)=>Object.fromEntries(keys.filter(k=>obj[k]!==undefined).map(k=>[k,structuredClone(obj[k])]));
export function publicBoard(state,rev,instructions=''){
 validateLedger(state);
 const policy=typeof instructions==='string'?{text:instructions,source:'injected:tools-home/tools/command-center/OPERATING_INSTRUCTIONS.md',state:'INJECTED',observedAt:null}:instructions;
 instructions=policy.text;
 const tasks=Object.fromEntries(Object.entries(state.tasks).map(([id,t])=>{
  const ref=t.history?.[0]?.source?.blockId;
  const source=state.imports?.[0]?.snapshot?.content?.blocks?.find(b=>b.id===ref);
  return [id,{...clean(t,['ownerId','role','status','assignedAt']),description:source?.markdown||''}];
 }));
 const events=state.events.filter(e=>['message','handoff','acknowledge','decision'].includes(e.input.type)&&!e.input.privateTo).slice(-80)
  .map(e=>({id:e.id,actor:e.actor,at:e.at,input:clean(e.input,['type','text','task','toSessionId','messageId','status'])}));
 const sessions=Object.fromEntries(Object.entries(state.sessions).map(([id,s])=>[id,{...clean(s,['id','role','workerType','label','status','lastCheckin','summary','blockers','nextAction','lastCompletion']),
  ...(s.workerType==='scheduled'?{automationId:s.sessionRef}:{})}]));
 const receipts=state.events.filter(e=>e.receipt?.kind==='github-oidc').slice(-200).map(e=>({eventId:e.id,type:e.input.type,actor:e.actor,at:e.at,...e.receipt}));
 return {schema:2,rev,authority:state.authority||{state:'LEGACY',url:LEGACY},sessions,tasks,events,receipts,instructions,
  instructionPolicy:{sha256:createHash('sha256').update(instructions).digest('hex'),bytes:Buffer.byteLength(instructions),source:policy.source,state:policy.state,observedAt:policy.observedAt,...(policy.refreshFailure?{refreshFailure:policy.refreshFailure}:{})},
  methods:methodsView(state),production:productionView(state),storageJobs:state.storageJobs || [],
  history:{sourceBlocks:state.imports?.[0]?.snapshot?.content?.blocks?.length||0,retained:true},
  access:{writeProtocol:'github-oidc',requests:REQUEST_ROOT,branch:'gs-command-center-r1',helpers:HELPERS}};
}
export async function loadInitialImport(){
 const input=JSON.parse(await readFile(new URL('../../tools/command-center/migration/source-r7.json',import.meta.url),'utf8'));
 input.sourceDigests=Object.fromEntries(input.snapshot.content.blocks.map(b=>[b.id,{providerHash:b.hash,sha256:createHash('sha256').update(b.markdown).digest('hex')}]));
 return input;
}
function principalFor(state,slug,input){
 const event=input.event;
 if(!event||!allowed.has(event.type)||!SESSION_ID.test(input.sessionId||''))fail(400,'invalid_board_request');
 let role,type,ref;
 if(own(HELPERS,slug)){
  const h=HELPERS[slug];if(input.automationId!==h.id)fail(403,'automation_mismatch');
  role=h.role;type='scheduled';ref=h.id;
  if(slug==='storage'&&!['register','checkin','message','acknowledge',...METHOD_EVENTS.filter(t=>t!=='methods_activate')].includes(event.type))fail(403,'storage_support_only');
  if(!['register','checkin','message','acknowledge',...METHOD_EVENTS.filter(t=>t!=='methods_activate'),...PRODUCTION_EVENTS.filter(t=>!['production_start','production_reviewer'].includes(t))].includes(event.type))fail(403,'support_only_worker');
  if(PRODUCTION_EVENTS.includes(event.type)&&event.supportOnly!==true)fail(403,'support_only_worker');
 }else if(slug==='chat'){
  const s=state.sessions[input.sessionId];
  if(s){role=s.role;type=s.workerType;ref=s.sessionRef;}
  else{if(event.type!=='register'||!ROLES.includes(event.role)||!['chat','implementation'].includes(event.workerType))fail(403,'registration_required');role=event.role;type=event.workerType;ref=event.sessionRef;}
 }else fail(403,'invalid_board_sender');
 const actor={kind:'worker',sessionId:input.sessionId,role,workerType:type,scopes:['command.read','command.write'],auth:'github-owner-delegation'};
 if(event.type==='register'&&(event.sessionId!==actor.sessionId||event.role!==role||event.workerType!==type||event.sessionRef!==ref))fail(403,'identity_mismatch');
 if(type!=='chat'&&event.task&&event.type==='checkin'&&event.supportOnly!==true)fail(403,'support_only_worker');
 return actor;
}
export function applyGithubBoardRequest(state,input,source,initial,now=new Date().toISOString()){
 validateLedger(state);
 if(source.actorId!=='251250579')fail(403,'github_owner_required');
 const m=source.path.match(/^tools-home\/tools\/command-center\/requests\/(command|chat|coordinator|pighead|engineering|distribution|turkey|analytics|storage)\/([A-Za-z0-9_-]{16,100})\.json$/);
 if(!m||input?.schema!=='GS-Command-Request-1')fail(400,'invalid_request_file');
 const slug=m[1];
 if(slug==='command'){
  if(input.operation==='manage'){
   const operator=state.sessions[input.sessionId];
   if(input.sessionId!=='GS-A0-20261201T093044453Z-Z2IL7GL3'||operator?.role!=='00'||operator.workerType!=='implementation'||operator.status==='RETIRED'||
    !input.event||!['assign','message','decision'].includes(input.event.type)||input.event.id!==m[2]||
    typeof input.event.authorizationRef!=='string'||!input.event.authorizationRef.trim())fail(403,'command_operator_denied');
   const next=applyEvent(state,input.event,{kind:'owner'},now);
   if(next!==state)next.events.at(-1).receipt={kind:'github-oidc',commit:source.commit,runId:source.runId,requestPath:source.path,
    delegatedBy:'github-repository-owner',requestedBy:input.sessionId};
   return {next,eventId:input.event.id,actor:'owner',operation:input.event.type};
  }
  if(!['initialize','finalize'].includes(input.operation)||input.event!==undefined)fail(403,'invalid_migration_operation');
  if(input.operation==='initialize'){
   if(!initial)fail(503,'migration_source_missing');
   const next=importBoard(state,initial,{kind:'owner'},now);
   return {next,eventId:initial.id,actor:'owner',operation:'initialize'};
  }
  if(!state.imports.length)fail(409,'history_required');
  const ready=Object.values(HELPERS).every(h=>state.events.some(e=>e.input.type==='checkin'&&e.receipt?.automationId===h.id&&e.receipt?.kind==='github-oidc'&&state.sessions[e.actor]?.workerType==='scheduled'&&state.sessions[e.actor]?.sessionRef===h.id));
  if(!ready)fail(409,'helper_acceptance_incomplete');
  if(state.authority?.state==='COMMAND')return {next:state,eventId:state.authority.eventId,actor:'owner',operation:'finalize'};
  const event={id:m[2],type:'decision',status:'RESOLVED',text:'GS 00 cutover: this Command Center is the canonical operations board. Existing identities, owners and history retained. Original Space board is the migration archive.'};
  const next=applyEvent(state,event,{kind:'owner'},now);
  next.authority={state:'COMMAND',url:COMMAND,previous:LEGACY,at:now,eventId:event.id,authorizationRef:'Owner directed GS 00 to finish existing work setup; all existing helpers verified before cutover.'};
  return {next,eventId:event.id,actor:'owner',operation:'finalize'};
 }
 const actor=principalFor(state,slug,input);
 if(input.event.id!==m[2])fail(400,'event_path_mismatch');
 const next=applyEvent(state,input.event,actor,now);
 if(next!==state){
  const entry=next.events.at(-1);
  entry.receipt={kind:'github-oidc',commit:source.commit,runId:source.runId,requestPath:source.path,
   ...(own(HELPERS,slug)?{automationId:HELPERS[slug].id}:{}),delegatedBy:'github-repository-owner'};
 }
 return {next,eventId:input.event.id,actor:actor.sessionId,operation:input.event.type};
}
async function sourceRequest(path,identity,request=fetch){
 if(typeof path!=='string'||!/^tools-home\/tools\/command-center\/requests\/[a-z]+\/[A-Za-z0-9_-]{16,100}\.json$/.test(path))fail(400,'invalid_request_path');
 const response=await request('https://raw.githubusercontent.com/'+REPOSITORY+'/'+identity.commit+'/'+path,{redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok)fail(502,'github_source_unavailable');
 const text=await response.text();if(Buffer.byteLength(text)>32768)fail(413,'request_too_large');
 try{return JSON.parse(text);}catch{fail(400,'invalid_request_json');}
}
export function createGithubBoardBridge(getToken,{store=createCommandStore(getToken),verify=verifyCommandGithubIdentity,readSource=sourceRequest,loadImport=loadInitialImport,storageRuntime=null,mailAudit=null,clock=Date.now,
 getInstructions=readCanonicalInstructions}={}){
 return async function(req,res,url){
  if(url.pathname==='/api/gs-command/mail-health'){
   if(req.method!=='GET')return json(res,405,{error:'method_not_allowed'});
   if(!mailAudit)return json(res,503,{error:'mail_audit_not_configured'});
   try{return json(res,200,await mailAudit.health());}catch{return json(res,502,{error:'mail_audit_health_unavailable'});}
  }
  if(url.pathname==='/api/gs-command/methods'){
   if(req.method!=='GET')return json(res,405,{error:'method_not_allowed'});
   try{const current=await store.read();return json(res,200,{rev:current.rev,...methodsView(current.ledger)});}catch{return json(res,502,{error:'methods_snapshot_unavailable'});}
  }
  if(url.pathname==='/api/gs-command/public'){
   if(!['GET','HEAD'].includes(req.method))return json(res,405,{error:'method_not_allowed'});
   try{const current=await store.read();const view=publicBoard(current.ledger,current.rev,await getInstructions());
    if(storageRuntime){try{view.storage=await storageRuntime.snapshot(current.ledger);}catch{view.storage={status:'UNAVAILABLE',error:'storage_snapshot_unavailable'};}}
    return json(res,200,view);}
   catch{return json(res,502,{error:'command_public_unavailable'});}
  }
  if(url.pathname==='/api/gs-command/storage/assets'){
   if(req.method!=='GET')return json(res,405,{error:'method_not_allowed'});
   if(!storageRuntime)return json(res,503,{error:'storage_not_configured'});
   try{return json(res,200,await storageRuntime.query(url));}catch{return json(res,502,{error:'storage_query_unavailable'});}
  }
  if(url.pathname!=='/api/gs-command/github')return false;
  if(req.method!=='POST')return json(res,405,{error:'method_not_allowed'});
  const requestStartedAt=clock();
  try{
   let identity;try{identity=await verify(req.headers.authorization);}catch{fail(401,'unauthorized');}
   const body=await readJson(req),input=await readSource(body.path,identity);
   if(input.operation==='mail_audit'){
    if(!mailAudit)fail(503,'mail_audit_not_configured');
    const elapsed=clock()-requestStartedAt;
    if(elapsed>=45000)fail(503,'mail_audit_deadline');
    const budget=auditBudget({clock,milliseconds:45000-elapsed});
    try{
     const current=await auditAwait(store.read(),budget.signal),source={...identity,path:body.path};
     const context=authorizeMailAudit(input,{board:current.ledger,source});
     return json(res,200,await mailAudit.run(input,context,{budget}));
    }finally{budget.close();}
   }
   const current=await store.read();
   if(input.operation==='read'){
    const part=body.path.slice(REQUEST_ROOT.length).split('/')[0];
    if(identity.actorId!=='251250579'||input.schema!=='GS-Command-Request-1'||input.event!==undefined||
     (part!=='chat'&&(!own(HELPERS,part)||input.automationId!==HELPERS[part].id)))fail(403,'invalid_read_request');
    return json(res,200,{persisted:true,idempotent:true,operation:'read',eventId:body.path.split('/').at(-1).slice(0,-5),rev:current.rev,
     boardSnapshot:publicBoard(current.ledger,current.rev,await getInstructions())});
   }
   if(input.operation==='storage'){
    if(!storageRuntime)fail(503,'storage_not_configured');
    if(identity.actorId!=='251250579'||input.schema!=='GS-Command-Request-1')fail(403,'storage_actor_denied');
    const match=body.path.match(/^tools-home\/tools\/command-center\/requests\/(chat|storage)\/([A-Za-z0-9_-]{16,100})\.json$/);
    if(!match||input.event?.id!==match[2]||input.event?.type!=='message')fail(400,'invalid_storage_request');
    const actor=principalFor(current.ledger,match[1],input),self=current.ledger.sessions[actor.sessionId];
    const implementation=['GS-A0-20261206T182651299Z-XCSXGF7M','GS-A0-20261201T093044453Z-Z2IL7GL3'];
    if(!self||self.status==='RETIRED'||(match[1]==='chat'&&!implementation.includes(actor.sessionId))||
      (match[1]==='storage'&&(self.workerType!=='scheduled'||self.sessionRef!==HELPERS.storage.id)))fail(403,'storage_actor_denied');
    return json(res,200,await storageRuntime.run(input,{actor,board:current.ledger,source:{...identity,path:body.path}}));
   }
   const initial=input.operation==='initialize'?await loadImport():null;
   const change=applyGithubBoardRequest(current.ledger,input,{...identity,path:body.path},initial);
   if(change.next===current.ledger)return json(res,200,{persisted:true,idempotent:true,rev:current.rev,eventId:change.eventId,operation:change.operation});
   if(!own(body,'rev')||body.rev!==current.rev)fail(409,'reload_required');
   const rev=await store.save(change.next,current.rev);
   return json(res,200,{persisted:true,rev,eventId:change.eventId,operation:change.operation,actor:change.actor,sourceCommit:identity.commit});
  }catch(e){const known=e instanceof CommandError || (e instanceof StorageRuntimeError && /^storage_[a-z0-9_]+$/.test(e.message)) || (e instanceof MailAuditError && /^(?:mail_|gmail_)[a-z0-9_]+$/.test(e.message));return json(res,known?e.status:502,{error:known?e.message:'github_board_unavailable',...(e instanceof MailAuditError&&e.uncertain?{retryAllowed:false,outcome:'UNKNOWN'}:{})});}
 };
}

