import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {createStorageStore,createStorageRuntime,STORAGE_PATH} from './storage-runtime.mjs';

const NOW=Date.parse('2026-12-06T18:00:00.000Z'), clock=()=>NOW;
const input=(id,action,data={})=>({event:{id,type:'message',text:'Fixture storage operation'},storage:{action,data}});
function memory(){
 let record={schema:'GS-Storage-1',assets:{},providers:{},projects:{},transactions:{},jobs:[],operations:{},scans:{},observations:[],policy:{},updatedAt:null},rev=null,saves=0;
 return {async read(){return {record:structuredClone(record),rev};},async save(next,expected){assert.equal(expected,rev);record=structuredClone(next);saves++;return rev='r'+saves;},get record(){return record;},get saves(){return saves;}};
}
function asset(id,category='D'){
 const size=id==='temp'?50:20;
 return {assetId:id,provider:'dropbox',providerId:'id:'+id,scope:'GS',name:id+'.mp4',location:'/Grill Sergeant/Fixture/'+id+'.mp4',sizeBytes:size,rev:'rev-'+id,hash:{algorithm:'dropbox-content-hash',value:(id==='temp'?'a':id==='final'?'b':'c').repeat(64)},category,classificationVerified:true,classificationEvidence:'Verified fixture manifest',projectIds:['fixture-project'],classifiedAt:'2026-11-20T00:00:00Z',temporaryKind:'intermediate-render',dependencies:[],dependenciesVerified:true,dependencyVerifiedAt:'2026-12-06T17:00:00Z'};
}
function catalog(){return {assets:[asset('temp'),asset('final','B'),asset('source','A')],providers:{dropbox:{access:'verified-read',indexComplete:true,totalStorageUsedBytes:null,capacityBytes:null}},projects:[{id:'fixture-project',scope:'GS',status:'COMPLETE',completionVerified:true,completedAt:'2026-11-20T00:00:00Z',completionReceiptRef:'Fixture exact completion',publicationRequired:false,finalPreservationVerified:true,finalPreservationReceipt:'Fixture final metadata',sourcePreservationVerified:true,sourcePreservationReceipt:'Fixture source metadata',preservedAssets:[{assetId:'final',role:'final'},{assetId:'source',role:'source'}]}]};}
function deferredRead(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};}
const nextTurn=()=>new Promise(resolve=>setImmediate(resolve));

test('snapshot coalesces cold and expired catalog loads while retaining caller-specific board summaries',async()=>{
 const base=memory();let now=NOW,reads=0,gate=deferredRead();
 const store={async read(){reads++;await gate.promise;return base.read();}},r=createStorageRuntime(async()=>'fixture-secret',{store,clock:()=>now});
 const boards=Array.from({length:8},(_,i)=>({tasks:{['fixture-task-'+i]:{status:'DONE',assignedAt:'2026-11-20'}}}));
 for(let cycle=0;cycle<2;cycle++){
  const pending=boards.map(board=>r.snapshot(board));await nextTurn();assert.equal(reads,cycle+1);
  gate.resolve();const values=await Promise.all(pending);
  for(let i=0;i<values.length;i++)assert.deepEqual(values[i].boardCompletionJobs.map(j=>j.projectId),['fixture-task-'+i]);
  values[0].policy.testMutation=true;assert.equal((await r.snapshot()).policy.testMutation,undefined);
  assert.equal(reads,cycle+1,'a warm cache does not reload');
  now+=30001;gate=deferredRead();
 }
});

test('snapshot releases a failed shared load and permits the next request to retry',async()=>{
 const base=memory(),gate=deferredRead();let reads=0;
 const store={async read(){reads++;if(reads===1)await gate.promise;return base.read();}},r=createStorageRuntime(async()=>'fixture-secret',{store,clock});
 const pending=Array.from({length:8},()=>r.snapshot());const settled=Promise.allSettled(pending);
 await nextTurn();assert.equal(reads,1);gate.reject(Error('fixture catalog unavailable'));
 assert.ok((await settled).every(x=>x.status==='rejected'&&x.reason.message==='fixture catalog unavailable'));
 assert.equal((await r.snapshot()).rev,null);assert.equal(reads,2);
});

test('snapshot also recovers after a synchronously thrown catalog read',async()=>{
 const base=memory();let reads=0;
 const store={read(){if(++reads===1)throw Error('fixture synchronous read failure');return base.read();}},r=createStorageRuntime(async()=>'fixture-secret',{store,clock});
 const results=await Promise.allSettled([r.snapshot(),r.snapshot()]);
 assert.ok(results.every(x=>x.status==='rejected'&&x.reason.message==='fixture synchronous read failure'));assert.equal(reads,1);
 assert.equal((await r.snapshot()).rev,null);assert.equal(reads,2);
});

