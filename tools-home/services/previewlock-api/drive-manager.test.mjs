import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createDriveManager} from './drive-manager.mjs';
const MAIL_RECOVERY_FILES = {original:'mailOriginalFixture123',archive:'mailArchiveFixture123',canary:'mailCanaryFixture123'};

const BASE='https://gs-previewlock-api.onrender.com';
const FOLDER='application/vnd.google-apps.folder';
const OWNER='kjiles71@gmail.com';
const SCOPE='https://www.googleapis.com/auth/drive';
const fixture=()=>{
 const calls=[], files=new Map(),uploads=new Map();let serial=0,refreshes=0,email=OWNER,scope=SCOPE;
 const add=(id,name,parents=[],mimeType=FOLDER,extra={})=>files.set(id,{id,name,parents,mimeType,trashed:false,explicitlyTrashed:false,capabilities:{canAddChildren:true,canDownload:true},modifiedTime:'2026-11-21T12:00:00Z',...extra});
 add('rootFixture123','My Drive');add('downloadFixture','Download',['rootFixture123']);add('claimsFixture12','VA Claim',['downloadFixture']);add('cpFolderFixture','C&P Exams',['claimsFixture12']);
 add('reportFixture12','Vision decision.pdf',['cpFolderFixture'],'application/pdf',{size:'17'});
 const get=value=>{const f=files.get(value==='root'?'rootFixture123':value);if(!f)return null;const result=structuredClone(f);let p=f;const seen=new Set();while(p?.parents?.length&&!seen.has(p.id)){seen.add(p.id);p=files.get(p.parents[0]);if(p?.explicitlyTrashed)result.trashed=true;}return result;};
 const json=(x,status=200,headers={})=>new Response(JSON.stringify(x),{status,headers:{'content-type':'application/json',...headers}});
 async function fetcher(input,options={}){
  const u=new URL(input),method=options.method||'GET';calls.push({url:u.href,method,body:options.body,headers:options.headers});
  if(u.hostname==='oauth2.googleapis.com'){
   if(new URLSearchParams(options.body).get('grant_type')==='refresh_token')refreshes++;
   return json({access_token:'fixture-access',refresh_token:'fixture-refresh-private',scope,expires_in:3600});
  }
  if(u.pathname.endsWith('/about'))return json({user:{emailAddress:email,displayName:'Fixture owner'}});
  if(u.pathname==='/upload/drive/v3/files'&&method==='POST'){
   const data=JSON.parse(options.body),uploadId='u'+(++serial);uploads.set(uploadId,{metadata:data,offset:0,size:Number(options.headers['x-upload-content-length'])});
   return new Response('',{status:200,headers:{location:'https://www.googleapis.com/upload/drive/v3/files?upload_id='+uploadId}});
  }
  if(u.pathname==='/upload/drive/v3/files'&&method==='PUT'){
   const upload=uploads.get(u.searchParams.get('upload_id'));if(!upload)return json({},404);
   if(!options.headers['content-range'].startsWith('bytes */'))upload.offset+=options.body.length;
   if(upload.offset<upload.size)return new Response(null,{status:308,headers:upload.offset?{range:'bytes=0-'+(upload.offset-1)}:{}});
   const id='uploadedFixture'+serial;add(id,upload.metadata.name,upload.metadata.parents,upload.metadata.mimeType,{size:String(upload.size)});return json(get(id));
  }
  const match=/\/drive\/v3\/files(?:\/([^/]+))?(\/copy|\/export)?$/.exec(u.pathname);
  if(!match)throw Error('Unexpected provider URL: '+u.origin+u.pathname);
  const itemId=match[1],suffix=match[2];
  if(!itemId&&method==='GET'){
   const q=u.searchParams.get('q')||'',parent=/'([^']+)' in parents/.exec(q)?.[1];
   const folder=parent==='root'?'rootFixture123':parent;
   let results=[...files.keys()].map(get).filter(f=>f.id!=='rootFixture123');
   results=results.filter(f=>q.includes('trashed = true')?f.trashed:!f.trashed);
   if(folder)results=results.filter(f=>f.parents.includes(folder));
   if(q.includes("mimeType = '"+FOLDER+"'"))results=results.filter(f=>f.mimeType===FOLDER);
   return json({files:results});
  }
  if(!itemId&&method==='POST'){const d=JSON.parse(options.body),id='newFolderFixture'+(++serial);add(id,d.name,d.parents,d.mimeType);return json(get(id));}
  const before=get(itemId);if(!before)return json({error:{message:'not found'}},404);
  if(method==='GET'&&(u.searchParams.get('alt')==='media'||suffix==='/export'))return new Response(Buffer.from('%PDF-1.4\nfixture\n'),{headers:{'content-type':suffix? 'application/pdf':before.mimeType,'content-length':'17'}});
  if(method==='GET')return json(before,200,before.version?{etag:'"drive-version-'+before.version+'"'}:{});
  if(method==='PATCH'){
   const data=JSON.parse(options.body),raw=files.get(itemId);
   if(options.headers['if-match']&&options.headers['if-match']!=='"drive-version-'+raw.version+'"')return json({error:{message:'precondition failed'}},412);
   if('trashed'in data){raw.explicitlyTrashed=data.trashed;raw.trashed=data.trashed;}
   if('name'in data)raw.name=data.name;if('starred'in data)raw.starred=data.starred;
   if(data.appProperties)raw.appProperties={...raw.appProperties,...data.appProperties};
   if(data.contentRestrictions)raw.contentRestrictions=data.contentRestrictions[0].readOnly?data.contentRestrictions:[];
   if(raw.version)raw.version=String(Number(raw.version)+1);
   if(u.searchParams.get('addParents'))raw.parents=[u.searchParams.get('addParents')];return json(get(itemId),200,raw.version?{etag:'"drive-version-'+raw.version+'"'}:{});
  }
  if(method==='POST'&&suffix==='/copy'){const d=JSON.parse(options.body),id='copyFixture'+(++serial);add(id,d.name,d.parents,before.mimeType);return json(get(id));}
  throw Error('Unexpected provider method');
 }
 return {fetcher,calls,files,get,uploads,get refreshes(){return refreshes;},set email(v){email=v;},set scope(v){scope=v;}};
};
async function harness(t,f=fixture(),managerOptions={getProductionFamilyProtection:async()=>({verified:true,assets:[]})}){
 let manager=createDriveManager({mailRecoverySources:JSON.stringify(MAIL_RECOVERY_FILES),...managerOptions,key:'fixture-key',clientId:'fixture-client',clientSecret:'fixture-secret',fetcher:f.fetcher});
 const server=http.createServer(async(req,res)=>{if(!await manager.route(req,res,new URL(req.url,BASE))){res.writeHead(404);res.end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const url='http://127.0.0.1:'+server.address().port;
 const call=(path,options={})=>fetch(url+path,{redirect:'manual',...options});
 const login=async()=>{
  const start=await call('/drive/connect');assert.equal(start.status,303);const authURL=new URL(start.headers.get('location'));
  const stateCookie=start.headers.getSetCookie()[0].split(';')[0];
  const callback=await call('/oauth/google/callback?state='+encodeURIComponent(authURL.searchParams.get('state'))+'&code=fixture-code',{headers:{cookie:stateCookie}});
  const session=callback.headers.getSetCookie().find(x=>x.startsWith('__Host-vt-drive='))?.split(';')[0];
  return {start,authURL,callback,session};
 };
 const post=(path,session,payload,requestId='fixture-request-12345')=>call(path,{method:'POST',headers:{cookie:session,origin:BASE,'content-type':'application/json','x-request-id':requestId},body:JSON.stringify(payload)});
 return {f,call,login,post,restart(){manager=createDriveManager({mailRecoverySources:JSON.stringify(MAIL_RECOVERY_FILES),...managerOptions,key:'fixture-key',clientId:'fixture-client',clientSecret:'fixture-secret',fetcher:f.fetcher});}};
}

test('unauthenticated shell exposes no Drive files and performs no provider writes',async t=>{
 const h=await harness(t);const shell=await h.call('/drive/');assert.equal(shell.status,200);assert.match(await shell.text(),/Connect Google Drive/);
 const status=await h.call('/api/drive-manager/status');assert.equal((await status.json()).connected,false);
 assert.equal((await h.call('/api/drive-manager/files?folder=root')).status,401);assert.equal(h.f.calls.length,0);
});
test('one offline full-Drive grant persists across service restart without another login',async t=>{
 const h=await harness(t),auth=await h.login();assert.equal(auth.authURL.searchParams.get('scope'),SCOPE);assert.equal(auth.authURL.searchParams.get('access_type'),'offline');assert.equal(auth.authURL.searchParams.get('redirect_uri'),BASE+'/oauth/google/callback');
 assert.ok(auth.session);assert.doesNotMatch(auth.session,/fixture-refresh-private/);assert.match(auth.callback.headers.getSetCookie().join(';'),/HttpOnly/);
 const read=()=>h.call('/api/drive-manager/files?folder=root',{headers:{cookie:auth.session}});
 await Promise.all([read(),read()]);assert.equal(h.f.refreshes,1);
 h.restart();const response=await read();assert.equal(response.status,200);assert.equal(h.f.refreshes,2);
 assert.equal((await response.json()).files.some(f=>f.name==='Download'),true);
});
test('OAuth rejects wrong accounts, limited scopes and mismatched state',async t=>{
 const h=await harness(t);h.f.email='someoneelse@example.test';const wrong=await h.login();assert.equal(wrong.callback.headers.get('location'),'/drive/?connection=account');assert.equal(wrong.session,undefined);
 h.f.email=OWNER;h.f.scope='https://www.googleapis.com/auth/drive.file';const limited=await h.login();assert.equal(limited.session,undefined);assert.equal(limited.callback.headers.get('location'),'/drive/?connection=failed');
 const bad=await h.call('/oauth/google/callback?state=vt-drive-manager.123.abc.def&code=fixture');assert.equal(bad.headers.get('location'),'/drive/?connection=expired');
});
test('browsing and searching retain real location/trash fields without moving or deleting files',async t=>{
 const h=await harness(t),{session}=await h.login();h.f.files.get('claimsFixture12').trashed=true;h.f.files.get('claimsFixture12').explicitlyTrashed=true;
 const item=await (await h.call('/api/drive-manager/item?id=cpFolderFixture',{headers:{cookie:session}})).json();
 assert.deepEqual(item.path.map(x=>x.name),['My Drive','Download','VA Claim','C&P Exams']);assert.equal(item.item.trashed,true);
 await h.call('/api/drive-manager/files?view=trash&query=Claim',{headers:{cookie:session}});
 const driveWrites=h.f.calls.filter(c=>c.url.includes('/drive/v3/')&&c.method!=='GET');assert.equal(driveWrites.length,0);
 const queryCall=h.f.calls.find(c=>new URL(c.url).searchParams.get('q')?.includes('trashed = true'));assert.ok(queryCall);
});
test('restoration reuses original parent and child IDs and verifies inherited trash state',async t=>{
 const h=await harness(t),{session}=await h.login(),parent=h.f.files.get('claimsFixture12');parent.trashed=true;parent.explicitlyTrashed=true;
 let r=await (await h.post('/api/drive-manager/change',session,{action:'restore',ids:['cpFolderFixture']})).json();assert.equal(r.complete,false);assert.equal(r.results[0].ok,false);
 r=await (await h.post('/api/drive-manager/change',session,{action:'restore',ids:['claimsFixture12','cpFolderFixture']},'fixture-restore-parent')).json();assert.equal(r.complete,true);assert.deepEqual(r.results.map(x=>x.after.id),['claimsFixture12','cpFolderFixture']);assert.equal(h.f.files.size,5);assert.equal(h.f.get('cpFolderFixture').trashed,false);
});
test('moving removes only the observed source parent; cycles and stale renames are rejected',async t=>{
 const h=await harness(t),{session}=await h.login();const response=await h.post('/api/drive-manager/change',session,{action:'move',ids:['claimsFixture12'],targetId:'root'});const result=await response.json();assert.equal(result.complete,true);assert.deepEqual(h.f.get('claimsFixture12').parents,['rootFixture123']);
 const move=h.f.calls.find(c=>c.method==='PATCH');assert.equal(new URL(move.url).searchParams.get('removeParents'),'downloadFixture');assert.equal(JSON.parse(move.body).trashed,undefined);
 let cycle=await (await h.post('/api/drive-manager/change',session,{action:'move',ids:['claimsFixture12'],targetId:'cpFolderFixture'},'fixture-cycle-request')).json();assert.equal(cycle.complete,false);
 const stale=await (await h.post('/api/drive-manager/change',session,{action:'rename',ids:['claimsFixture12'],name:'Changed',expected:{claimsFixture12:{name:'An old name'}}},'fixture-stale-rename')).json();assert.equal(stale.complete,false);assert.equal(h.f.get('claimsFixture12').name,'VA Claim');
});
test('CSRF and invalid actions cannot mutate Drive; duplicate create clicks make one folder',async t=>{
 const h=await harness(t),{session}=await h.login();const payload={name:'Decisions',parentId:'root'};
 const csrf=await h.call('/api/drive-manager/folder',{method:'POST',headers:{cookie:session,origin:'https://untrusted.example','content-type':'application/json','x-request-id':'fixture-request-12345'},body:JSON.stringify(payload)});assert.equal(csrf.status,403);
 const results=await Promise.all([h.post('/api/drive-manager/folder',session,payload),h.post('/api/drive-manager/folder',session,payload)]);const [a,b]=await Promise.all(results.map(r=>r.json()));assert.equal(a.item.id,b.item.id);assert.equal([...h.f.files.values()].filter(x=>x.name==='Decisions').length,1);
 const conflicting=await h.post('/api/drive-manager/folder',session,{name:'Different',parentId:'root'});assert.equal(conflicting.status,409);
 assert.equal((await h.post('/api/drive-manager/change',session,{action:'delete',ids:['claimsFixture12']},'fixture-invalid-delete')).status,400);
});
test('authenticated downloads stream privately, while HTML and SVG cannot execute on the app origin',async t=>{
 const h=await harness(t),{session}=await h.login();let r=await h.call('/api/drive-manager/content?id=reportFixture12',{headers:{cookie:session}});assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);assert.match(r.headers.get('content-disposition'),/^inline/);assert.match(await r.text(),/%PDF/);
 h.f.files.get('reportFixture12').mimeType='text/html';r=await h.call('/api/drive-manager/content?id=reportFixture12',{headers:{cookie:session}});assert.match(r.headers.get('content-disposition'),/^attachment/);
 h.f.files.get('reportFixture12').mimeType='image/svg+xml';r=await h.call('/api/drive-manager/content?id=reportFixture12',{headers:{cookie:session}});assert.match(r.headers.get('content-disposition'),/^attachment/);
});
test('large upload resumes the existing provider session and returns the original verified result',async t=>{
 const h=await harness(t),{session}=await h.login(),size=262148;
 const started=await (await h.post('/api/drive-manager/upload',session,{name:'Cfile.pdf',mimeType:'application/pdf',size,parentId:'root'})).json();assert.ok(started.ticket);assert.doesNotMatch(started.ticket,/upload_id|fixture-access/);
 const put=(range,body)=>h.call('/api/drive-manager/upload-chunk',{method:'PUT',headers:{cookie:session,origin:BASE,'x-upload-ticket':started.ticket,'content-range':range},body});
 const first=await (await put(`bytes 0-262143/${size}`,Buffer.alloc(262144))).json();assert.equal(first.complete,false);assert.equal(first.offset,262144);
 const probe=await (await put(`bytes */${size}`,Buffer.alloc(0))).json();assert.equal(probe.offset,262144);assert.equal(h.f.uploads.size,1);
 const done=await (await put(`bytes 262144-262147/${size}`,Buffer.alloc(4))).json();assert.equal(done.complete,true);assert.equal(Number(done.item.size),size);assert.equal(done.item.name,'Cfile.pdf');
});


test('trusted production references block member, parent and root Trash without mutating unrelated files',async t=>{
 const f=fixture(),h=await harness(t,f,{getProductionFamilyProtection:async()=>({verified:true,assets:[{fileId:'reportFixture12',folderId:'cpFolderFixture'}]})}),{session}=await h.login();
 for(const [index,itemId] of ['reportFixture12','cpFolderFixture','claimsFixture12','downloadFixture'].entries()){
  const result=await (await h.post('/api/drive-manager/change',session,{action:'trash',ids:[itemId],authorized:true},'production-trash-denied-'+index)).json();
  assert.equal(result.complete,false);assert.match(result.results[0].error,/preserved production family/);assert.equal(f.get(itemId).trashed,false);
 }
 // My Drive is shared by every file; its ancestor protection must not turn an
 // unrelated sibling into a protected descendant.
 f.files.set('unrelatedFixture',{id:'unrelatedFixture',name:'Unrelated.txt',mimeType:'text/plain',parents:['rootFixture123'],trashed:false});
 const result=await (await h.post('/api/drive-manager/change',session,{action:'rename',ids:['unrelatedFixture'],name:'Renamed.txt'},'unrelated-file-rename-1')).json();
 assert.equal(result.complete,true);assert.equal(f.get('unrelatedFixture').name,'Renamed.txt');
 assert.equal(f.calls.filter(c=>c.method==='PATCH').length,1);
});

test('unindexed child inside protected family and member move or rename cannot split lineage',async t=>{
 const f=fixture();f.files.set('newFamilyChild12',{id:'newFamilyChild12',name:'2_Original.mp4',mimeType:'video/mp4',parents:['cpFolderFixture'],trashed:false});
 const h=await harness(t,f,{getProductionFamilyProtection:async()=>({verified:true,folderIds:['cpFolderFixture']})}),{session}=await h.login();
 for(const [index,payload] of [{action:'trash',ids:['newFamilyChild12']},{action:'rename',ids:['reportFixture12'],name:'Wrong.pdf'},{action:'move',ids:['reportFixture12'],targetId:'root'}].entries()){
  const result=await (await h.post('/api/drive-manager/change',session,payload,'family-split-denied-'+index)).json();assert.equal(result.complete,false);
 }
 assert.equal(f.calls.filter(c=>c.method==='PATCH').length,0);assert.deepEqual(f.get('reportFixture12').parents,['cpFolderFixture']);assert.equal(f.get('reportFixture12').name,'Vision decision.pdf');
});

test('missing, failing or incomplete trusted protection fails closed while restore remains available',async t=>{
 for(const [index,option] of [{},{getProductionFamilyProtection:async()=>{throw Error('registry down');}},{getProductionFamilyProtection:async()=>({verified:false,assets:[]})},{getProductionFamilyProtection:async()=>({verified:true,fileIds:['missingFixture12']})}].entries()){
  await t.test('protection failure '+index,async t=>{
   const f=fixture(),h=await harness(t,f,option),{session}=await h.login();
   const result=await (await h.post('/api/drive-manager/change',session,{action:'trash',ids:['reportFixture12']},'protection-failure-test-'+index)).json();
   assert.equal(result.complete,false);assert.match(result.results[0].error,/preserved|unavailable/i);assert.equal(f.calls.filter(c=>c.method==='PATCH').length,0);
   f.files.get('reportFixture12').trashed=true;f.files.get('reportFixture12').explicitlyTrashed=true;
   const restored=await (await h.post('/api/drive-manager/change',session,{action:'restore',ids:['reportFixture12']},'protection-restore-test-'+index)).json();assert.equal(restored.complete,true);assert.equal(f.get('reportFixture12').trashed,false);
  });
 }
});

test('marked derivative family cannot be trashed even before its provider receipt is indexed',async t=>{
 const f=fixture();f.files.get('cpFolderFixture').appProperties={gsTool:'GS-TOOL-DERIVATIVE'};
 const h=await harness(t,f),{session}=await h.login();
 const result=await (await h.post('/api/drive-manager/change',session,{action:'trash',ids:['reportFixture12']},'marked-family-trash-denied')).json();assert.equal(result.complete,false);assert.equal(f.calls.filter(c=>c.method==='PATCH').length,0);
});

test('download refuses inherited Trash and denied canDownload before opening media',async t=>{
 const h=await harness(t),{session}=await h.login();h.f.files.get('claimsFixture12').explicitlyTrashed=true;
 let response=await h.call('/api/drive-manager/content?id=reportFixture12&download=1',{headers:{cookie:session}});assert.equal(response.status,409);
 h.f.files.get('claimsFixture12').explicitlyTrashed=false;h.f.files.get('reportFixture12').capabilities.canDownload=false;
 response=await h.call('/api/drive-manager/content?id=reportFixture12&download=1',{headers:{cookie:session}});assert.equal(response.status,403);
 assert.equal(h.f.calls.some(c=>new URL(c.url).searchParams.get('alt')==='media'),false);
});


test('missing parent metadata or mismatched provider identity cannot hide an ancestor from production protection',async t=>{
 for(const fault of ['omitted-parents','invalid-parents','wrong-id']){
  await t.test(fault,async t=>{
   const f=fixture(),provider=f.fetcher;
   f.fetcher=async(input,options={})=>{
    const response=await provider(input,options),url=new URL(input);
    if((options.method||'GET')==='GET'&&url.pathname.endsWith('/files/reportFixture12')&&!url.searchParams.has('alt')){
     const data=await response.json();
     if(fault==='omitted-parents')delete data.parents;
     if(fault==='invalid-parents')data.parents='cpFolderFixture';
     if(fault==='wrong-id')data.id='anotherProviderId';
     return new Response(JSON.stringify(data),{status:200,headers:{'content-type':'application/json'}});
    }
    return response;
   };
   const h=await harness(t,f,{getProductionFamilyProtection:async()=>({verified:true,fileIds:['reportFixture12']})}),{session}=await h.login();
   const result=await (await h.post('/api/drive-manager/change',session,{action:'trash',ids:['claimsFixture12']},'ancestry-unknown-'+fault)).json();
   assert.equal(result.complete,false);assert.match(result.results[0].error,/ancestry could not be verified/);assert.equal(f.calls.filter(c=>c.method==='PATCH').length,0);
  });
 }
});

test('mail protection HTTP routes require primary owner session and same-origin mutations before provider access',async t=>{
 const h=await harness(t);
 assert.equal((await h.call('/api/drive-manager/mail-protection?record=canary')).status,401);
 h.f.email='keythjyles2@gmail.com';const secondary=await h.login(),before=h.f.calls.length;
 assert.equal((await h.call('/api/drive-manager/mail-protection?record=canary',{headers:{cookie:secondary.session}})).status,403);
 assert.equal(h.f.calls.length,before);
 h.f.email=OWNER;const owner=await h.login();
 const csrf=await h.call('/api/drive-manager/mail-protection',{method:'POST',headers:{cookie:owner.session,origin:'https://foreign.example','content-type':'application/json','x-request-id':'mail-protection-csrf'},body:JSON.stringify({record:'canary',action:'lock'})});
 assert.equal(csrf.status,403);assert.equal(h.f.calls.filter(c=>c.method==='PATCH').length,0);
 const arbitrary=await h.call('/api/drive-manager/mail-protection?record='+encodeURIComponent('https://foreign.example/'),{headers:{cookie:owner.session}});
 assert.equal(arbitrary.status,400);assert.equal(h.f.calls.some(c=>c.url.startsWith('https://foreign.example')),false);
});
test('mail protection HTTP adapter uses real ETag, conditional provider reservation and restart read-only reconciliation',async t=>{
 const h=await harness(t),{session}=await h.login(),id=MAIL_RECOVERY_FILES.canary;
 h.f.files.set(id,{id,name:'Isolated capacity copy',mimeType:'application/vnd.google-apps.document',version:'100',modifiedTime:'2026-12-15T15:00:00Z',
  parents:['downloadFixture'],trashed:false,explicitlyTrashed:false,ownedByMe:true,owners:[{emailAddress:OWNER}],
  capabilities:{canModifyOwnerContentRestriction:true,canRemoveContentRestriction:true},appProperties:{existing:'keep'}});
 const inspected=await (await h.call('/api/drive-manager/mail-protection?record=canary',{headers:{cookie:session}})).json();
 assert.equal(inspected.expected.etag,'"drive-version-100"');assert.equal(inspected.writePreconditionAvailable,true);
 const payload={record:'canary',action:'lock',expected:inspected.expected},request='http-mail-protection-test1';
 const response=await h.post('/api/drive-manager/mail-protection',session,payload,request);assert.equal(response.status,200);const saved=await response.json();
 assert.equal(saved.operation.state,'APPLIED');const patches=h.f.calls.filter(c=>c.method==='PATCH');assert.equal(patches.length,2);
 assert.equal(patches[0].headers['if-match'],'"drive-version-100"');assert.equal(patches[1].headers['if-match'],'"drive-version-101"');
 assert.deepEqual(saved.item.parents,['downloadFixture']);assert.equal(saved.item.appProperties.existing,'keep');assert.equal(saved.item.contentRestrictions[0].ownerRestricted,true);
 assert.doesNotMatch(JSON.stringify(saved),/fixture-access|fixture-refresh-private/);assert.match(response.headers.get('cache-control'),/private, no-store/);
 h.restart();const reconciled=await (await h.post('/api/drive-manager/mail-protection',session,payload,request)).json();assert.equal(reconciled.operation.reconciled,true);assert.equal(h.f.calls.filter(c=>c.method==='PATCH').length,2);
});
test('same-runtime repeated protection POST reads current provider state and cannot return a stale applied promise',async t=>{
 const h=await harness(t),{session}=await h.login(),id=MAIL_RECOVERY_FILES.canary;
 h.f.files.set(id,{id,name:'Isolated fixture',mimeType:'application/vnd.google-apps.document',version:'100',modifiedTime:'2026-12-15T15:00:00Z',parents:['downloadFixture'],trashed:false,explicitlyTrashed:false,ownedByMe:true,owners:[{emailAddress:OWNER}],capabilities:{canModifyOwnerContentRestriction:true,canRemoveContentRestriction:true},appProperties:{}});
 const inspected=await (await h.call('/api/drive-manager/mail-protection?record=canary',{headers:{cookie:session}})).json();
 const payload={record:'canary',action:'lock',expected:inspected.expected},request='same-runtime-mail-lock-1';
 assert.equal((await h.post('/api/drive-manager/mail-protection',session,payload,request)).status,200);
 const writes=h.f.calls.filter(c=>c.method==='PATCH').length,before=h.f.calls.length;
 const stillHeld=await (await h.post('/api/drive-manager/mail-protection',session,payload,request)).json();assert.equal(stillHeld.operation.reconciled,true);assert.ok(h.f.calls.length>before);
 h.f.files.get(id).contentRestrictions=[];h.f.files.get(id).version='103';const afterUnlock=h.f.calls.length;
 const rejected=await h.post('/api/drive-manager/mail-protection',session,payload,request);assert.equal(rejected.status,409);assert.match((await rejected.json()).error,/unresolved|changed/i);
 assert.ok(h.f.calls.length>afterUnlock);assert.equal(h.f.calls.filter(c=>c.method==='PATCH').length,writes);
});
test('public Drive script uses opaque role handles; absent private registry cannot expose or mutate a source',async t=>{
 const h=await harness(t,fixture(),{mailRecoverySources:undefined}),{session}=await h.login();
 const script=await (await h.call('/drive/manager.mjs')).text();
 assert.match(script,/mail-protection\?record=/);for(const id of Object.values(MAIL_RECOVERY_FILES))assert.equal(script.includes(id),false);
 const response=await h.call('/api/drive-manager/mail-protection?record=canary',{headers:{cookie:session}});assert.equal(response.status,503);assert.doesNotMatch(await response.text(),/mailCanaryFixture123/);
 assert.equal(h.f.calls.some(c=>new URL(c.url).pathname.includes('/drive/v3/files/')),false);
});
