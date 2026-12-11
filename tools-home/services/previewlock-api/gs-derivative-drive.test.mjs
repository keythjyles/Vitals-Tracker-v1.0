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
  if(u.pathname==='/upload/drive/v3/files'||u.pathname.startsWith('/upload/drive/v3/files/')){
   let b;if(Buffer.isBuffer(o.body))b=o.body;else{const parts=[];for await(const chunk of o.body)parts.push(chunk);b=Buffer.concat(parts);}const marker=Buffer.from('\r\n\r\n'),metadataStart=b.indexOf(marker)+4;
   const metadataEnd=b.indexOf(Buffer.from('\r\n--'),metadataStart),metadata=JSON.parse(b.subarray(metadataStart,metadataEnd).toString());
   const rawStart=b.indexOf(marker,metadataEnd)+4,rawEnd=b.lastIndexOf(Buffer.from('\r\n--')),raw=b.subarray(rawStart,rawEnd);
   const previous=o.method==='PATCH'?files.find(x=>x.id===u.pathname.split('/').at(-1)):null;
   const f={...previous,...metadata,id:previous?.id||'derivativeFixture'+(++serial),size:String(raw.length),md5Checksum:createHash('md5').update(raw).digest('hex'),trashed:false,capabilities:{canDownload:true},webContentLink:'https://drive.google.com/download/fixture-'+serial,raw};
   if(previous)Object.assign(previous,f);else files.push(f);return response({...f,raw:undefined});
  }
  if(u.pathname==='/drive/v3/files'&&o.method==='POST'){const d=JSON.parse(o.body),f={...d,id:'folderFixture'+(++serial),trashed:false};files.push(f);return response(f);}
  if(u.pathname==='/drive/v3/files'){
   const q=u.searchParams.get('q'),props=[...q.matchAll(/appProperties has \{ key='([^']+)' and value='([^']+)' \}/g)],parent=/'([^']+)' in parents/.exec(q)?.[1],exactName=/\bname='([^']+)'/.exec(q)?.[1];
   return response({files:files.filter(f=>(!q.includes('trashed=false')||f.trashed!==true)&&(!parent||f.parents?.includes(parent))&&(!exactName||f.name===exactName)&&(!q.includes("mimeType='application/vnd.google-apps.folder'")||f.mimeType==='application/vnd.google-apps.folder')&&props.every(m=>f.appProperties?.[m[1]]===m[2])).map(f=>({...f,raw:undefined}))});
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
 const family={id:'original-fixture',name:'Fixture_Master',rootFilename:'Fixture_Master.mp4',rootSha256:hash,relativePath:'Fixture_Master.mp4'};
 const original=await store.mirror({...input,projectId:'originals',name:'Fixture_Master.mp4',family});
 const outputBytes=Buffer.from('actual changed derivative fixture'),outputHash=createHash('sha256').update(outputBytes).digest('hex');
 const output=await store.mirror({...input,projectId:'job-two',name:'2_Fixture_Master.mp4',bytes:outputBytes,hash:outputHash,family:{...family,relativePath:'2_Fixture_Master.mp4'}});
 assert.equal(output.folderId,original.folderId,'direct derivative stays under original folder across different jobs');
 assert.equal(output.trashed,false);assert.equal(output.downloadAllowed,true);assert.equal(output.recipientDownloadTest,'UNOBSERVED');assert.match(output.downloadUrl,/^https:/);
 const coverBytes=Buffer.from('cover fixture'),coverHash=createHash('sha256').update(coverBytes).digest('hex');
 const cover=await store.mirror({...input,projectId:'job-two',name:'2_Fixture_Master.png',mimeType:'image/png',bytes:coverBytes,hash:coverHash,family:{...family,relativePath:'covers/2_Fixture_Master.png'}});
 assert.notEqual(cover.folderId,original.folderId);assert.equal(cover.familyRootId,original.folderId);assert.ok(files.find(x=>x.id===cover.folderId).parents.includes(original.folderId));
 await assert.rejects(store.mirror({...input,family:{...family,relativePath:'../escape.mp4'}}),/Invalid production family/);
 const protectedOutput=files.find(x=>x.id===output.id);protectedOutput.trashed=true;
 const uploadCount=files.filter(x=>x.raw).length;
 await assert.rejects(store.mirror({...input,projectId:'job-two',name:'2_Fixture_Master.mp4',bytes:outputBytes,hash:outputHash,family:{...family,relativePath:'2_Fixture_Master.mp4'}}),/exact production file from Trash/i);
 assert.equal(files.filter(x=>x.raw).length,uploadCount,'a known trashed same-name object is not replaced with an unchecked copy');protectedOutput.trashed=false;
 const rootFolder=files.find(x=>x.id===original.folderId);rootFolder.trashed=true;const beforeRootRetry=files.length;
 await assert.rejects(store.mirror({...input,projectId:'job-two',name:'2_Fixture_Master.mp4',bytes:outputBytes,hash:outputHash,family:{...family,relativePath:'2_Fixture_Master.mp4'}}),/exact production folder must be active/i);
 assert.equal(files.length,beforeRootRetry,'a trashed family root never triggers another root folder');rootFolder.trashed=false;
 const lineageBytes=Buffer.from(JSON.stringify({schema:'GS-Production-Family-1',rootFilename:family.rootFilename,rootSha256:family.rootSha256,revision:1})),lineageInput={projectId:'family-fixture',name:'lineage.json',bytes:lineageBytes,hash:createHash('sha256').update(lineageBytes).digest('hex'),family:{...family,relativePath:'lineage.json'}};
 const firstLineage=await store.mirrorFamilyLineage(lineageInput);
 const revisedBytes=Buffer.from(JSON.stringify({schema:'GS-Production-Family-1',rootFilename:family.rootFilename,rootSha256:family.rootSha256,revision:2}));
 const revisedLineage=await store.mirrorFamilyLineage({...lineageInput,bytes:revisedBytes,hash:createHash('sha256').update(revisedBytes).digest('hex')});
 assert.equal(revisedLineage.id,firstLineage.id,'family pointer retains provider identity');assert.deepEqual(files.find(x=>x.id===firstLineage.id).raw,revisedBytes);
 assert.ok(files.some(x=>x.name.startsWith('Fixture_Master_lineage_')&&x.raw.equals(lineageBytes)),'old lineage bytes are preserved in the same family');
 assert.deepEqual(files.find(x=>x.id===original.id).raw,bytes,'lineage update never rewrites original media');
 await assert.rejects(store.readOriginal(saved.folderId),/Choose an original video/);
 assert.ok(calls.some(x=>x.path.endsWith(saved.id)&&x.method==='GET'));
 await assert.rejects(store.mirror({...input,hash:'0'.repeat(64)}),/Invalid derivative/);
 badReadback=true;await assert.rejects(store.mirror(input),/readback did not match/);
 assert.equal(files.filter(x=>x.raw).length,7,'reconciliation never repeats a byte upload within any project or family');
});