test('an older pending snapshot cannot overwrite a newer verified catalog save',async()=>{
 const base=memory(),stale=await base.read(),gate=deferredRead();let reads=0;
 const store={async read(){if(++reads===1){await gate.promise;return stale;}return base.read();},save:base.save},r=createStorageRuntime(async()=>'fixture-secret',{store,clock});
 const pending=r.snapshot();await nextTurn();
 const id='fixture-snapshot-save-race-0001',saved=await r.run(input(id,'ingest',catalog()));
 gate.resolve();const result=await pending;
 assert.equal(result.rev,saved.storageRev);assert.ok(result.receiptIds.includes(id));
 const warm=await r.snapshot();assert.equal(warm.rev,saved.storageRev);assert.ok(warm.receiptIds.includes(id));assert.equal(reads,2);
});

test('a failed older snapshot uses a newer verified save without discarding its cache',async()=>{
 const base=memory(),gate=deferredRead();let reads=0;
 const store={async read(){if(++reads===1)await gate.promise;return base.read();},save:base.save},r=createStorageRuntime(async()=>'fixture-secret',{store,clock});
 const pending=r.snapshot();await nextTurn();
 const id='fixture-snapshot-save-race-0002',saved=await r.run(input(id,'ingest',catalog()));
 gate.reject(Error('fixture obsolete catalog read failed'));const result=await pending;
 assert.equal(result.rev,saved.storageRev);assert.ok(result.receiptIds.includes(id));
 assert.equal((await r.snapshot()).rev,saved.storageRev);assert.equal(reads,2);
});

test('a failed save does not make a failed snapshot appear fresh',async()=>{
 const base=memory(),gate=deferredRead();let reads=0;
 const store={async read(){if(++reads===1)await gate.promise;return base.read();},async save(){throw Error('fixture unverified save');}},r=createStorageRuntime(async()=>'fixture-secret',{store,clock});
 const pending=r.snapshot();const outcome=assert.rejects(pending,/fixture catalog read failed/);await nextTurn();
 await assert.rejects(()=>r.run(input('fixture-snapshot-save-race-0003','ingest',catalog())),/fixture unverified save/);
 gate.reject(Error('fixture catalog read failed'));await outcome;
 assert.equal((await r.snapshot()).rev,null);assert.equal(reads,3);
});
function mockDropbox(store,{unknownDelete=false,changedTemp=false,quotaDenied=false}={}){
 const files=Object.fromEntries(catalog().assets.map(a=>[a.providerId,{'.tag':'file',id:a.providerId,name:a.name,path_display:a.location,path_lower:a.location.toLowerCase(),size:a.sizeBytes,rev:a.rev,content_hash:a.hash.value}]));
 let removed=false,deleteCalls=0,metadataReads=0;
 const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
 const request=async(url,options)=>{
  assert.match(options.headers.authorization,/^Bearer fixture-secret$/);const route=new URL(url).pathname.replace('/2/',''),body=JSON.parse(options.body);
  if(route==='users/get_space_usage')return quotaDenied?response({error_summary:'scope denied'},403):response({used:removed?950:1000,allocation:{allocated:2000}});
  if(route==='files/get_metadata'){
   metadataReads++;
   if(body.path==='/Grill Sergeant/Fixture/temp.mp4'&&removed)return response({'.tag':'deleted',path_lower:body.path.toLowerCase()});
   const file=files[body.path];if(!file)return response({error:{'.tag':'path',path:{'.tag':'not_found'}}},409);
   return response(changedTemp&&body.path==='id:temp'?{...file,rev:'changed'}:file);
  }
  if(route==='files/delete_v2'){
   deleteCalls++;assert.deepEqual(body,{path:'id:temp',parent_rev:'rev-temp'});assert.equal(Object.values(store.record.transactions).at(-1)?.status,'INTENT_SAVED','Durable intent must precede mutation');
   removed=true;if(unknownDelete)throw Error('secret transport detail');return response({metadata:files[body.path]});
  }
  throw Error('Unexpected fixture route '+route);
 };
 return {request,get deleteCalls(){return deleteCalls;},get metadataReads(){return metadataReads;}};
}

