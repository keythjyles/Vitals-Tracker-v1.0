import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const BASE='https://gs-previewlock-api.onrender.com';
const PATH=/^tools-home\/tools\/command-center\/requests\/(command|chat|coordinator|pighead|engineering|distribution|turkey|analytics|storage)\/([A-Za-z0-9_-]{16,100})\.json$/;
const TRANSIENT=new Set([408,425,429,500,502,503,504]);
const sleep=ms=>new Promise(done=>setTimeout(done,ms));
class DeliveryError extends Error{
 constructor(code,{status=null,retryable=false,retryAfter=0}={}){super(code);Object.assign(this,{status,retryable,retryAfter});}
}
const code=value=>typeof value==='string'&&/^[a-z0-9_]{1,80}$/.test(value)?value:'invalid_service_response';
function providerDelay(response,at){
 const raw=response?.headers?.get?.('retry-after')?.trim();
 if(!raw)return 0;
 const seconds=Number(raw);
 if(Number.isFinite(seconds)&&seconds>=0)return seconds*1000;
 const date=Date.parse(raw);return Number.isFinite(date)?Math.max(0,date-at):0;
}
const receiptFor=(board,path,id,actor,commit)=>board?.receipts?.find(r=>r?.eventId===id&&r.requestPath===path&&r.actor===actor&&(!commit||r.commit===commit));
function kindOf(input,id){
 if(input?.schema!=='GS-Command-Request-1')throw new DeliveryError('invalid_request_source');
 if(input.operation==='read'&&input.event===undefined)return 'read';
 if(input.operation===undefined&&input.event?.id===id&&typeof input.sessionId==='string')return 'board';
 if(input.operation==='manage'&&input.event?.id===id)return 'board';
 if(['storage','initialize','finalize'].includes(input.operation))return 'opaque';
 if(input.operation==='mail_audit'&&input.protocol==='GS-Mail-Browser-Audit-3'&&/^mail-browser-purpose-[a-f0-9]{32}$/.test(input.purposeId||'')&&input.event?.id===id&&input.event?.type==='message')return 'opaque';
 throw new DeliveryError('invalid_request_source');
}
// Only public reads and the existing idempotent board reducer are replayable.
// Storage POSTs can invoke providers; neither 409 nor an unknown outcome permits replay.
export async function runBoardDelivery({env=process.env,request=fetch,writeReceipt=writeFile,
 now=Date.now,wait=sleep,log=line=>console.log(line),budgetMs=240000,maxAttempts=4}={}){
 const deadline=now()+Math.min(240000,Math.max(1,budgetMs)),receipts=[];
 const remaining=()=>Math.max(0,deadline-now());
 const options=limit=>({redirect:'error',signal:AbortSignal.timeout(Math.max(1,Math.min(limit,remaining())))});
 const delay=async(attempt,after=0)=>{
  const ms=Math.max(after,[1000,2500,5000][Math.min(attempt,2)]);
  if(ms>=remaining())return false;
  await wait(ms);return true;
 };
 async function call(url,init={},limit=90000){
  if(!remaining())throw new DeliveryError('delivery_deadline_exceeded');
  try{return await request(url,{...init,...options(limit)});}
  catch{throw new DeliveryError('delivery_transport_unavailable',{retryable:true});}
 }
 async function jsonResponse(response,fallback){
  if(!response||typeof response.json!=='function')throw new DeliveryError(fallback,{retryable:true});
  const retryAfter=providerDelay(response,now());
  let data;try{data=await response.json();}catch{throw new DeliveryError(fallback,{status:response.status,retryable:response.ok||TRANSIENT.has(response.status),retryAfter});}
  if(!response.ok){
   throw new DeliveryError(code(data?.error||fallback),{status:response.status,retryable:TRANSIENT.has(response.status),retryAfter});
  }
  return data;
 }
 async function snapshot(){
  const data=await jsonResponse(await call(BASE+'/api/gs-command/public?at='+now()),'board_snapshot_unavailable');
  if(!data||(data.rev!==null&&typeof data.rev!=='string')||!Array.isArray(data.receipts)||!data.sessions)throw new DeliveryError('invalid_board_snapshot',{retryable:true});
  return data;
 }
 async function verificationSnapshot(input){
  if(input.operation!=='mail_audit')return snapshot();
  const data=await jsonResponse(await call(BASE+'/api/gs-command/mail-health?at='+now()),'mail_audit_health_unavailable');
  if(data?.schema!=='GS-Mail-Audit-Health-3'||data.protocol!=='GS-Mail-Browser-Audit-3'||data.purposeId!==input.purposeId||!Array.isArray(data.receipts))throw new DeliveryError('mail_audit_health_invalid',{retryable:true});
  // Health is inspected only for this exact sanitized operation receipt. No
  // mailbox payload, provider ID, body/hash or cursor enters an Actions artifact.
  return {mailHealth:data,receipts:[],sessions:{}};
 }
 async function retryRead(read){
  let error;
  for(let attempt=0;attempt<maxAttempts&&remaining();attempt++){
   try{return await read();}catch(e){error=e;if(!e.retryable||attempt+1===maxAttempts)throw e;
    if(!await delay(attempt,e.retryAfter))throw new DeliveryError('retry_after_exceeds_deadline',{status:e.status});}
  }
  throw error||new DeliveryError('delivery_deadline_exceeded');
 }
 async function source(path){
  // Classification must use the same immutable commit executed by the server.
  // A stale or modified local request must never turn a storage POST replayable.
  if(!/^[a-f0-9]{40}$/.test(env.GITHUB_SHA||''))throw new DeliveryError('request_commit_missing');
  const text=await retryRead(async()=>{
   const response=await call('https://raw.githubusercontent.com/keythjyles/Vitals-Tracker-v1.0/'+env.GITHUB_SHA+'/'+path,{},20000);
   if(!response.ok)throw new DeliveryError('request_source_unavailable',{status:response.status,retryable:TRANSIENT.has(response.status),retryAfter:providerDelay(response,now())});
   try{return await response.text();}catch{throw new DeliveryError('request_source_unavailable',{retryable:true});}
  });
  if(typeof text!=='string'||Buffer.byteLength(text)>32768)throw new DeliveryError('invalid_request_source');
  try{return JSON.parse(text);}catch{throw new DeliveryError('invalid_request_source');}
 }
 async function identity(){
  let url;try{url=new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL);}catch{throw new DeliveryError('github_identity_unavailable');}
  url.searchParams.set('audience',BASE+'/gs-command');
  const data=await jsonResponse(await call(url,{headers:{authorization:'Bearer '+env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}},20000),'github_identity_unavailable');
  if(typeof data?.value!=='string'||!data.value)throw new DeliveryError('github_identity_missing');
  return data.value;
 }
 function verified(board,path,data,input){
  const actor=data.actor||(input.operation==='manage'?'owner':input.sessionId),id=data.eventId;
  return Boolean(board&&(data.operation==='initialize'?board.history?.sourceBlocks>0:
   data.operation==='finalize'?board.authority?.state==='COMMAND':
   data.operation==='mail_audit'?data.protocol==='GS-Mail-Browser-Audit-3'&&data.purposeId===input.purposeId&&data.sourceCommit===env.GITHUB_SHA&&board.mailHealth?.receipts?.some(row=>row.protocol===data.protocol&&row.purposeId===input.purposeId&&row.eventId===id&&row.actor===actor&&row.requestPath===path&&row.sourceCommit===data.sourceCommit):
   data.operation==='storage'?board.storage?.receiptIds?.includes(id):receiptFor(board,path,id,actor)));
 }
 function savedResult(path,data,board,input){
  const actor=data.actor||(input.operation==='manage'?'owner':input.sessionId),ok=verified(board,path,data,input);
  const result={path,ok,status:200,persisted:true,readbackVerified:ok,
   ...Object.fromEntries((data.operation==='mail_audit'?['idempotent','auditRev','eventId','operation','protocol','purposeId','actor','sourceCommit']:['idempotent','rev','storageRev','eventId','operation','actor','sourceCommit','receipt']).filter(k=>data[k]!==undefined).map(k=>[k,data[k]]))};
  if(!ok){result.error='independent_readback_failed';result.outcome='SAVED_UNVERIFIED';}
  if(ok&&data.operation==='mail_audit'){
   const row=board.mailHealth.receipts.find(row=>row.purposeId===input.purposeId&&row.actor===actor&&row.eventId===data.eventId&&row.sourceCommit===data.sourceCommit&&row.requestPath===path);
   if(['PREPARING','SCANNING','BODY_READY','REVIEW_REQUIRED','WRITE_UNKNOWN','INCOMPLETE','CYCLE_COMPLETE','STOPPED','EXPIRED'].includes(row?.status))result.auditState=row.status;
   if(['COORDINATOR','INTERACTIVE'].includes(row?.mode))result.reviewMode=row.mode;
   if(Array.isArray(row?.processedItems)&&row.processedItems.length<=10&&row.processedItems.every(x=>/^mail-item-[a-f0-9]{32}$/.test(x?.itemId||'')&&['REVIEWED','SECURITY_METADATA_REVIEWED','INCOMPLETE'].includes(x.result)))result.processedItems=row.processedItems.map(x=>({itemId:x.itemId,result:x.result}));
   if(typeof row?.reviewGeneration==='string'&&/^mail-browser-generation-[a-f0-9]{32}$/.test(row.reviewGeneration))result.reviewGeneration=row.reviewGeneration;
  }
  if(board?.sessions?.[actor])result.savedSession=board.sessions[actor];
  return result;
 }
 async function deliver(path){
  const match=typeof path==='string'&&path.match(PATH);
  if(!match)return {path:typeof path==='string'?path:null,ok:false,error:'invalid_board_request_path',postAttempts:0};
  const input=await source(path),kind=kindOf(input,match[2]),safe=kind==='board'||kind==='read';
  const actor=input.operation==='manage'?'owner':input.sessionId;
  let postAttempts=0,last;
  const reconcile=current=>{
   if(kind!=='board'||!postAttempts||!receiptFor(current,path,match[2],actor,env.GITHUB_SHA))return null;
   return {...savedResult(path,{persisted:true,eventId:match[2],operation:input.event.type,actor,sourceCommit:env.GITHUB_SHA,rev:current.rev},current,input),reconciled:true,postAttempts};
  };
  for(let attempt=0;attempt<maxAttempts&&remaining();attempt++){
   let current;
   try{current=await retryRead(snapshot);}catch(e){last=e;break;}
   // Public receipts cover only recent events. Absence never proves no effect.
   // Exact commit/path/actor evidence can reconcile this original POST.
   const recovered=reconcile(current);if(recovered)return recovered;
   let data;
   try{
    const token=await retryRead(identity); // Refresh identity on each actual attempt.
    if(!remaining())throw new DeliveryError('delivery_deadline_exceeded');
    postAttempts++;
    data=await jsonResponse(await call(BASE+'/api/gs-command/github',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({path,rev:current.rev})},60000),'invalid_service_response');
    if(data?.persisted!==true)throw new DeliveryError('board_persistence_unverified',{retryable:true});
   }catch(e){
    last=e;
    if((e.status===409&&e.message==='reload_required'&&safe)||e.retryable&&safe){
     if(attempt+1<maxAttempts&&remaining()){
      if(await delay(attempt,e.retryAfter))continue;
      last=new DeliveryError('retry_after_exceeds_deadline',{status:e.status});
     }
    }
    break;
   }
   if(data.operation==='read'){
    if(!data.boardSnapshot)return {path,ok:false,error:'read_snapshot_missing',postAttempts};
    log(JSON.stringify({type:'GS-Command-Public-Read-1',path,eventId:data.eventId,board:data.boardSnapshot}));
    return {path,ok:true,persisted:true,idempotent:true,eventId:data.eventId,operation:'read',rev:data.rev,postAttempts};
   }
   // Accepted writes retry verification GETs only, never the POST.
   let board=null;try{
    await retryRead(async()=>{board=await verificationSnapshot(input);if(!verified(board,path,data,input))throw new DeliveryError('independent_readback_failed',{retryable:true});});
   }catch{}
   return {...savedResult(path,data,board,input),postAttempts};
  }
  if(kind==='board'&&postAttempts&&remaining()){
   try{const recovered=reconcile(await retryRead(snapshot));if(recovered)return recovered;}catch{}
  }
  return {path,ok:false,status:last?.status||null,error:code(last?.message||'delivery_deadline_exceeded'),postAttempts,
   outcome:postAttempts?'UNVERIFIED':'NOT_ATTEMPTED',retryAllowed:false};
 }
 let paths;
 try{paths=JSON.parse(env.GS_REQUEST_PATHS||'[]');if(!Array.isArray(paths)||paths.length>300)throw Error();}
 catch{receipts.push({path:null,ok:false,error:'invalid_request_paths',postAttempts:0,outcome:'NOT_ATTEMPTED'});paths=[];}
 for(const path of paths){
  let result;
  try{result=await deliver(path);}catch(e){result={path:typeof path==='string'?path:null,ok:false,status:e.status||null,error:code(e.message),postAttempts:0,outcome:'NOT_ATTEMPTED'};}
  receipts.push(result);log(JSON.stringify(result));
 }
 const report={schema:'GS-Command-Delivery-1',commit:env.GITHUB_SHA,runId:env.GITHUB_RUN_ID,receipts};
 await writeReceipt('gs-command-receipts.json',JSON.stringify(report,null,2)+'\n');
 return report;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const report=await runBoardDelivery();if(report.receipts.some(r=>!r.ok))process.exitCode=1;
}
