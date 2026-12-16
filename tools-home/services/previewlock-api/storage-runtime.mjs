import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {DEFAULT_STORAGE_POLICY,classifyAsset,planCleanup,summarizeStorage,reconcileCompletions} from './storage-lifecycle.mjs';

export const STORAGE_ROOT='/Grill Sergeant/Storage Management';
export const STORAGE_PATH=STORAGE_ROOT+'/index.json';
const SCHEMA='GS-Storage-1', API='https://api.dropboxapi.com/2/', CONTENT='https://content.dropboxapi.com/2/';
const GS=/^\/Grill Sergeant(?:\/|$)/i;
const PRIVATE=/(?:^|[\\/])(?:VA Claims|Medical Records|Legal Records|Financial Records|Family Photos|Personal Documents)(?:[\\/]|$)|(?:Mom_and_James|Family_Portrait|KeythChat_Family_Contacts)/i;
const PRIVATE_TYPES=new Set(['medical','medical-record','legal','legal-record','personal','personal-document','family','family-photo','financial','financial-record','household','conversation','conversation-history']);
const EVENT=/^[A-Za-z0-9_-]{16,100}$/;
const clone=v=>structuredClone(v), hash=v=>createHash('sha256').update(typeof v==='string'?v:JSON.stringify(v)).digest('hex');
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v), list=v=>Array.isArray(v)?v:[];
const safeBytes=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const iso=clock=>new Date(clock()).toISOString();
const assetKey=a=>a.provider+':'+a.providerId;
const unsafeKey=v=>['__proto__','prototype','constructor'].includes(v);
function locationURL(value){
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&/^(?:chatgpt\.com|drive\.google\.com|docs\.google\.com|(?:www\.)?dropbox\.com|github\.com|keythjyles\.github\.io)$/.test(u.hostname)?u.href:null;}catch{return null;}
}
function empty(){return {schema:SCHEMA,assets:{},providers:{},projects:{},transactions:{},jobs:[],operations:{},scans:{},observations:[],policy:{...DEFAULT_STORAGE_POLICY},updatedAt:null};}
export class StorageRuntimeError extends Error{constructor(status,code){super(code);this.status=status;}}
const fail=(status,code)=>{throw new StorageRuntimeError(status,code);};
function validate(record){
 if(!obj(record)||record.schema!==SCHEMA||!['assets','providers','projects','transactions','operations','scans'].every(k=>obj(record[k]))||!Array.isArray(record.jobs)||!Array.isArray(record.observations))fail(502,'storage_index_invalid');
 return record;
}
function publicAsset(a){
 if(a.scope!=='GS'||a.personal===true||a.household===true||PRIVATE_TYPES.has(a.recordType)||PRIVATE.test((a.location||'')+'/'+(a.name||'')))return null;
 const keys=['assetId','provider','providerId','name','location','sizeBytes','mimeType','hash','hashes','projectIds','category','productionVersion','reusable','dependencies','retentionStatus','publicationAssociation','state','classificationVerified','classificationEvidence','classifiedAt','temporaryKind','dependencyFirstVerifiedAt','dependencyVerifiedAt','dependenciesVerified','scope','rev','observedAt','assetRole','preservationVerified'];
 const result=Object.fromEntries(keys.filter(k=>a[k]!==undefined).map(k=>[k,clone(a[k])]));
 const link=locationURL(a.locationUrl||a.url);if(link)result.locationUrl=link;
 return result;
}
function normalAsset(input){
 if(!obj(input)||typeof input.assetId!=='string'||!input.assetId||unsafeKey(input.assetId)||typeof input.provider!=='string'||!input.provider||unsafeKey(input.provider)||typeof input.providerId!=='string'||!input.providerId||input.scope!=='GS'||typeof input.location!=='string'||typeof input.name!=='string'||!publicAsset(input))fail(400,'storage_gs_asset_required');
 if(input.sizeBytes!==null&&safeBytes(input.sizeBytes)===null)fail(400,'storage_invalid_asset_size');
 const a=clone(input), c=classifyAsset(a);a.category=c.category;
 return a;
}
function publicProvider(p){
 const keys=['totalStorageUsedBytes','availableCapacityBytes','capacityBytes','observedAt','indexComplete','access','scope','indexedFileCount','indexedKnownBytes','unknownSizeFiles','quotaEvidence','accessGaps','fileTypes','largestGsConcentrations','scanCursorPresent','inventoryTotals'];
 const result=Object.fromEntries(keys.filter(k=>p[k]!==undefined).map(k=>[k,clone(p[k])]));
 for(const key of ['totalStorageUsedBytes','availableCapacityBytes','capacityBytes','indexedFileCount','indexedKnownBytes','unknownSizeFiles'])if(key in result)result[key]=safeBytes(result[key]);
 if(obj(result.inventoryTotals)){const t=result.inventoryTotals;result.inventoryTotals={files:safeBytes(t.files),knownBytes:safeBytes(t.knownBytes),unknownSizeFiles:safeBytes(t.unknownSizeFiles),complete:t.complete===true};}
 return result;
}