test('private catalog exact revision save, CAS and readback are required',async()=>{
 let body,uploadArgs,rev=0;
 const request=async(url,options)=>{
  if(url.endsWith('files/create_folder_v2'))return new Response(JSON.stringify({error:{'.tag':'path',path:{'.tag':'conflict',conflict:{'.tag':'folder'}}}}),{status:409});
  if(url.endsWith('files/upload')){body=options.body;uploadArgs=JSON.parse(options.headers['dropbox-api-arg']);return new Response(JSON.stringify({rev:'v'+ ++rev,path_lower:STORAGE_PATH.toLowerCase(),size:Buffer.byteLength(body)}));}
  const path=JSON.parse(options.headers['dropbox-api-arg']).path;
  if(path.startsWith('rev:'))return new Response(body);
  return new Response(JSON.stringify({error:{'.tag':'path',path:{'.tag':'not_found'}}}),{status:409});
 };
 const store=createStorageStore(async()=>'fixture-secret',{request}),current=await store.read();assert.equal(current.rev,null);
 assert.equal(await store.save(current.record,null),'v1');assert.deepEqual(uploadArgs.mode,{'.tag':'add'});
 assert.equal(await store.save(current.record,'v1'),'v2');assert.deepEqual(uploadArgs.mode,{'.tag':'update',update:'v1'});
});

test('a lost catalog upload result remains unknown and never leaks transport detail',async()=>{
 const request=async(url)=>{if(url.endsWith('files/create_folder_v2'))return new Response('{}');throw Error('fixture private credential');};
 const store=createStorageStore(async()=>'secret',{request}),record=(await memory().read()).record;
 await assert.rejects(()=>store.save(record,null),error=>error.message==='storage_save_outcome_unknown'&&!error.message.includes('credential'));
});

test('catalog ingest, query filters, aggregate counts and exact receipt readback',async()=>{
 const store=memory(),r=createStorageRuntime(async()=>'fixture-secret',{store,clock});
 const data=catalog();data.providers.dropbox={access:'verified-read',indexComplete:true,indexedFileCount:14,indexedKnownBytes:700,unknownSizeFiles:0,totalStorageUsedBytes:null,capacityBytes:null};
 data.assets[0].locationUrl='https://drive.google.com/file/d/fixture-final/view';
 const result=await r.run(input('fixture-ingest-operation-0001','ingest',data));
 assert.equal(result.persisted,true);assert.equal(result.storageSnapshot.providers.dropbox.totalIndexedFiles,14);assert.equal(result.storageSnapshot.providers.dropbox.catalogIndexedFiles,3);
 assert.equal(result.storageSnapshot.providers.dropbox.totalStorageUsedBytes,null);assert.equal(result.storageSnapshot.providers.dropbox.storageReclaimedBytes,0);
 assert.deepEqual((await r.snapshot()).receiptIds,['fixture-ingest-operation-0001']);
 const query=await r.query(new URL('https://fixture.test/?q=temp&category=D&limit=1'));assert.equal(query.total,1);assert.equal(query.assets[0].assetId,'temp');
 assert.equal(query.assets[0].locationUrl,'https://drive.google.com/file/d/fixture-final/view');assert.equal(query.assets[0].location,'/Grill Sergeant/Fixture/temp.mp4');
 assert.equal((await r.query(new URL('https://fixture.test/?q='+'b'.repeat(64)))).assets[0].assetId,'final');
 const savedCount=store.saves;assert.equal((await r.run(input('fixture-ingest-operation-0001','ingest',data))).idempotent,true);assert.equal(store.saves,savedCount);
 await assert.rejects(()=>r.run(input('fixture-ingest-operation-0001','plan')),/identity_conflict/);
});

test('private or unrelated records are rejected before public ingestion or search',async()=>{
 const store=memory(),r=createStorageRuntime(async()=>'fixture-secret',{store,clock});
 for(const a of [{...asset('source','A'),location:'/VA Claims/PCAFC.pdf'},{...asset('source','A'),scope:'personal'},{...asset('source','A'),recordType:'family-photo'}])
  await assert.rejects(()=>r.run(input('fixture-protected-ingest-'+String(Math.random()).slice(2),'ingest',{assets:[a]})),/gs_asset_required/);
 assert.equal(store.saves,0);assert.equal((await r.query(new URL('https://fixture.test/'))).total,0);
});

test('reversible cleanup revalidates preservation and exact target, journals first, measures actual quota',async()=>{
 const store=memory(),mock=mockDropbox(store),r=createStorageRuntime(async()=>'fixture-secret',{store,clock,request:mock.request});
 await r.run(input('fixture-ingest-operation-0002','ingest',catalog()));
 const operation=input('fixture-cleanup-operation-0001','cleanup_dropbox',{assetIds:['temp']});
 const result=await r.run(operation),tx=result.receipt.transactions[0];
 assert.equal(mock.deleteCalls,1);assert.ok(mock.metadataReads>=4);assert.equal(tx.verified,true);assert.equal(tx.action,'TRASH');assert.equal(tx.actualReclaimedBytes,50);assert.equal(tx.reclamationVerified,true);
 assert.equal(result.storageSnapshot.providers.dropbox.storageReclaimedBytes,50);assert.equal(result.storageSnapshot.providers.dropbox.quarantinedAssets,1);
 await r.run(operation);assert.equal(mock.deleteCalls,1);assert.equal((await r.query(new URL('https://fixture.test/?category=B'))).assets[0].assetId,'final');
});

