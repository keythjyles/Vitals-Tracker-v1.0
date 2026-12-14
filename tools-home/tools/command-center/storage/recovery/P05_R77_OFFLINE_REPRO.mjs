import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createStorageRuntime,StorageRuntimeError} from '../../../../services/previewlock-api/storage-runtime.mjs';
import {DEFAULT_STORAGE_POLICY} from '../../../../services/previewlock-api/storage-lifecycle.mjs';
const id='storage-weekly-dropbox-20261213-p05-bzs2n9c6';
const input={event:{id},storage:{action:'scan_dropbox',data:{maxPages:1}}};
const fingerprint=createHash('sha256').update(JSON.stringify({action:'scan_dropbox',data:{maxPages:1}})).digest('hex');
const base=()=>({schema:'GS-Storage-1',assets:{},providers:{},projects:{},transactions:{},jobs:[],operations:{},scans:{dropbox:{startedAt:'2026-12-13T19:32:50Z',completedAt:'2026-12-13T23:27:26Z',cursor:null,complete:true,pages:5,indexedFileCount:9569,indexedKnownBytes:834189651,unknownSizeFiles:0}},observations:[],policy:{...DEFAULT_STORAGE_POLICY},updatedAt:'2026-12-13T23:27:26Z'});
const clock=()=>Date.parse('2026-12-14T00:25:00Z');
const rows=[];
{
 const record=base();let calls=[],writes=0;
 const runtime=createStorageRuntime(async()=> 'TEST_ONLY_NOT_A_TOKEN',{clock,store:{read:async()=>({record:structuredClone(record),rev:'test-rev'}),save:async()=>{writes++;throw Error('Unexpected save');}},request:async url=>{calls.push(url);throw Error('Intentionally stop before any provider effect');}});
 await assert.rejects(runtime.run(input,{actor:{sessionId:'TEST_ONLY'},board:{}}),e=>e instanceof StorageRuntimeError&&e.message==='storage_provider_outcome_unknown');
 assert.deepEqual(calls,['https://api.dropboxapi.com/2/files/list_folder']);assert.equal(writes,0);
 rows.push({case:'completed-listing-missing-original-receipt',result:'PASS',observed:'Same original request enters NEW root list_folder; no continuation or idempotent return',mockProviderCalls:1,realProviderCalls:0,writes});
}
{
 const record=base();record.operations[id]={id,action:'scan_dropbox',fingerprint,status:'COMPLETED',receipt:{complete:true,pages:5,indexedFileCount:9569}};let calls=0,writes=0;
 const runtime=createStorageRuntime(async()=> 'TEST_ONLY_NOT_A_TOKEN',{clock,store:{read:async()=>({record:structuredClone(record),rev:'test-rev'}),save:async()=>{writes++;throw Error('Unexpected save');}},request:async()=>{calls++;throw Error('Unexpected provider call');}});
 const got=await runtime.run(input,{actor:{sessionId:'TEST_ONLY'},board:{}});assert.equal(got.idempotent,true);assert.equal(calls,0);assert.equal(writes,0);
 rows.push({case:'matching-original-completed-receipt',result:'PASS',observed:'Idempotent response; zero provider calls and zero writes',mockProviderCalls:calls,realProviderCalls:0,writes});
}
{
 let persisted=base();persisted.scans.dropbox={startedAt:'2026-12-13T19:32:50Z',cursor:'TEST_CURSOR',complete:false,pages:4,indexedFileCount:1,indexedKnownBytes:1,unknownSizeFiles:0,seen:{}};let writes=0,calls=[];
 const runtime=createStorageRuntime(async()=> 'TEST_ONLY_NOT_A_TOKEN',{clock,store:{read:async()=>({record:structuredClone(persisted),rev:'test-rev'}),save:async record=>{persisted=structuredClone(record);writes++;throw new StorageRuntimeError(502,'storage_save_readback_unknown');}},request:async url=>{calls.push(url);return url.endsWith('files/list_folder/continue')?new Response(JSON.stringify({entries:[],has_more:false}),{status:200}):new Response('{}',{status:403});}});
 await assert.rejects(runtime.run(input,{actor:{sessionId:'TEST_ONLY'},board:{}}),e=>e.message==='storage_save_readback_unknown');
 assert.equal(writes,1);assert.equal(persisted.scans.dropbox.complete,true);assert.equal(persisted.scans.dropbox.cursor,null);assert.equal(persisted.operations[id],undefined);
 rows.push({case:'page-save-commits-then-readback-fails',result:'PASS',observed:'Persisted complete listing/cursor null without final operation journal; consistent possible interruption shape, not proof of live root cause',mockProviderCalls:calls.length,realProviderCalls:0,syntheticWrites:writes});
}
console.log(JSON.stringify({schema:'GS-Storage-P05-Offline-Repro-1',scope:'Offline synthetic test of current exact source only. No credentials, live providers, storage mutations, real receipts, or savings.',runtimeGitBlob:'30c15ad1627d1f4feda3b9ca6e90d27c155c833c',lifecycleGitBlob:'69b7068cc70b36a488b418d31960d9020c8fd2c1',cases:rows,conclusion:'Do not replay p05. Missing final receipt permits a root restart. Current action router has no non-scanning original-operation finalization action.'},null,2));