/** Private durable catalog. A successful save includes exact revision-byte readback. */
export function createStorageStore(getToken,{request=fetch}={}){
 async function call(url,init={}){
  return request(url,{...init,headers:{authorization:'Bearer '+await getToken(),...init.headers},signal:AbortSignal.timeout(30000),redirect:'error'});
 }
 async function read(){
  const response=await call(CONTENT+'files/download',{method:'POST',headers:{'dropbox-api-arg':JSON.stringify({path:STORAGE_PATH})}});
  if(!response.ok){
   const result=await response.json().catch(()=>null);
   if(response.status===409&&result?.error?.['.tag']==='path'&&result.error.path?.['.tag']==='not_found')return {record:empty(),rev:null};
   fail(502,'storage_index_read_failed');
  }
  const metadata=JSON.parse(response.headers.get('dropbox-api-result')||'{}');
  if(!metadata.rev||metadata.path_lower!==STORAGE_PATH.toLowerCase())fail(502,'storage_index_identity_invalid');
  return {record:validate(await response.json()),rev:metadata.rev};
 }
 async function save(record,rev){
  validate(record);
  if(rev===null){
   const mk=await call(API+'files/create_folder_v2',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({path:STORAGE_ROOT,autorename:false})});
   if(!mk.ok){const value=await mk.json().catch(()=>null);if(!(mk.status===409&&value?.error?.['.tag']==='path'&&value.error.path?.['.tag']==='conflict'&&value.error.path.conflict?.['.tag']==='folder'))fail(502,'storage_folder_create_failed');}
  }
  const body=JSON.stringify(record), args={path:STORAGE_PATH,mode:rev?{'.tag':'update',update:rev}:{'.tag':'add'},autorename:false,strict_conflict:true,mute:true};
  let response;try{response=await call(CONTENT+'files/upload',{method:'POST',headers:{'content-type':'application/octet-stream','dropbox-api-arg':JSON.stringify(args)},body});}catch{fail(502,'storage_save_outcome_unknown');}
  if(!response.ok)fail(response.status===409?409:502,response.status===409?'storage_reload_required':'storage_save_failed');
  const receipt=await response.json().catch(()=>null);
  if(!receipt?.rev||receipt.path_lower!==STORAGE_PATH.toLowerCase()||receipt.size!==Buffer.byteLength(body))fail(502,'storage_save_receipt_invalid');
  let verify;try{verify=await call(CONTENT+'files/download',{method:'POST',headers:{'dropbox-api-arg':JSON.stringify({path:'rev:'+receipt.rev})}});}catch{fail(502,'storage_save_readback_unknown');}
  if(!verify.ok||await verify.text()!==body)fail(502,'storage_save_readback_failed');
  return receipt.rev;
 }
 return {read,save};
}