test('changed metadata or missing preservation references blocks before deletion',async()=>{
 for(const missingRefs of [false,true]){
  const store=memory(),mock=mockDropbox(store,{changedTemp:!missingRefs}),r=createStorageRuntime(async()=>'fixture-secret',{store,clock,request:mock.request});
  const data=catalog();if(missingRefs)data.projects[0].preservedAssets=[];
  await r.run(input('fixture-ingest-operation-0003','ingest',data));
  await assert.rejects(()=>r.run(input('fixture-cleanup-operation-0002','cleanup_dropbox',{assetIds:['temp']})),missingRefs?/preservation_references_required/:/asset_changed/);
  assert.equal(mock.deleteCalls,0);
 }
});

test('unverified durable intent stops provider mutation',async()=>{
 const base=memory();let failSave=false;
 const store={read:base.read,save:async(...args)=>{if(failSave)throw Error('storage_save_readback_failed');return base.save(...args);},get record(){return base.record;}};
 const mock=mockDropbox(store),r=createStorageRuntime(async()=>'fixture-secret',{store,clock,request:mock.request});
 await r.run(input('fixture-ingest-operation-0004','ingest',catalog()));failSave=true;
 await assert.rejects(()=>r.run(input('fixture-cleanup-operation-0003','cleanup_dropbox',{assetIds:['temp']})),/readback_failed/);assert.equal(mock.deleteCalls,0);
});

test('uncertain deletion reconciles actual outcome without a second mutation',async()=>{
 const store=memory(),mock=mockDropbox(store,{unknownDelete:true}),r=createStorageRuntime(async()=>'fixture-secret',{store,clock,request:mock.request});
 await r.run(input('fixture-ingest-operation-0005','ingest',catalog()));
 const operation=input('fixture-cleanup-operation-0004','cleanup_dropbox',{assetIds:['temp']});
 const first=await r.run(operation);assert.equal(first.receipt.transactions[0].status,'UNKNOWN');assert.ok(!first.storageSnapshot.receiptIds.includes(operation.event.id));
 const second=await r.run(operation);assert.equal(second.receipt.transactions[0].status,'COMPLETED');assert.equal(mock.deleteCalls,1);assert.equal(second.storageSnapshot.providers.dropbox.storageReclaimedBytes,0);
});

test('provider Trash without quota never becomes reclaimed storage',async()=>{
 const store=memory(),mock=mockDropbox(store,{quotaDenied:true}),r=createStorageRuntime(async()=>'fixture-secret',{store,clock,request:mock.request});
 await r.run(input('fixture-ingest-operation-0006','ingest',catalog()));
 const result=await r.run(input('fixture-cleanup-operation-0005','cleanup_dropbox',{assetIds:['temp']}));
 assert.equal(result.receipt.transactions[0].verified,true);assert.equal(result.receipt.transactions[0].reclamationVerified,false);assert.equal(result.storageSnapshot.providers.dropbox.storageReclaimedBytes,0);assert.equal(result.storageSnapshot.providers.dropbox.totalStorageUsedBytes,null);
 assert.equal(result.storageSnapshot.providers.dropbox.actualReclaimedBytes,null);assert.equal(result.storageSnapshot.providers.dropbox.verifiedReclaimedBytes,0);
 assert.equal(result.storageSnapshot.trends.at(-1).actualReclaimedBytes,null);assert.equal(result.storageSnapshot.trends.at(-1).storageReclaimedBytes,null);assert.equal(result.storageSnapshot.trends.at(-1).verifiedReclaimedBytes,0);
});

