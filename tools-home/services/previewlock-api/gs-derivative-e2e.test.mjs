// Local acceptance uses real FFmpeg and Python with disposable in-memory provider storage.
// It performs no cloud request, production upload, publication or paid generation.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createDerivativeRoute,createDerivativeExecutor,createDerivativeMemoryStore,RECIPE_01} from './gs-derivative-route.mjs';
const exec=promisify(execFile);
test('real authenticated HTTP original→scene inspect→Recipe01 render→cover crops→private playback', {timeout:120000},async t=>{
 const dir=await mkdtemp(join(tmpdir(),'gs-derivative-http-e2e-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const original=join(dir,'FixtureOriginal.mp4'),art=join(dir,'IndividualFixture.png');
 await exec(process.env.FFMPEG_PATH||'ffmpeg',['-v','error','-nostdin','-filter_threads','1','-f','lavfi','-i','testsrc2=size=180x320:rate=25:duration=2.4','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=2.4','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-threads','1','-c:a','aac','-shortest',original]);
 await exec(process.env.FFMPEG_PATH||'ffmpeg',['-v','error','-nostdin','-filter_threads','1','-f','lavfi','-i','color=c=navy:size=1080x1920','-frames:v','1','-threads','1',art]);
 const executor=createDerivativeExecutor(),cap=await executor.capabilities();assert.equal(cap.ready,true,'Requires Python/FFmpeg/FFprobe and copied engine.py');
 const route=createDerivativeRoute({authenticate:r=>r.headers.authorization==='Bearer fixture'?{kind:'owner'}:null,store:createDerivativeMemoryStore(),executor,memoryProbe:async()=>({processRssBytes:50*1048576,cgroupLimitBytes:512*1048576,cgroupCurrentBytes:60*1048576,anonBytes:50*1048576,fileBytes:10*1048576,inactiveFileBytes:10*1048576})});
 const server=http.createServer(async(req,res)=>{if(!await route(req,res,new URL(req.url,'http://localhost'))){res.writeHead(404);res.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const base='http://127.0.0.1:'+server.address().port+'/api/gs-derivative';
 async function request(path,{method='GET',body,raw=false}={}){const r=await fetch(base+path,{method,headers:{authorization:'Bearer fixture',...(!raw&&body?{'content-type':'application/json'}:{})},body:body===undefined?undefined:raw?body:JSON.stringify(body)});const bytes=Buffer.from(await r.arrayBuffer());let data;try{data=JSON.parse(bytes.toString());}catch{}assert.ok(r.status<400,JSON.stringify({status:r.status,data}));return {bytes,data};}
 const upload=await request('/assets?kind=original&name=FixtureOriginal.mp4',{method:'POST',raw:true,body:await readFile(original)});const sourceId=upload.data.sourceId;
 const scenes=await request('/sources/'+sourceId+'/scenes');assert.equal(scenes.data.metadata.decoded_frames,60);assert.equal(scenes.data.scenes[0].start_frame,0);assert.equal(scenes.data.scenes.at(-1).end_frame,60);
 const submitted=await request('/jobs',{method:'POST',body:{sourceId,recipe:RECIPE_01,creatorId:'GS-FIXTURE-CREATOR',idempotencyKey:'real-http-e2e-recipe01'}});const id=submitted.data.job.id;
 let job;for(let i=0;i<500;i++){job=(await request('/jobs/'+id)).data.job;if(!['QUEUED','RENDERING','SAVING'].includes(job.status))break;await new Promise(r=>setTimeout(r,40));}
 assert.equal(job.status,'RENDERED',JSON.stringify(job));assert.match(job.files[0].name,/^1_FixtureOriginal\.mp4$/);assert.equal(job.manifest.source_sha256,upload.data.asset.sha256);assert.notEqual(job.manifest.source_duration,job.manifest.output_duration);const video=await request('/jobs/'+id+'/files/'+job.files[0].name);assert.equal(video.bytes.length,job.files[0].bytes);
 const artwork=(await request('/assets?kind=artwork&name=IndividualFixture.png',{method:'POST',raw:true,body:await readFile(art)})).data.asset;
 job=(await request('/jobs/'+id+'/cover',{method:'POST',body:{artworkId:artwork.id,composed:true,design:{purpose:'Disposable crop-integrity fixture; not an artistic production.'}}})).data.job;
 assert.equal(job.status,'AWAITING_REVIEW');assert.equal(job.cover.files.length,7);assert.equal(job.cover.sha256,artwork.sha256);const manifest=(await request('/jobs/'+id+'/files/'+job.manifestFile)).data;assert.equal(manifest.cover.sha256,artwork.sha256);assert.equal(manifest.independentReview,'PENDING');assert.deepEqual(manifest.publicationIdentifiers,[]);
});