/** Authentication is supplied by the existing owner-attested Command bridge. */
export function createStorageRuntime(getToken,{request=fetch,store=createStorageStore(getToken,{request}),clock=Date.now}={}){
 let queue=Promise.resolve(),cached=null,snapshotLoad=null;
 const serial=fn=>{const pending=queue.then(fn,fn);queue=pending.catch(()=>{});return pending;};
 async function provider(path,body){
  let response;try{response=await request(API+path,{method:'POST',headers:{authorization:'Bearer '+await getToken(),'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(25000),redirect:'error'});}catch{fail(502,'storage_provider_outcome_unknown');}
  const result=await response.json().catch(()=>null);
  if(!response.ok){const error=new StorageRuntimeError(response.status===409?409:502,'storage_provider_request_failed');error.providerStatus=response.status;error.providerResult=result;throw error;}
  return result;
 }
 async function quota(){
  try{const q=await provider('users/get_space_usage',null),used=safeBytes(q.used),capacity=safeBytes(q.allocation?.allocated);
   return {totalStorageUsedBytes:used,capacityBytes:capacity,availableCapacityBytes:used!==null&&capacity!==null?Math.max(0,capacity-used):null,observedAt:iso(clock),quotaEvidence:'Dropbox users/get_space_usage response'};
  }catch{return {totalStorageUsedBytes:null,capacityBytes:null,availableCapacityBytes:null,observedAt:iso(clock),quotaEvidence:'Account quota unavailable to existing server grant'};}
 }
 function reconcile(record,board){
  const live={...board?.tasks,...board?.production?.batches};
  for(const [id,p] of Object.entries(record.projects))if(live[id]&&live[id].status&&!['DONE','COMPLETE','COMPLETED'].includes(String(live[id].status).toUpperCase())){
   p.status=live[id].status;p.completionVerified=false;p.retentionHold='Live board project is active or no longer complete';
  }
  const result=reconcileCompletions({production:board?.production,tasks:{...record.projects,...board?.tasks},previousJobs:record.jobs,now:iso(clock)});record.jobs=result.jobs;
  return result.created;
 }
 function summary(record,board){
  const assets=Object.values(record.assets), plan=planCleanup({assets,projects:record.projects,policy:record.policy,now:iso(clock)}), ids=new Set(plan.eligible.map(a=>a.assetId));
  const providers=Object.fromEntries(Object.entries(record.providers).map(([id,p])=>[id,{...p,observations:record.observations.map(o=>({at:o.at,...o.providers?.[id]}))}]));
  const totals=summarizeStorage({providers,assets:assets.map(a=>({...a,cleanupEligible:ids.has(a.assetId)})),transactions:Object.values(record.transactions),now:iso(clock)});
  // Full provider scans can cover more than the intentionally GS-only catalog.
  for(const [id,p] of Object.entries(record.providers))if(totals.providers[id]){
   const r=totals.providers[id],metadata=publicProvider(p);
   for(const key of ['totalStorageUsedBytes','availableCapacityBytes','capacityBytes'])delete metadata[key];
   Object.assign(r,metadata);
   r.gsIndexedFiles=r.catalogIndexedFiles=r.totalIndexedFiles;r.gsIndexedBytes=r.catalogIndexedBytes=r.indexedBytes;
   if(Number.isSafeInteger(p.indexedFileCount)){r.totalIndexedFiles=p.indexedFileCount;r.knownIndexedBytes=p.indexedKnownBytes;r.indexedBytes=p.unknownSizeFiles?null:p.indexedKnownBytes;r.unknownSizeFiles=p.unknownSizeFiles??null;}
  }
  for(const [id,p] of Object.entries(totals.providers)){
   const removals=Object.values(record.transactions).filter(t=>t.provider===id&&t.verified===true&&['TRASH','QUARANTINE'].includes(t.action));
   p.verifiedReclaimedBytes=p.storageReclaimedBytes;
   p.actualReclaimedBytes=removals.some(t=>t.reclamationVerified!==true)?null:p.verifiedReclaimedBytes;
  }
  const catalogTotals=clone(totals.totals);
  totals.totals.totalIndexedFiles=Object.values(totals.providers).reduce((sum,p)=>sum+p.totalIndexedFiles,0);
  totals.totals.knownIndexedBytes=Object.values(totals.providers).reduce((sum,p)=>sum+(p.knownIndexedBytes||0),0);
  totals.totals.indexedBytes=Object.values(totals.providers).some(p=>p.indexedBytes===null)?null:Object.values(totals.providers).reduce((sum,p)=>sum+p.indexedBytes,0);
  totals.totals.verifiedReclaimedBytes=Object.values(totals.providers).reduce((sum,p)=>sum+(p.verifiedReclaimedBytes||0),0);
  totals.totals.actualReclaimedBytes=Object.values(totals.providers).some(p=>p.actualReclaimedBytes===null)?null:totals.totals.verifiedReclaimedBytes;
  return {schema:'GS-Storage-Dashboard-1',version:1,updatedAt:record.updatedAt,policy:clone(record.policy),...totals,catalogTotals,
   receiptIds:Object.values(record.operations).filter(o=>o.status==='COMPLETED').map(o=>o.id).slice(-200),
   jobs:clone(record.jobs),pendingJobs:record.jobs.filter(j=>!['DONE','COMPLETE','COMPLETED'].includes(j.status)).length,
   recentTransactions:Object.values(record.transactions).slice(-20).map(t=>Object.fromEntries(['id','assetId','provider','action','status','sizeBytes','verified','receiptRef','reclamationVerified','actualReclaimedBytes','at','reconciledAt'].filter(k=>t[k]!==undefined).map(k=>[k,t[k]]))),
   observations:clone(record.observations.slice(-90)),trends:record.observations.slice(-90).map(o=>{
    const values=Object.values(o.providers||{}),actual=values.some(p=>safeBytes(p.actualReclaimedBytes)===null)?null:values.reduce((sum,p)=>sum+p.actualReclaimedBytes,0);
    return {at:o.at,indexedBytes:values.some(p=>p.indexedBytes===null)?null:values.reduce((sum,p)=>sum+(p.indexedBytes||0),0),actualReclaimedBytes:actual,storageReclaimedBytes:actual,verifiedReclaimedBytes:values.reduce((sum,p)=>sum+(p.verifiedReclaimedBytes||0),0)};
   }),indexUrl:'/api/gs-command/storage/assets',
   preservedValueRule:'A/B/C indefinite; E retained pending classification; D recoverable cleanup after verified retention and dependency checks.',
   boardCompletionJobs:board?reconcileCompletions({production:board.production,tasks:{...record.projects,...board.tasks},previousJobs:record.jobs,now:iso(clock)}).created:[]};
 }
 async function snapshot(board){
  if(!cached||cached.until<=clock()){
   if(!snapshotLoad){
    const previous=cached;
    // Share the catalog download/parse, but keep each caller's board summary.
    // A verified concurrent save replaces cached; an older read must not undo it.
    const pending=Promise.resolve().then(()=>store.read()).then(current=>{
     if(cached===previous)cached={...current,until:clock()+30000};
    },error=>{if(cached===previous||!cached)throw error;});
    snapshotLoad=pending;
    try{await pending;}finally{if(snapshotLoad===pending)snapshotLoad=null;}
   }else await snapshotLoad;
  }
  return {...summary(cached.record,board),rev:cached.rev};
 }
 async function query(url){
  const current=await store.read(), u=url instanceof URL?url:new URL(url,'https://gs-previewlock-api.onrender.com');
  const q=(u.searchParams.get('q')||'').trim().toLowerCase(),providerId=u.searchParams.get('provider'),category=u.searchParams.get('category');
  const offset=Math.max(0,Math.trunc(Number(u.searchParams.get('offset'))||0)),limit=Math.min(200,Math.max(1,Math.trunc(Number(u.searchParams.get('limit'))||50)));
  const matches=Object.values(current.record.assets).map(publicAsset).filter(Boolean).filter(a=>(!q||[a.assetId,a.name,a.location,...list(a.projectIds),a.hash?.value,...list(a.hashes).map(h=>h?.value)].join(' ').toLowerCase().includes(q))&&(!providerId||a.provider===providerId)&&(!category||a.category===category)).sort((a,b)=>a.assetId.localeCompare(b.assetId));
  return {schema:'GS-Storage-Search-1',rev:current.rev,total:matches.length,offset,limit,assets:matches.slice(offset,offset+limit),hasMore:offset+limit<matches.length,nextOffset:offset+limit<matches.length?offset+limit:null};
 }
 function mergeCatalog(record,data){
  if(!obj(data))fail(400,'storage_catalog_required');
  for(const input of list(data.assets)){
   const a=normalAsset(input),old=record.assets[a.assetId];
   if(old&&assetKey(old)!==assetKey(a))fail(409,'storage_immutable_asset_identity');
   const changed=old&&((a.rev&&old.rev&&a.rev!==old.rev)||(a.hash&&old.hash&&JSON.stringify(a.hash)!==JSON.stringify(old.hash))||(a.sizeBytes!==old.sizeBytes));
   record.assets[a.assetId]=changed?{...old,...a,category:'E',classificationVerified:false,dependenciesVerified:false,retentionStatus:'HOLD_CHANGED_CONTENT'}:{...old,...a};
  }
  const providers=Array.isArray(data.providers)?Object.fromEntries(data.providers.map(p=>[p.id||p.provider,p])):data.providers||{};
  for(const [id,p] of Object.entries(providers)){
   if(!obj(p)||unsafeKey(id))fail(400,'storage_invalid_provider');
   const normalized=publicProvider(p),totals=normalized.inventoryTotals;
   record.providers[id]={...record.providers[id],...normalized,...(obj(totals)?{indexedFileCount:totals.files,indexedKnownBytes:totals.knownBytes,unknownSizeFiles:totals.unknownSizeFiles,indexComplete:totals.complete===true}:{})};
  }
  for(const p of list(data.projects)){if(!p?.id||unsafeKey(p.id)||p.scope!=='GS')fail(400,'storage_project_identity_required');record.projects[p.id]={...record.projects[p.id],...clone(p)};}
 }
 async function scanDropbox(record,persist,data){
  let scan=record.scans.dropbox;
  if(data.restart===true||!scan||scan.complete){scan={startedAt:iso(clock),cursor:null,complete:false,pages:0,indexedFileCount:0,indexedKnownBytes:0,unknownSizeFiles:0,seen:{}};record.scans.dropbox=scan;}
  const maxPages=Math.min(20,Math.max(1,Number(data.maxPages)||4));
  for(let i=0;i<maxPages;i++){
   const page=await provider(scan.cursor?'files/list_folder/continue':'files/list_folder',scan.cursor?{cursor:scan.cursor}:{path:'',recursive:true,include_deleted:false,limit:2000});
   for(const f of list(page.entries)){
    if(f['.tag']!=='file'||scan.seen[f.id])continue;scan.seen[f.id]=true;scan.indexedFileCount++;
    const size=safeBytes(f.size);if(size===null)scan.unknownSizeFiles++;else scan.indexedKnownBytes+=size;
    if(!GS.test(f.path_display||f.path_lower||'')||PRIVATE.test(f.path_display||''))continue;
    const existing=Object.values(record.assets).find(a=>a.provider==='dropbox'&&a.providerId===f.id);
    const assetId=existing?.assetId||'dropbox:'+hash(f.id).slice(0,24),old=record.assets[assetId], changed=old&&old.rev!==f.rev;
    const a={...old,assetId,scope:'GS',provider:'dropbox',providerId:f.id,name:f.name,location:f.path_display||f.path_lower,sizeBytes:size,rev:f.rev,hash:f.content_hash?{algorithm:'dropbox-content-hash',value:f.content_hash,verified:true}:null,observedAt:iso(clock),category:old?.category||'E'};
    if(a.state==='MISSING_FROM_SCAN'){a.state='ACTIVE';a.retentionStatus='HOLD_REAPPEARED_FROM_SCAN';a.dependenciesVerified=false;}
    if(changed){a.classificationVerified=false;a.dependenciesVerified=false;a.category='E';a.retentionStatus='HOLD_CHANGED_CONTENT';}record.assets[assetId]=a;
   }
   scan.pages++;scan.cursor=page.has_more?page.cursor:null;scan.complete=page.has_more===false;
   record.providers.dropbox={...record.providers.dropbox,id:'dropbox',indexComplete:scan.complete,access:'verified-read',scope:'Reachable account recursive root; prior revisions and Trash excluded',indexedFileCount:scan.indexedFileCount,indexedKnownBytes:scan.indexedKnownBytes,unknownSizeFiles:scan.unknownSizeFiles,observedAt:iso(clock),scanCursorPresent:!!scan.cursor,...await quota()};
   if(scan.complete){
    scan.completedAt=iso(clock);
    for(const asset of Object.values(record.assets))if(asset.provider==='dropbox'&&!scan.seen[asset.providerId]&&!['TRASHED','QUARANTINED','REMOVED','DELETED'].includes(String(asset.state||'').toUpperCase())){
     asset.state='MISSING_FROM_SCAN';asset.retentionStatus='HOLD_MISSING_FROM_SCAN';asset.dependenciesVerified=false;asset.missingObservedAt=iso(clock);
    }
    delete scan.seen;
   }
   await persist();if(scan.complete)break;
  }
  return {complete:scan.complete,pages:scan.pages,indexedFileCount:scan.indexedFileCount};
 }
 async function exactMetadata(asset){
  const m=await provider('files/get_metadata',{path:asset.providerId,include_deleted:true});
  if(m['.tag']!=='file'||m.id!==asset.providerId||m.size!==asset.sizeBytes||!asset.rev||m.rev!==asset.rev||!asset.hash||asset.hash.algorithm!=='dropbox-content-hash'||m.content_hash!==asset.hash.value)fail(409,'storage_asset_changed');
  return m;
 }
 async function preservation(record,asset){
  for(const id of list(asset.projectIds)){
   const project=record.projects[id],refs=list(project?.preservedAssets);
   // Preservation claims must identify actual retained references to re-read now.
   if(!refs.length||!refs.some(r=>r.role==='final')||!refs.some(r=>r.role==='source'))fail(409,'storage_preservation_references_required');
   const finals=new Set(),sources=new Set();
   for(const ref of refs){
    const kept=record.assets[ref.assetId];
    if(!kept||assetKey(kept)===assetKey(asset)||kept.provider!=='dropbox')fail(409,'storage_preservation_reference_invalid');
    const category=classifyAsset(kept).category;
    if(ref.role==='final'){if(category!=='B')fail(409,'storage_preservation_final_category_required');finals.add(assetKey(kept));}
    else if(ref.role==='source'){if(!['A','C'].includes(category))fail(409,'storage_preservation_source_category_required');sources.add(assetKey(kept));}
    else if(!['A','B','C'].includes(category))fail(409,'storage_preservation_reference_invalid');
    await exactMetadata(kept);
   }
   if([...finals].some(value=>sources.has(value)))fail(409,'storage_distinct_preserved_sources_required');
  }
 }
 async function deletionState(transaction){
  try{const metadata=await provider('files/get_metadata',{path:transaction.location,include_deleted:true});
   if(metadata['.tag']==='deleted')return 'REMOVED';
   if(metadata['.tag']==='file'&&metadata.id===transaction.providerId&&metadata.rev===transaction.expectedRev)return 'UNCHANGED';
   return 'CHANGED';
  }catch{return 'UNKNOWN';}
 }
 async function cleanupDropbox(record,persist,data,eventId){
  const selected=new Set(list(data.assetIds)),plan=planCleanup({assets:Object.values(record.assets),projects:record.projects,policy:record.policy,now:iso(clock)});
  const pendingStatus=new Set(['INTENT_SAVED','UNKNOWN','UNDELIVERED_RECONCILED']);
  const existing=Object.values(record.transactions).filter(t=>t.provider==='dropbox'&&t.action==='TRASH'&&(pendingStatus.has(t.status)||t.id==='storage-tx-'+hash(eventId+'\n'+t.assetId).slice(0,24)));
  const candidateIds=selected.size?[...selected]:[...new Set([...plan.eligible.filter(a=>a.provider==='dropbox').map(a=>a.assetId),...existing.map(t=>t.assetId)])];
  const candidates=candidateIds.map(id=>record.assets[id]);
  if(candidates.some(a=>!a||a.provider!=='dropbox'))fail(409,'storage_asset_not_eligible');
  const results=[];
  for(const a of candidates.slice(0,Math.min(20,Math.max(1,Number(data.limit)||5)))){
   const id='storage-tx-'+hash(eventId+'\n'+a.assetId).slice(0,24);
   // Provider identity, not an event ID, owns an uncertain mutation. A fresh
   // request cannot bypass an intent whose actual delivery still needs review.
   let tx=record.transactions[id]||Object.values(record.transactions).find(t=>t.provider==='dropbox'&&t.providerId===a.providerId&&t.action==='TRASH'&&pendingStatus.has(t.status));
   if(tx){
    if(tx.status==='COMPLETED'){results.push(clone(tx));continue;}
    const state=await deletionState(tx);tx.reconciledAt=iso(clock);
    if(state==='REMOVED'){tx.status='COMPLETED';tx.verified=true;tx.receiptRef='Dropbox deleted metadata observed after recorded exact-file mutation intent';record.assets[a.assetId].state='TRASHED';}
    else{tx.status=state==='UNCHANGED'?'UNDELIVERED_RECONCILED':'UNKNOWN';tx.verified=false;}
    await persist();results.push(clone(tx));continue;
   }
   if(!plan.eligible.some(item=>item.assetId===a.assetId))fail(409,'storage_asset_not_eligible');
   await preservation(record,a);const before=await exactMetadata(a),spaceBefore=await quota();
   tx={id,assetId:a.assetId,provider:'dropbox',providerId:a.providerId,location:a.location,expectedRev:a.rev,expectedHash:a.hash.value,sizeBytes:a.sizeBytes,action:'TRASH',status:'INTENT_SAVED',at:iso(clock),verified:false,recoverable:true,recoveryWindowDays:null,quotaBefore:spaceBefore.totalStorageUsedBytes};
   record.transactions[id]=tx;await persist();
   // parent_rev closes the read/delete race in Dropbox's atomic mutation.
   let result;try{result=await provider('files/delete_v2',{path:before.id,parent_rev:before.rev});}catch{
    tx.status='UNKNOWN';tx.receiptRef='Recorded intent; provider outcome requires reconciliation';await persist();results.push(clone(tx));continue;
   }
   if(result?.metadata?.id!==a.providerId||result.metadata.rev!==a.rev){tx.status='UNKNOWN';await persist();results.push(clone(tx));continue;}
   const state=await deletionState(tx),spaceAfter=await quota();
   tx.providerReceipt={id:result.metadata.id,rev:result.metadata.rev,path_lower:result.metadata.path_lower};tx.quotaAfter=spaceAfter.totalStorageUsedBytes;
   tx.status=state==='REMOVED'?'COMPLETED':'UNKNOWN';tx.verified=state==='REMOVED';tx.receiptRef='Dropbox files/delete_v2 exact metadata receipt and deleted-path readback';
   const delta=tx.quotaBefore!==null&&tx.quotaAfter!==null?Math.max(0,tx.quotaBefore-tx.quotaAfter):null;
   tx.observedProviderUsageDecreaseBytes=delta;tx.reclamationVerified=tx.verified&&delta!==null&&delta>0;
   if(tx.reclamationVerified){tx.actualReclaimedBytes=Math.min(a.sizeBytes,delta);tx.reclamationReceiptRef='Dropbox users/get_space_usage measured immediately before and after this serial exact-file removal';}
   if(tx.verified)record.assets[a.assetId].state='TRASHED';record.providers.dropbox={...record.providers.dropbox,...spaceAfter};
   await persist();results.push(clone(tx));
  }
  return {transactions:results,eligibleRemaining:plan.eligible.length-results.filter(t=>t.verified).length,heldFiles:plan.held.length};
 }
 function reviewJob(record,data,actor){
  const job=record.jobs.find(j=>j.id===data.jobId),statuses=new Set(['VERIFYING','WAITING_RETENTION','HOLD','CLASSIFIED','COMPLETE']);
  if(!job)fail(409,'storage_review_job_unknown');
  if(!statuses.has(data.status)||typeof data.evidenceRef!=='string'||!data.evidenceRef.trim()||data.evidenceRef.length>3000||typeof data.nextAction!=='string'||!data.nextAction.trim()||data.nextAction.length>3000)fail(400,'storage_review_job_evidence_required');
  if(data.assetsReviewed!==undefined&&!Array.isArray(data.assetsReviewed))fail(400,'storage_review_assets_invalid');
  const assets=Object.values(record.assets).filter(a=>list(a.projectIds).includes(job.projectId)),ids=new Set(assets.map(a=>a.assetId));
  const reviewed=[...new Set(list(data.assetsReviewed).map(ref=>typeof ref==='string'?ref:ref?.assetId))];
  if(reviewed.some(id=>typeof id!=='string'||!ids.has(id)))fail(409,'storage_review_asset_outside_project');
  if(['CLASSIFIED','COMPLETE'].includes(data.status)){
   if(!assets.length||assets.some(a=>a.classificationVerified!==true||classifyAsset(a).category==='E'))fail(409,'storage_review_classification_incomplete');
   if(job.reviewOnly===true&&(!reviewed.length||assets.some(a=>!reviewed.includes(a.assetId))))fail(409,'storage_review_actual_assets_required');
  }
  if(data.status==='COMPLETE'){
   const p=record.projects[job.projectId],proof=v=>typeof v==='string'?!!v.trim():obj(v)&&['ref','receiptRef','source','id','url'].some(k=>typeof v[k]==='string'&&!!v[k].trim());
   const kept=name=>p?.preservation?.[name]?.verified===true&&proof(p.preservation[name].receiptRef||p.preservation[name].evidence)||p?.[name==='final'?'finalPreservationVerified':'sourcePreservationVerified']===true&&proof(p[name==='final'?'finalPreservationReceipt':'sourcePreservationReceipt']);
   if(!p||p.scope!=='GS'||!['COMPLETE','COMPLETED','DONE'].includes(String(p.status).toUpperCase())||p.completionVerified!==true||!proof(p.completionReceiptRef||p.completionEvidence)||!Number.isFinite(Date.parse(p.completedAt))||Date.parse(p.completedAt)>clock()||!kept('final')||!kept('sources'))fail(409,'storage_review_completion_unverified');
   if(p.publicationRequired!==false){const receipts=list(p.publicationReceipts||p.publications);if(p.publicationRequired!==true||!receipts.length||receipts.some(r=>r?.verified!==true||r.status!=='PUBLISHED'||!proof(r.receiptRef||r.nativeId||r.url)))fail(409,'storage_review_publication_unverified');}
   if(assets.some(a=>classifyAsset(a).category==='D'&&(!['TRASHED','QUARANTINED'].includes(String(a.state||'').toUpperCase())||a.active===true||a.activeProduction===true)))fail(409,'storage_review_temporary_assets_remain');
  }
  const now=iso(clock),update={status:data.status,nextAction:data.nextAction.trim(),evidenceRef:data.evidenceRef.trim(),reviewedAssetIds:reviewed,assetsReviewedCount:reviewed.length,associatedAssetCount:assets.length,updatedAt:now,updatedBy:actor?.sessionId||actor?.kind||null};
  Object.assign(job,update,{history:[...list(job.history),update].slice(-100),...(data.status==='COMPLETE'?{reviewCompletedAt:now}:{})});
  return {jobId:job.id,status:job.status,assetsReviewed:reviewed.length,associatedAssets:assets.length};
 }
 async function run(input,{actor,board,source}={}){return serial(async()=>{
  const spec=input?.storage||input?.event?.storage||input,id=input?.event?.id||input?.id;
  if(!EVENT.test(id||'')||!obj(spec)||typeof spec.action!=='string')fail(400,'storage_operation_invalid');
  const current=await store.read(),record=validate(current.record),fingerprint=hash({action:spec.action,data:spec.data||{}});let rev=current.rev;
  const prior=record.operations[id];
  if(prior&&prior.fingerprint!==fingerprint)fail(409,'storage_operation_identity_conflict');
  if(prior?.status==='COMPLETED')return {persisted:true,idempotent:true,eventId:id,operation:'storage',storageRev:rev,storageSnapshot:summary(record,board),receipt:clone(prior.receipt)};
  const persist=async()=>{record.updatedAt=iso(clock);rev=await store.save(record,rev);cached={record:clone(record),rev,until:clock()+30000};};
  const data=spec.data||{};let receipt;
  const createdJobs=reconcile(record,board);
  if(['ingest','import_catalog','import_dropbox_catalog'].includes(spec.action)){
   let catalog=data;
   if(spec.action==='import_catalog'){
    if(!/^tools-home\/tools\/command-center\/storage\/catalog\/[A-Za-z0-9_-]+\.json$/.test(data.catalogRef||'')||!/^[a-f0-9]{40}$/.test(source?.commit||''))fail(400,'storage_catalog_reference_invalid');
    const response=await request('https://raw.githubusercontent.com/keythjyles/Vitals-Tracker-v1.0/'+source.commit+'/'+data.catalogRef,{redirect:'error',signal:AbortSignal.timeout(30000)});
    if(!response.ok)fail(502,'storage_catalog_fetch_failed');const text=await response.text();if(Buffer.byteLength(text)>16000000)fail(413,'storage_catalog_too_large');
    try{catalog=JSON.parse(text);}catch{fail(400,'storage_catalog_invalid');}
   }else if(spec.action==='import_dropbox_catalog'){
    if(!/^id:[A-Za-z0-9_-]+$/.test(data.catalogFileId||'')||!(/^[a-f0-9]{9,100}$/).test(data.catalogRev||'')||!(/^[a-f0-9]{64}$/).test(data.catalogSha256||''))fail(400,'storage_private_catalog_reference_invalid');
    const response=await request(CONTENT+'files/download',{method:'POST',headers:{authorization:'Bearer '+await getToken(),'dropbox-api-arg':JSON.stringify({path:'rev:'+data.catalogRev})},redirect:'error',signal:AbortSignal.timeout(30000)});
    if(!response.ok)fail(502,'storage_private_catalog_download_failed');
    let metadata;try{metadata=JSON.parse(response.headers.get('dropbox-api-result')||'{}');}catch{fail(502,'storage_private_catalog_metadata_invalid');}
    const prefix=STORAGE_ROOT.toLowerCase()+'/incoming/',path=metadata.path_lower;
    if(metadata.id!==data.catalogFileId||metadata.rev!==data.catalogRev||typeof path!=='string'||!path.startsWith(prefix)||!(/^[a-z0-9_-]+\.json\.gz$/).test(path.slice(prefix.length))||safeBytes(metadata.size)===null||metadata.size>16000000)fail(409,'storage_private_catalog_identity_mismatch');
    const compressed=Buffer.from(await response.arrayBuffer());
    if(compressed.length!==metadata.size||compressed.length>16000000||createHash('sha256').update(compressed).digest('hex')!==data.catalogSha256)fail(409,'storage_private_catalog_hash_mismatch');
    try{const bytes=gunzipSync(compressed,{maxOutputLength:16000000});catalog=JSON.parse(bytes.toString('utf8'));}catch{fail(400,'storage_private_catalog_invalid');}
   }
   mergeCatalog(record,catalog);receipt={assetsIngested:list(catalog.assets).length,providersUpdated:Object.keys(catalog.providers||{}).length,...(spec.action==='import_dropbox_catalog'?{catalogFileId:data.catalogFileId,catalogRev:data.catalogRev,catalogSha256:data.catalogSha256}:{})};
  }else if(spec.action==='project'){
   const project=data.project||data;if(!project?.id||unsafeKey(project.id)||project.scope!=='GS')fail(400,'storage_project_identity_required');record.projects[project.id]={...record.projects[project.id],...clone(project)};receipt={projectId:project.id};
  }else if(spec.action==='reconcile'){receipt={jobsCreated:createdJobs.map(j=>j.id)};
  }else if(spec.action==='review_job'){receipt=reviewJob(record,data,actor);
  }else if(spec.action==='scan_dropbox'){receipt=await scanDropbox(record,persist,data);
  }else if(spec.action==='plan'){
   const p=planCleanup({assets:Object.values(record.assets),projects:record.projects,policy:record.policy,now:iso(clock)});receipt={...p.totals,eligible:p.eligible.map(a=>a.assetId),held:p.held};
  }else if(spec.action==='cleanup_dropbox'){receipt=await cleanupDropbox(record,persist,data,id);
  }else if(spec.action==='record_external_transaction'){
   const t=data.transaction;if(!obj(t)||!EVENT.test(t.id||'')||!['TRASH','QUARANTINE','RESTORE'].includes(t.action)||t.verified!==true||typeof t.receiptRef!=='string'||!t.receiptRef.trim()||!record.assets[t.assetId]||record.assets[t.assetId].provider!==t.provider)fail(400,'storage_transaction_receipt_required');
   if(record.transactions[t.id]&&JSON.stringify(record.transactions[t.id])!==JSON.stringify(t))fail(409,'storage_transaction_identity_conflict');
   if(!record.transactions[t.id]&&t.action!=='RESTORE'){
    const plan=planCleanup({assets:Object.values(record.assets),projects:record.projects,policy:record.policy,now:iso(clock)});
    if(!plan.eligible.some(a=>a.assetId===t.assetId))fail(409,'storage_external_asset_not_eligible');
   }
   const saved=clone(t);if(saved.reclamationVerified===true&&(safeBytes(saved.actualReclaimedBytes)===null||typeof saved.reclamationReceiptRef!=='string'||!saved.reclamationReceiptRef))fail(400,'storage_reclamation_evidence_required');
   record.transactions[t.id]=saved;record.assets[t.assetId].state=t.action==='RESTORE'?'ACTIVE':t.action==='TRASH'?'TRASHED':'QUARANTINED';receipt={transactionId:t.id};
  }else fail(400,'storage_action_unsupported');
  if(['ingest','import_catalog','import_dropbox_catalog','project'].includes(spec.action))receipt.jobsCreated=[...new Set([...createdJobs,...reconcile(record,board)].map(j=>j.id))];
  const operationStatus=spec.action==='cleanup_dropbox'&&receipt.transactions.some(t=>t.status!=='COMPLETED')?'UNKNOWN':'COMPLETED';
  record.operations[id]={id,action:spec.action,fingerprint,status:operationStatus,at:iso(clock),actor:actor?.sessionId||actor?.kind||null,sourceCommit:source?.commit||null,receipt};
  const observation=summary(record,board);record.observations.push({at:iso(clock),providers:Object.fromEntries(Object.entries(observation.providers).map(([k,p])=>[k,{totalStorageUsedBytes:p.totalStorageUsedBytes,indexedBytes:p.indexedBytes,actualReclaimedBytes:p.actualReclaimedBytes,verifiedReclaimedBytes:p.verifiedReclaimedBytes,storageReclaimedBytes:p.storageReclaimedBytes}]))});record.observations=record.observations.slice(-366);
  await persist();return {persisted:true,eventId:id,operation:'storage',storageRev:rev,storageSnapshot:summary(record,board),receipt:clone(receipt)};
 });}
 return {snapshot,query,run};
}