test('dropbox full scan persists exact cursor and only exposes GS catalog rows',async()=>{
 const store=memory();let pages=0;
 const request=async(url,options)=>{
  const route=new URL(url).pathname.replace('/2/',''),body=JSON.parse(options.body);
  if(route==='users/get_space_usage')return new Response('{}',{status:403});
  pages++;
  if(pages===1){assert.equal(route,'files/list_folder');return new Response(JSON.stringify({entries:[{'.tag':'file',id:'id:gs1',name:'render.mp4',path_display:'/Grill Sergeant/Fixture/render.mp4',size:10,rev:'v1',content_hash:'a'.repeat(64)},{'.tag':'file',id:'id:private',name:'medical.pdf',path_display:'/VA Claims/medical.pdf',size:99,rev:'v1'}],has_more:true,cursor:'exact-opaque-cursor'}));}
  assert.equal(route,'files/list_folder/continue');assert.deepEqual(body,{cursor:'exact-opaque-cursor'});
  return new Response(JSON.stringify({entries:[{'.tag':'file',id:'id:gs1',name:'render.mp4',path_display:'/Grill Sergeant/Fixture/render.mp4',size:10,rev:'v1',content_hash:'a'.repeat(64)},{'.tag':'file',id:'id:gs2',name:'source.mp4',path_display:'/Grill Sergeant/Fixture/source.mp4',size:20,rev:'v2',content_hash:'b'.repeat(64)}],has_more:false,cursor:'ignored'}));
 };
 const r=createStorageRuntime(async()=>'fixture-secret',{store,clock,request});
 const first=await r.run(input('fixture-scan-operation-0001','scan_dropbox',{maxPages:1}));assert.equal(first.receipt.complete,false);assert.equal(store.record.scans.dropbox.cursor,'exact-opaque-cursor');
 const second=await r.run(input('fixture-scan-operation-0002','scan_dropbox',{maxPages:1}));assert.equal(second.receipt.complete,true);assert.equal(second.storageSnapshot.providers.dropbox.totalIndexedFiles,3);assert.equal(second.storageSnapshot.providers.dropbox.knownIndexedBytes,129);
 assert.equal((await r.query(new URL('https://fixture.test/'))).total,2);assert.ok(!JSON.stringify(second.storageSnapshot).includes('medical.pdf'));assert.equal(second.storageSnapshot.providers.dropbox.totalStorageUsedBytes,null);
});

test('catalog import accepts only same-commit trusted repository paths',async()=>{
 const store=memory(),seen=[],request=async(url)=>{seen.push(url);return new Response(JSON.stringify(catalog()));},r=createStorageRuntime(async()=>'fixture-secret',{store,clock,request});
 const source={commit:'a'.repeat(40)},good=input('fixture-import-operation-0001','import_catalog',{catalogRef:'tools-home/tools/command-center/storage/catalog/baseline-r1.json'});
 await r.run(good,{source});assert.equal(seen[0],'https://raw.githubusercontent.com/keythjyles/Vitals-Tracker-v1.0/'+'a'.repeat(40)+'/tools-home/tools/command-center/storage/catalog/baseline-r1.json');
 await assert.rejects(()=>r.run(input('fixture-import-operation-0002','import_catalog',{catalogRef:'https://evil.test/private'}),{source}),/reference_invalid/);assert.equal(seen.length,1);
});

test('completed board projects queue one preserved review job without cleanup',async()=>{
 const store=memory(),r=createStorageRuntime(async()=>'fixture-secret',{store,clock});
 const board={tasks:{'GS-001':{status:'DONE',assignedAt:'2026-11-20'}}};
 const first=await r.run(input('fixture-reconcile-operation-0001','reconcile'),{board});assert.equal(first.receipt.jobsCreated.length,1);
 const second=await r.run(input('fixture-reconcile-operation-0002','reconcile'),{board});assert.equal(second.receipt.jobsCreated.length,0);assert.equal(second.storageSnapshot.jobs.length,1);
});

test('live board reopening a previously complete project prevents cleanup from stale catalog evidence',async()=>{
 const store=memory(),mock=mockDropbox(store),r=createStorageRuntime(async()=>'fixture-secret',{store,clock,request:mock.request});
 await r.run(input('fixture-ingest-operation-0007','ingest',catalog()));
 const board={tasks:{'fixture-project':{status:'OPEN'}}};
 await assert.rejects(()=>r.run(input('fixture-cleanup-operation-0006','cleanup_dropbox',{assetIds:['temp']}),{board}),/not_eligible/);assert.equal(mock.deleteCalls,0);
});

test('a new event cannot bypass an unresolved exact provider identity transaction',async()=>{
 const store=memory(),mock=mockDropbox(store,{unknownDelete:true}),r=createStorageRuntime(async()=>'fixture-secret',{store,clock,request:mock.request});
 await r.run(input('fixture-ingest-operation-0008','ingest',catalog()));
 const first=await r.run(input('fixture-cleanup-operation-0007','cleanup_dropbox',{assetIds:['temp']}));assert.equal(first.receipt.transactions[0].status,'UNKNOWN');
 const second=await r.run(input('fixture-cleanup-operation-0008','cleanup_dropbox',{assetIds:['temp']}));assert.equal(mock.deleteCalls,1);assert.equal(second.receipt.transactions[0].id,first.receipt.transactions[0].id);assert.equal(second.receipt.transactions[0].status,'COMPLETED');
});

