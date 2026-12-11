import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createDriveManager} from './drive-manager.mjs';

test('derivative Drive adapter reuses the encrypted owner session and verifies immutable byte readback',async t=>{
 const temp=await mkdtemp(join(tmpdir(),'gs-drive-stream-test-'));t.after(()=>rm(temp,{recursive:true,force:true}));
 const files=[],calls=[];let serial=0,badReadback=false;
 const response=(d,status=200,headers={})=>new Response(JSON.stringify(d),{status,headers});
 const fetcher=async(input,o={})=>{
  const u=new URL(input);calls.push({host:u.host,path:u.pathname,method:o.method||'GET'});
  if(u.hostname==='oauth2.googleapis.com')return response({access_token:'fixture-only',refresh_token:'fixture-refresh',scope:'https://www.googleapis.com/auth/drive',expires_in:3600});
  if(u.pathname.endsWith('/about'))return response({user:{emailAddress:'kjiles71@gmail.com'}});
  if(u.pathname==='/upload/drive/v3/files'){
   let b;if(Buffer.isBuffer(o.body))b=o.body;else{const parts=[];for await(const chunk of o.body)parts.push(chunk);b=Buffer.concat(parts);}const marker=Buffer.from('\r\n\r\n'),metadataStart=b.indexOf(marker)+4;
   const metadataEnd=b.indexOf(Buffer.from('\r\n--'),metadataStart),metadata=JSON.parse(b.subarray(metadataStart,metadataEnd).toString());
   const rawStart=b.indexOf(marker,metadataEnd)+4,rawEnd=b.lastIndexOf(Buffer.from('\r\n--')),raw=b.subarray(rawStart,rawEnd);
   const f={...metadata,id:'derivativeFixture'+(++serial),size:String(raw.length),md5Checksum:createHash('md5').update(raw).digest('hex'),raw};files.push(f);return response({...f,raw:undefined});
  }
  if(u.pathname==='/drive/v3/files'&&o.method==='POST'){const d=JSON.parse(o.body),f={...d,id:'folderFixture'+(++serial)};files.push(f);return response(f);}
  if(u.pathname==='/drive/v3/files'){
   const q=u.searchParams.get('q'),project=/key='projectId' and value='([^']+)'/.exec(q)?.[1],sha=/key='sha256' and value='([^']+)'/.exec(q)?.[1];
   const parent=/'([^']+)' in parents/.exec(q)?.[1];return response({files:files.filter(f=>(!parent||f.parents?.includes(parent))&&(!q.includes("mimeType='application/vnd.google-apps.folder'")||f.mimeType==='application/vnd.google-apps.folder')&&(project?f.appProperties?.projectId===project:sha?f.appProperties?.sha256===sha:false)).map(f=>({...f,raw:undefined}))});
  }
  const id=u.pathname.split('/').at(-1),f=files.find(f=>f.id===id);if(!f)return response({},404);
  if(u.searchParams.get('alt')==='media')return new Response(badReadback?Buffer.from('wrong'):f.raw);
  return response({...f,raw:undefined});
 };
 const manager=createDriveManager({key:'fixture',clientId:'fixture',clientSecret:'fixture',fetcher});
 const call=async(path,cookie='')=>{
  let status,headers,body;const req={method:'GET',headers:{cookie}};
  await manager.route(req,{writeHead(s,h){status=s;headers=h;},end(b){body=b;}},new URL(path,'https://gs-previewlock-api.onrender.com'));return {status,headers,body};
 };
 assert.throws(()=>manager.derivativeStore({headers:{}}),/Connect Google Drive/);
 const start=await call('/drive/connect'),location=new URL(start.headers.location);
 const cookieList=v=>Array.isArray(v)?v:[v];
 const callback=await call('/oauth/google/callback?state='+encodeURIComponent(location.searchParams.get('state'))+'&code=fixture',cookieList(start.headers['set-cookie'])[0].split(';')[0]);
 const cookie=cookieList(callback.headers['set-cookie']).find(x=>x.startsWith('__Host-vt-drive=')).split(';')[0];
 assert.doesNotMatch(cookie,/fixture-refresh/);
 const store=manager.derivativeStore({headers:{cookie}}),bytes=Buffer.from('exact original media fixture'),hash=createHash('sha256').update(bytes).digest('hex');
 const input={projectId:'job-fixture',hash,name:'1_fixture.mp4',mimeType:'video/mp4',bytes};
 const saved=await store.mirror(input);assert.equal(saved.verified,true);assert.equal(saved.sha256,hash);assert.equal(saved.bytes,bytes.length);
 const before=files.length,retry=await store.mirror(input);assert.equal(retry.id,saved.id);assert.equal(files.length,before);
 const imported=await store.readOriginal(saved.id);assert.equal(imported.sha256,hash);assert.deepEqual(imported.bytes,bytes);assert.equal(imported.receipt.id,saved.id);
 const streamed=await store.readOriginalTo(saved.id,join(temp,'existing.mp4'));assert.equal(streamed.sha256,hash);assert.equal(streamed.bytes,bytes.length);assert.deepEqual(await readFile(streamed.localPath),bytes);
 const path=join(temp,'fresh.mp4');await writeFile(path,bytes);const streamedSave=await store.mirrorFile({...input,projectId:'streamed-fixture',filePath:path,bytes:bytes.length});assert.equal(streamedSave.method,'drive-streamed-byte-readback');assert.equal(streamedSave.sha256,hash);
 const same=await store.mirrorFile({...input,projectId:'streamed-fixture',filePath:path,bytes:bytes.length});assert.equal(same.id,streamedSave.id);
 await assert.rejects(store.readOriginal(saved.folderId),/Choose an original video/);
 assert.ok(calls.some(x=>x.path.endsWith(saved.id)&&x.method==='GET'));
 await assert.rejects(store.mirror({...input,hash:'0'.repeat(64)}),/Invalid derivative/);
 badReadback=true;await assert.rejects(store.mirror(input),/readback did not match/);
 assert.equal(files.filter(x=>x.raw).length,2,'reconciliation never repeats a byte upload within either project');
});
