import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile,writeFile,mkdtemp,rm,stat,readdir} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {Readable,Transform} from 'node:stream';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createDerivativeRoute,createDerivativeMemoryStore,createDerivativeDropboxStore,RECIPE_01} from './gs-derivative-route.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function fixture(t,{store=createDerivativeMemoryStore(),executor:override,driveManager=null,authenticate}={}){
 let active=0,maxActive=0,renders=0;
 const executor={async capabilities(){return {ready:true,python:true,ffmpeg:true,ffprobe:true,engine:true,publishing:false};},async inspect(){return {metadata:{fps:25,decoded_frames:50,width:180,height:320},scenes:[{start_frame:0,end_frame:50}]};},async render(a){active++;maxActive=Math.max(maxActive,active);renders++;assert.equal(a.source_record.immutable,true);assert.equal(sha(await readFile(a.source)),a.source_record.sha256);await pause(8);const bytes=Buffer.from('rendered-video-'+renders),path=join(a.outdir,a.recipe.number+'_Master.mp4');await writeFile(path,bytes);active--;return {output:path,manifest:{output_sha256:sha(bytes),source_sha256:a.source_record.sha256,source_duration:2,output_duration:1.36,qc:{visual_review:'PENDING',audio_review:'PENDING'}}};},async crops(path,dir){const bytes=await readFile(path),out=join(dir,'cover_square.png');await writeFile(out,Buffer.concat([bytes,Buffer.from('-crop')]));return [out];},...override};
 const route=createDerivativeRoute({authenticate:authenticate||((req)=>req.headers.authorization==='Bearer test-owner'?{kind:'owner',auth:'bearer'}:req.headers.authorization==='Bearer worker'?{kind:'worker',scopes:['command.manage']}:null),store,executor,driveManager});
 const server=http.createServer(async(req,res)=>{if(!await route(req,res,new URL(req.url,'http://localhost'))){res.writeHead(404);res.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));const base='http://127.0.0.1:'+server.address().port;
 async function call(path,method='GET',value,headers={}){const r=await fetch(base+'/api/gs-derivative'+path,{method,headers:{authorization:'Bearer test-owner',...(value&&!Buffer.isBuffer(value)?{'content-type':'application/json'}:{}),...headers},body:value===undefined?undefined:Buffer.isBuffer(value)?value:JSON.stringify(value)});const bytes=Buffer.from(await r.arrayBuffer());let data;try{data=JSON.parse(bytes.toString());}catch{}return {status:r.status,data,bytes,headers:r.headers};}
 async function asset(kind='original',name='Master.mp4',bytes=Buffer.from('original-video')){const r=await call('/assets?kind='+kind+'&name='+encodeURIComponent(name),'POST',bytes);assert.equal(r.status,201,JSON.stringify(r.data));return r.data.asset;}
 async function job(sourceId,key='stable-test-attempt-001',recipe=structuredClone(RECIPE_01)){return call('/jobs','POST',{sourceId,recipe,creatorId:'GS-CREATOR',idempotencyKey:key});}
 async function terminal(id){for(let i=0;i<100;i++){const r=await call('/jobs/'+id);if(!['QUEUED','RENDERING','SAVING'].includes(r.data.job.status))return r.data.job;await pause(5);}throw Error('job did not complete');}
 return {call,asset,job,terminal,store,route,counters:()=>({renders,maxActive}),base};
}
test('all registry and bytes APIs require the existing owner principal',async t=>{
 const f=await fixture(t);assert.equal((await f.call('/status','GET',undefined,{authorization:''})).status,401);assert.equal((await f.call('/status','GET',undefined,{authorization:'Bearer worker'})).status,401);const ok=await f.call('/status');assert.equal(ok.data.capabilities.publishing,false);assert.equal(ok.data.registry.jobs.length,0);
});
test('cross-origin writes are rejected without affecting server-to-server clients',async t=>{
 const f=await fixture(t);let r=await f.call('/assets?kind=original&name=Master.mp4','POST',Buffer.from('x'),{origin:'https://other.example'});assert.equal(r.status,403);assert.equal(r.data.error,'same_origin_write_required');r=await f.call('/assets?kind=original&name=Master.mp4','POST',Buffer.from('x'),{'sec-fetch-site':'cross-site'});assert.equal(r.status,403);assert.equal((await f.call('/status')).data.registry.assets.length,0);await f.asset();
});
test('immutable original upload checks hashes, derivative names and known derivative bytes',async t=>{
 const f=await fixture(t);assert.equal((await f.call('/assets?kind=original&name=1_Master.mp4','POST',Buffer.from('x'))).status,409);assert.equal((await f.call('/assets?kind=original&name=Master.mp4','POST',Buffer.from('x'),{'x-content-sha256':'0'.repeat(64)})).status,409);assert.equal((await f.call('/assets?kind=original&name=..%2Fsecret','POST',Buffer.from('x'))).status,400);
 const a=await f.asset(),again=await f.asset();assert.equal(a.id,again.id);const pending=await f.job(a.id),done=await f.terminal(pending.data.job.id);const video=await f.call('/jobs/'+done.id+'/files/'+done.files[0].name);const known=await f.call('/assets?kind=original&name=RenamedMaster.mp4','POST',video.bytes);assert.equal(known.status,409);assert.equal(known.data.error,'known_derivative_cannot_be_original');
});
test('Recipe01 is protected; numbered copies have CAS edits and revision history',async t=>{
 const f=await fixture(t);let r=await f.call('/recipes/1','PUT',{recipe:{...RECIPE_01,speed:1.05}});assert.equal(r.status,409);r=await f.call('/recipes/2','PUT',{recipe:{...RECIPE_01,number:2,speed:1.05}});assert.equal(r.data.recipe.revision,1);r=await f.call('/recipes/2','PUT',{recipe:{...RECIPE_01,number:2,speed:1.06}});assert.equal(r.status,409);r=await f.call('/recipes/2','PUT',{expectedRevision:1,recipe:{...RECIPE_01,number:2,speed:1.06}});assert.equal(r.data.recipe.revision,2);assert.equal((await f.call('/status')).data.registry.recipeHistory.length,1);
});
test('FIFO1 jobs snapshot recipes, deduplicate stable attempts, preserve private range delivery',async t=>{
 const f=await fixture(t),a=await f.asset(),one=await f.job(a.id),duplicate=await f.job(a.id);assert.equal(duplicate.data.job.id,one.data.job.id);assert.equal(duplicate.data.reused,true);const conflict=await f.job(a.id,'stable-test-attempt-001',{...RECIPE_01,name:'different'});assert.equal(conflict.status,409);
 const two=await f.job(a.id,'stable-test-attempt-002');const [j,k]=await Promise.all([f.terminal(one.data.job.id),f.terminal(two.data.job.id)]);assert.equal(j.status,'RENDERED');assert.equal(k.status,'RENDERED');assert.deepEqual(f.counters(),{renders:2,maxActive:1});assert.equal(j.reviewStatus,'PENDING');assert.deepEqual(j.publicationIdentifiers,[]);assert.equal(j.files[0].driveMirror.verified,false);
 const url='/jobs/'+j.id+'/files/'+j.files[0].name,r=await f.call(url,'GET',undefined,{range:'bytes=0-4'});assert.equal(r.status,206);assert.equal(r.bytes.length,5);assert.match(r.headers.get('content-range'),/^bytes 0-4\//);assert.equal((await f.call(url,'GET',undefined,{authorization:''})).status,401);assert.equal((await f.call('/jobs/'+j.id+'/files/unknown.mp4')).status,404);
});
test('score substitution refuses a mixed-master-only destructive replacement',async t=>{
 const f=await fixture(t),a=await f.asset(),score=await f.asset('score','score.wav',Buffer.from('score'));const p={sourceId:a.id,recipe:{...RECIPE_01,number:2},creatorId:'GS-CREATOR',idempotencyKey:'stable-score-attempt-001',scoreId:score.id};const r=await f.call('/jobs','POST',p);assert.equal(r.status,409);assert.equal(r.data.error,'score_substitution_requires_isolated_narration');assert.equal(f.counters().renders,0);
});
test('cover uniqueness and exact independent report hashes guard passing review records',async t=>{
 const f=await fixture(t),a=await f.asset(),job=await f.job(a.id);let j=await f.terminal(job.data.job.id);const art=await f.asset('artwork','individual.png',Buffer.from('individual-cover'));const r=await f.call('/jobs/'+j.id+'/cover','POST',{artworkId:art.id,composed:true,design:{title:'MY SON'}});assert.equal(r.status,200);j=r.data.job;assert.equal(j.cover.reviewStatus,'PENDING');assert.equal(j.manifest.cover.productionSha256,j.files[0].sha256);const files=j.files.filter(x=>x.name.endsWith('.mp4')||j.cover.files.some(c=>c.name===x.name)).map(({name,sha256})=>({name,sha256}));
 const review={reviewerId:'GS-CREATOR',readiness:'PASS',report:'Inspected the actual exact media, cover and crop previews.',files,limits:[]};assert.equal((await f.call('/jobs/'+j.id+'/reviews','POST',review)).status,409);review.reviewerId='GS-INDEPENDENT';review.files=[{...files[0],sha256:'0'.repeat(64)},...files.slice(1)];assert.equal((await f.call('/jobs/'+j.id+'/reviews','POST',review)).status,409);review.files=files;assert.equal((await f.call('/jobs/'+j.id+'/reviews','POST',review)).data.error,'passing_review_requires_all_coverage_and_no_limits');review.limits=['No physical phone or audio listening capability'];review.readiness='LIMITED';const saved=await f.call('/jobs/'+j.id+'/reviews','POST',review);assert.equal(saved.status,201);assert.equal(saved.data.job.reviewStatus,'LIMITED');assert.equal(saved.data.job.status,'REVIEWED_LIMITED');assert.equal(saved.data.review.artisticAcceptance,'NOT_ESTABLISHED');assert.match(saved.data.job.manifestFile,/manifest_review-/);const snapshot=await f.call('/jobs/'+j.id+'/files/'+saved.data.job.manifestFile);assert.equal(snapshot.data.independentReview.readiness,'LIMITED');assert.equal(snapshot.data.coverReview,'UNOBSERVED');assert.equal(snapshot.data.cover.reviewStatus,'UNOBSERVED');assert.equal(snapshot.data.qc.audio_review,'UNOBSERVED');assert.equal(snapshot.data.renderQc.audio_review,'PENDING');
 review.readiness='PASS';review.limits=[];review.checks=['opening_frames','ending_frames','all_scenes','pitch','audio_sync','visual_continuity','export_integrity','portrait_cover','square_crop','portrait_crops','phone_readability'].map(criterion=>({criterion,result:'PASS',evidenceRef:'disposable-HTTP-fixture-only'}));const reported=await f.call('/jobs/'+j.id+'/reviews','POST',review);assert.equal(reported.status,201);assert.equal(reported.data.job.status,'REVIEWED');assert.equal(reported.data.job.cover.reviewStatus,'REPORTED_PASS');const reviewedManifest=await f.call('/jobs/'+j.id+'/files/'+reported.data.job.manifestFile);assert.equal(reviewedManifest.data.coverReview,'REPORTED_PASS');assert.equal(reviewedManifest.data.qc.audio_review,'REPORTED_PASS');assert.equal(reviewedManifest.data.renderQc.audio_review,'PENDING');assert.match(reviewedManifest.data.independentReview.identityBasis,/not cryptographically authenticated/);
 const second=await f.job(a.id,'stable-cover-attempt-002');const k=await f.terminal(second.data.job.id);assert.equal((await f.call('/jobs/'+k.id+'/cover','POST',{artworkId:art.id,composed:true})).status,409);
});
test('restart marks in-flight work for reconciliation and never repeats rendering',async t=>{
 const s=createDerivativeMemoryStore();const snap=await s.readState();snap.state.jobs.push({id:'job-interrupted',idempotencyKey:'old-attempt-stable',status:'SAVING',instanceId:'old-process',files:[],creatorId:'GS-CREATOR'});await s.writeState(snap.state,snap.rev);const f=await fixture(t,{store:s});const r=await f.call('/status');assert.equal(r.data.registry.jobs[0].status,'NEEDS_RECONCILIATION');assert.equal(f.counters().renders,0);
});
test('exact originals and outputs mirror only through the existing private Drive session',async t=>{
 const mirrored=[];const driveManager={derivativeStore(){return {async mirror(v){assert.ok(Buffer.isBuffer(v.bytes));assert.equal(sha(v.bytes),v.hash);mirrored.push(v.name);return {verified:true,id:'drive-fixture-'+mirrored.length,sha256:v.hash,bytes:v.bytes.length};}};}};
 const f=await fixture(t,{driveManager}),a=await f.asset(),r=await f.job(a.id),j=await f.terminal(r.data.job.id);assert.equal(a.driveMirror.verified,true);assert.ok(j.files.every(x=>x.driveMirror.verified));assert.equal(mirrored.length,3);
});
test('an existing Drive original imports without a phone upload and preserves its verified identity',async t=>{
 const bytes=Buffer.from('verified-existing-Drive-master'),digest=sha(bytes);let name='DriveMaster.mp4';
 const driveManager={derivativeStore(){return {async readOriginalTo(fileId,file){assert.equal(fileId,'drive-original-fixture');await writeFile(file,bytes,{flag:'wx'});return {name,bytes:bytes.length,sha256:digest,localPath:file,receipt:{verified:true,id:fileId,sha256:digest,bytes:bytes.length}};}};}};
 const f=await fixture(t,{driveManager});const first=await f.call('/assets/import-drive','POST',{fileId:'drive-original-fixture'});assert.equal(first.status,201);assert.equal(first.data.asset.sha256,digest);assert.equal(first.data.asset.driveMirror.id,'drive-original-fixture');
 const retry=await f.call('/assets/import-drive','POST',{fileId:'drive-original-fixture'});assert.equal(retry.data.sourceId,first.data.sourceId);assert.equal((await f.call('/status')).data.registry.sources.length,1);
 name='1_Derivative.mp4';assert.equal((await f.call('/assets/import-drive','POST',{fileId:'drive-original-fixture'})).status,409);
 const absent=await fixture(t);assert.equal((await absent.call('/assets/import-drive','POST',{fileId:'drive-original-fixture'})).status,401);
});
test('rendering bounds simultaneous asset, backup, cover and large media-buffer work',async t=>{
 let release,passes=0;const gate=new Promise(r=>{release=r;});t.after(()=>release());
 const f=await fixture(t,{executor:{async render(a){passes++;if(passes===2)await gate;const b=Buffer.alloc(5*1024*1024,7),out=join(a.outdir,'1_Master.mp4');await writeFile(out,b);return {output:out,manifest:{output_sha256:sha(b)}};}}});
 const source=await f.asset(),first=await f.job(source.id,'busy-guard-first-attempt'),j=await f.terminal(first.data.job.id);const second=await f.job(source.id,'busy-guard-second-attempt');
 assert.equal((await f.call('/assets?kind=artwork&name=other.png','POST',Buffer.from('x'))).status,409);
 assert.equal((await f.call('/assets/import-drive','POST',{fileId:'unused-fixture'})).status,409);
 assert.equal((await f.call('/jobs/'+j.id+'/files/'+j.files[0].name)).status,409);
 assert.equal((await f.call('/jobs/'+j.id+'/cover','POST',{})).status,409);
 assert.equal((await f.call('/jobs/'+j.id+'/backup','POST',{})).status,409);
 release();await f.terminal(second.data.job.id);assert.equal((await f.call('/jobs/'+j.id+'/files/'+j.files[0].name)).status,200);
});
test('Dropbox adapter verifies actual raw saved bytes and CAS state, retaining immutable identities',async()=>{
 const files=new Map();let rev=0;const request=async(url,o)=>{if(url.endsWith('/create_folder_v2'))return new Response('{}');const arg=JSON.parse(o.headers['dropbox-api-arg']);if(url.endsWith('/download')){if(!files.has(arg.path))return new Response('not_found',{status:409});const f=files.get(arg.path);return new Response(f.data,{headers:{'dropbox-api-result':JSON.stringify({rev:f.rev})}});}if(url.endsWith('/upload')){const old=files.get(arg.path);if(old&&arg.mode['.tag']==='add'||arg.mode['.tag']==='update'&&old?.rev!==arg.mode.update)return new Response('conflict',{status:409});const f={data:Buffer.from(o.body),rev:String(++rev)};files.set(arg.path,f);return new Response(JSON.stringify({rev:f.rev}));}throw Error('unexpected provider URL');};const store=createDerivativeDropboxStore(async()=>'<private-test-token>',request);const first=await store.readState();await store.writeState(first.state,first.rev);const second=await store.readState();assert.equal(second.state.schema,'GS-Derivative-Registry-1');assert.ok(second.rev);const p='/Grill Sergeant/Derivative Engine/assets/exact/test.mp4',r=await store.put(p,Buffer.from('exact'));assert.equal(r.readbackVerified,true);assert.deepEqual(await store.get(p),Buffer.from('exact'));await assert.rejects(store.put(p,Buffer.from('changed')),/immutable_asset_conflict/);
});
test('large binary adapter streams uploads and readbacks, detects corruption and reconciles without another upload',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'gs-derivative-stream-'));t.after(()=>rm(dir,{recursive:true,force:true}));const original=join(dir,'source.mp4'),saved=join(dir,'provider.mp4');
 await writeFile(original,Buffer.alloc(6*1024*1024,43));const expected={bytes:6*1024*1024,sha256:sha(await readFile(original))};let present=false,uploads=0,corrupt=true,maxUploadChunk=0;
 const request=async(url,o)=>{if(url.endsWith('/create_folder_v2'))return new Response('{}');if(url.endsWith('/upload')){assert.equal(o.duplex,'half');assert.equal(o.headers['content-length'],String(expected.bytes));assert.equal(Buffer.isBuffer(o.body),false);uploads++;async function* chunks(){for await(const c of o.body){maxUploadChunk=Math.max(maxUploadChunk,c.length);yield c;}}await writeFile(saved,chunks());present=true;return new Response('{"rev":"provider-rev"}');}if(url.endsWith('/download')){if(!present)return new Response('not_found',{status:409});let stream=createReadStream(saved);if(corrupt){let changed=false;stream=stream.pipe(new Transform({transform(c,e,next){if(!changed){c[0]^=1;changed=true;}next(null,c);}}));}return new Response(Readable.toWeb(stream),{headers:{'dropbox-api-result':JSON.stringify({rev:'provider-rev',size:(await stat(saved)).size})}});}throw Error('Unexpected fixture URL');};
 const store=createDerivativeDropboxStore(async()=>'<local-only>',request),path='/Grill Sergeant/Derivative Engine/assets/exact/source.mp4';
 await assert.rejects(store.putFile(path,original,expected),/derivative_asset_readback_failed/);assert.equal(uploads,1);assert.ok(maxUploadChunk<=128*1024);
 corrupt=false;const reconciled=await store.putFile(path,original,expected);assert.equal(reconciled.reused,true);assert.equal(reconciled.readbackVerified,true);assert.equal(uploads,1,'same exact uncertain upload is independently reconciled, never repeated');
 const fetched=await store.downloadTo(path,join(dir,'verified-download.mp4'),expected);assert.equal(fetched.sha256,expected.sha256);assert.equal(fetched.bytes,expected.bytes);await assert.rejects(store.get(path),/control_record_too_large/);
 corrupt=true;await assert.rejects(store.downloadTo(path,join(dir,'corrupt-download.mp4'),expected),/source_identity_changed/);
});
test('the heavy-operation lock serializes whole upload storage phases while status remains available',async t=>{
 const store=createDerivativeMemoryStore();let active=0,maximum=0;const putFile=store.putFile;store.putFile=async(...args)=>{active++;maximum=Math.max(maximum,active);await pause(30);try{return await putFile(...args);}finally{active--;}};
 const f=await fixture(t,{store}),one=f.asset('original','one.mp4',Buffer.alloc(128*1024,1)),two=f.asset('original','two.mp4',Buffer.alloc(128*1024,2));await pause(10);assert.equal((await f.call('/status')).status,200);const [a,b]=await Promise.all([one,two]);assert.notEqual(a.id,b.id);assert.equal(maximum,1);
});
test('corrupt private downloads return an HTTP identity error, clean scratch, and preserve API responsiveness',async t=>{
 const f=await fixture(t),original=await f.asset(),submitted=await f.job(original.id),job=await f.terminal(submitted.data.job.id);const video=job.files.find(x=>x.name.endsWith('.mp4'));const before=(await readdir(tmpdir())).filter(x=>x.startsWith('gs-derivative-private-read-')).sort();
 f.store.files.set(video.storagePath,Buffer.from('corrupted-provider-bytes'));
 const bad=await f.call('/jobs/'+job.id+'/files/'+video.name);assert.equal(bad.status,409);assert.equal(bad.data.error,'source_identity_changed');assert.equal((await f.call('/status')).status,200);
 const after=(await readdir(tmpdir())).filter(x=>x.startsWith('gs-derivative-private-read-')).sort();assert.deepEqual(after,before);
});
test('a lost binary-save receipt reconciles exact checkpointed files without rerendering or another upload',async t=>{
 const store=createDerivativeMemoryStore(),putFile=store.putFile;let mediaWrites=0,loseReceipt=true;
 store.putFile=async(path,...args)=>{mediaWrites++;const receipt=await putFile(path,...args);if(path.endsWith('.manifest.json')&&loseReceipt){loseReceipt=false;throw Error('simulated lost provider receipt');}return receipt;};
 const f=await fixture(t,{store}),a=await f.asset(),submitted=await f.job(a.id),job=await f.terminal(submitted.data.job.id);assert.equal(job.status,'NEEDS_RECONCILIATION');assert.equal(job.pendingFiles.length,2);assert.ok(job.manifest.output_sha256);const before=mediaWrites;
 const reconciled=await f.call('/jobs/'+job.id+'/reconcile','POST',{});assert.equal(reconciled.status,200);assert.equal(reconciled.data.job.status,'RENDERED');assert.ok(reconciled.data.reconciliation.observations.every(x=>x.result==='MATCH'));assert.equal(reconciled.data.reconciliation.mediaRetried,false);assert.equal(mediaWrites,before);assert.equal(f.counters().renders,1);
 const video=reconciled.data.job.files.find(x=>x.name.endsWith('.mp4'));assert.equal((await f.call('/jobs/'+job.id+'/files/'+video.name)).status,200);
});