test('a persisted per-file removal survives a lost final operation save and replays without deleting again',async()=>{
 const base=memory();let failCompletion=false;
 const store={read:base.read,get record(){return base.record;},async save(record,rev){
  if(failCompletion&&record.operations['fixture-cleanup-operation-0009']?.status==='COMPLETED'){failCompletion=false;throw Error('Synthetic lost final operation save');}
  return base.save(record,rev);
 }};
 const mock=mockDropbox(store),r=createStorageRuntime(async()=>'fixture-secret',{store,clock,request:mock.request});
 await r.run(input('fixture-ingest-operation-0009','ingest',catalog()));failCompletion=true;
 const operation=input('fixture-cleanup-operation-0009','cleanup_dropbox',{assetIds:['temp']});
 await assert.rejects(()=>r.run(operation),/lost final operation save/);assert.equal(mock.deleteCalls,1);assert.equal(base.record.assets.temp.state,'TRASHED');
 const recovered=await r.run(operation);assert.equal(recovered.persisted,true);assert.equal(mock.deleteCalls,1);assert.equal(recovered.receipt.transactions[0].status,'COMPLETED');
});

test('invalid provider numeric strings, negatives and estimates remain unknown rather than overriding measured types',async()=>{
 const store=memory(),r=createStorageRuntime(async()=>'fixture-secret',{store,clock});
 const result=await r.run(input('fixture-invalid-metrics-0001','ingest',{providers:{library:{totalStorageUsedBytes:'1234',capacityBytes:-1,availableCapacityBytes:1.5,indexedFileCount:'7330',indexedKnownBytes:'50786618708',inventoryTotals:{files:'7330',knownBytes:-20,unknownSizeFiles:'0',complete:true}}}}));
 const p=result.storageSnapshot.providers.library;
 assert.equal(p.totalStorageUsedBytes,null);assert.equal(p.capacityBytes,null);assert.equal(p.availableCapacityBytes,null);assert.equal(store.record.providers.library.indexedFileCount,null);assert.equal(store.record.providers.library.indexedKnownBytes,null);
});

test('a single final composite cannot stand in for distinct preserved source footage',async()=>{
 const store=memory(),mock=mockDropbox(store),r=createStorageRuntime(async()=>'fixture-secret',{store,clock,request:mock.request}),data=catalog();
 data.projects[0].preservedAssets=[{assetId:'final',role:'final'},{assetId:'final',role:'source'}];
 await r.run(input('fixture-ingest-operation-0010','ingest',data));
 await assert.rejects(()=>r.run(input('fixture-cleanup-operation-0010','cleanup_dropbox',{assetIds:['temp']})),/source_category_required/);assert.equal(mock.deleteCalls,0);
});

test('a final and aliased source entry for the same provider object cannot satisfy both preservation requirements',async()=>{
 const store=memory(),mock=mockDropbox(store),r=createStorageRuntime(async()=>'fixture-secret',{store,clock,request:mock.request}),data=catalog();
 data.assets.push({...asset('final','A'),assetId:'alias-source'});data.projects[0].preservedAssets=[{assetId:'final',role:'final'},{assetId:'alias-source',role:'source'}];
 await r.run(input('fixture-ingest-operation-0011','ingest',data));
 await assert.rejects(()=>r.run(input('fixture-cleanup-operation-0011','cleanup_dropbox',{assetIds:['temp']})),/distinct_preserved_sources_required/);assert.equal(mock.deleteCalls,0);
});

test('completed scan retains missing preserved records with an explicit hold without inventing deletion or reclaimed storage',async()=>{
 const store=memory(),request=async(url)=>url.endsWith('users/get_space_usage')?new Response('{}',{status:403}):new Response(JSON.stringify({entries:[],has_more:false,cursor:'unused'})),r=createStorageRuntime(async()=>'fixture-secret',{store,clock,request});
 await r.run(input('fixture-ingest-operation-0012','ingest',catalog()));
 const scanned=await r.run(input('fixture-scan-operation-0003','scan_dropbox',{maxPages:1}));
 assert.equal(store.record.assets.source.category,'A');assert.equal(store.record.assets.source.state,'MISSING_FROM_SCAN');assert.equal(store.record.assets.temp.dependenciesVerified,false);assert.equal(scanned.storageSnapshot.providers.dropbox.storageReclaimedBytes,0);
});

test('private Dropbox catalog import binds immutable revision, file identity, incoming path and compressed byte hash',async()=>{
 const compressed=gzipSync(JSON.stringify(catalog())),digest=createHash('sha256').update(compressed).digest('hex'),rev='01661fc1234567890',fileId='id:fixture-private-catalog',calls=[];
 const request=async(url,options)=>{
  calls.push({url,arg:JSON.parse(options.headers['dropbox-api-arg'])});assert.equal(options.headers.authorization,'Bearer fixture-secret');
  return new Response(compressed,{headers:{'dropbox-api-result':JSON.stringify({id:fileId,rev,path_lower:'/grill sergeant/storage management/incoming/catalog-20261206.json.gz',size:compressed.length})}});
 };
 const store=memory(),r=createStorageRuntime(async()=>'fixture-secret',{store,clock,request});
 const result=await r.run(input('fixture-private-import-0001','import_dropbox_catalog',{catalogFileId:fileId,catalogRev:rev,catalogSha256:digest}));
 assert.equal(result.receipt.assetsIngested,3);assert.equal(result.receipt.catalogRev,rev);assert.deepEqual(calls,[{url:'https://content.dropboxapi.com/2/files/download',arg:{path:'rev:'+rev}}]);
 assert.equal((await r.query(new URL('https://fixture.test/?category=A'))).total,1);
});

test('private catalog import rejects other locations, IDs, revisions, hashes and gzip bombs before saving',async()=>{
 const rev='01661fc1234567890',fileId='id:fixture-private-catalog',good=gzipSync(JSON.stringify(catalog())),bomb=gzipSync('x'.repeat(16000001));
 const cases=[
  {metadata:{path_lower:'/grill sergeant/catalog.json.gz'}},
  {metadata:{path_lower:'/grill sergeant/storage management/incoming/nested/catalog.json.gz'}},
  {metadata:{id:'id:different'}},
  {metadata:{rev:'01661fc9999999999'}},
  {digest:'0'.repeat(64)},
  {body:bomb}
 ];
 for(let i=0;i<cases.length;i++){
  const fixture=cases[i],bytes=fixture.body||good,digest=fixture.digest||createHash('sha256').update(bytes).digest('hex'),metadata={id:fileId,rev,path_lower:'/grill sergeant/storage management/incoming/catalog.json.gz',size:bytes.length,...fixture.metadata};
  const store=memory(),r=createStorageRuntime(async()=>'fixture-secret',{store,clock,request:async()=>new Response(bytes,{headers:{'dropbox-api-result':JSON.stringify(metadata)}})});
  await assert.rejects(()=>r.run(input('fixture-private-reject-'+i.toString().padStart(4,'0'),'import_dropbox_catalog',{catalogFileId:fileId,catalogRev:rev,catalogSha256:digest})),/storage_private_catalog_(identity_mismatch|hash_mismatch|invalid)/);
  assert.equal(store.saves,0);
 }
});

test('storage review jobs persist real progress and finish only after classification, preservation and recoverable cleanup',async()=>{
 const store=memory(),mock=mockDropbox(store),r=createStorageRuntime(async()=>'fixture-secret',{store,clock,request:mock.request}),board={tasks:{'fixture-project':{status:'DONE',completedAt:'2026-11-20T00:00:00Z'}}};
 await r.run(input('fixture-review-ingest-0001','ingest',catalog()),{board});
 const original=structuredClone(store.record.jobs[0]),jobId=original.id;
 await r.run(input('fixture-review-progress-0001','review_job',{jobId,status:'VERIFYING',nextAction:'Verify exact retained source metadata',evidenceRef:'Actual fixture verification manifest',assetsReviewed:['source','final']}),{board});
 assert.equal(store.record.jobs[0].status,'VERIFYING');assert.equal(store.record.jobs[0].assetsReviewedCount,2);assert.equal(store.record.jobs[0].completionKey,original.completionKey);assert.equal(store.record.jobs[0].detectedAt,original.detectedAt);
 await assert.rejects(()=>r.run(input('fixture-review-finish-0001','review_job',{jobId,status:'COMPLETE',nextAction:'No further cleanup for this version',evidenceRef:'Retained manifest',assetsReviewed:['source','final','temp']}),{board}),/temporary_assets_remain/);
 await r.run(input('fixture-review-cleanup-0001','cleanup_dropbox',{assetIds:['temp']}),{board});
 const done=await r.run(input('fixture-review-finish-0002','review_job',{jobId,status:'COMPLETE',nextAction:'Preserve final and sources indefinitely',evidenceRef:'Actual fixture deletion and source metadata receipts',assetsReviewed:['source','final','temp']}),{board});
 assert.equal(done.receipt.status,'COMPLETE');assert.equal(done.storageSnapshot.pendingJobs,0);assert.equal(store.record.jobs[0].history.length,2);assert.equal(store.record.jobs[0].completedAt,original.completedAt);assert.equal(store.record.jobs[0].reviewCompletedAt,'2026-12-06T18:00:00.000Z');
});

test('review job refuses missing evidence, foreign assets, unknown jobs, unclassified records and reopened projects',async()=>{
 const store=memory(),r=createStorageRuntime(async()=>'fixture-secret',{store,clock}),board={tasks:{'fixture-project':{status:'DONE',completedAt:'2026-11-20T00:00:00Z'}}};
 await r.run(input('fixture-review-ingest-0002','ingest',catalog()),{board});const jobId=store.record.jobs[0].id;
 const base={jobId,status:'VERIFYING',nextAction:'Verify actual assets',evidenceRef:'Fixture manifest'};
 for(const [i,patch] of [{evidenceRef:''},{assetsReviewed:['outside-project']},{jobId:'unknown-job'}].entries())await assert.rejects(()=>r.run(input('fixture-review-reject-'+i.toString().padStart(4,'0'),'review_job',{...base,...patch}),{board}),/evidence_required|outside_project|job_unknown/);
 await r.run(input('fixture-review-unclassified-0001','ingest',{assets:[{...asset('source','A'),category:'E',classificationVerified:false}]}),{board});
 await assert.rejects(()=>r.run(input('fixture-review-reject-class-0001','review_job',{...base,status:'CLASSIFIED',assetsReviewed:['source','final','temp']}),{board}),/classification_incomplete/);
 await r.run(input('fixture-review-repair-class-0001','ingest',{assets:[asset('source','A')]}),{board});
 await assert.rejects(()=>r.run(input('fixture-review-reopened-0001','review_job',{...base,status:'COMPLETE',assetsReviewed:['source','final','temp']}),{board:{tasks:{'fixture-project':{status:'OPEN'}}}}),/completion_unverified/);
});

test('a postable review-only job needs actual reviewed project refs and cannot pretend the project is cleanup-complete',async()=>{
 const store=memory(),r=createStorageRuntime(async()=>'fixture-secret',{store,clock}),board={production:{batches:{'fixture-project':{status:'POSTABLE',units:[{id:'unit-1',fingerprint:'v1'}]}}}};
 await r.run(input('fixture-review-only-ingest-0001','ingest',catalog()),{board});const jobId=store.record.jobs[0].id;
 const base={jobId,status:'CLASSIFIED',nextAction:'Retain active postable batch until explicit completion',evidenceRef:'Exact classified fixture asset manifest'};
 await assert.rejects(()=>r.run(input('fixture-review-only-empty-0001','review_job',base),{board}),/actual_assets_required/);
 const classified=await r.run(input('fixture-review-only-classified-0001','review_job',{...base,assetsReviewed:['source','final','temp']}),{board});assert.equal(classified.receipt.status,'CLASSIFIED');
 await assert.rejects(()=>r.run(input('fixture-review-only-complete-0001','review_job',{...base,status:'COMPLETE',assetsReviewed:['source','final','temp']}),{board}),/completion_unverified/);
});

test('a completed project manifest immediately queues one review and a live OPEN board project overrides stale completion',async()=>{
 const store=memory(),r=createStorageRuntime(async()=>'fixture-secret',{store,clock}),project=catalog().projects[0];
 const created=await r.run(input('fixture-manifest-project-0001','project',{project}));assert.equal(created.receipt.jobsCreated.length,1);assert.equal(store.record.jobs[0].projectId,project.id);
 const again=await r.run(input('fixture-manifest-reconcile-0001','reconcile'));assert.equal(again.receipt.jobsCreated.length,0);assert.equal(store.record.jobs.length,1);
 const repeated=await r.run(input('fixture-manifest-project-0002','project',{project}));assert.equal(repeated.receipt.jobsCreated.length,0);assert.equal(store.record.jobs.length,1);
 const otherStore=memory(),other=createStorageRuntime(async()=>'fixture-secret',{store:otherStore,clock});
 const held=await other.run(input('fixture-manifest-livehold-0001','project',{project}),{board:{tasks:{[project.id]:{status:'OPEN'}}}});
 assert.equal(held.receipt.jobsCreated.length,0);assert.equal(otherStore.record.projects[project.id].status,'OPEN');assert.equal(otherStore.record.projects[project.id].completionVerified,false);assert.equal(otherStore.record.jobs.length,0);
});
