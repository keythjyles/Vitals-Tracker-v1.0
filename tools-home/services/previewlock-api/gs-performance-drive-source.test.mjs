import test from 'node:test';
import assert from 'node:assert/strict';
import {createPerformanceDriveSource,parseMetricoolSource,DRIVE_SOURCE_SCOPE} from './gs-performance-drive-source.mjs';
import {PerformanceStore,createMemoryAdapter,emptyState} from './gs-performance-store.mjs';
const now=Date.parse('2026-12-10T20:00:00Z'),email='kjiles71@gmail.com',folderId='fixture-folder-123';
const columns={instagram:['IGRE02','IGRE04','IGRE06','IGRE03','IGRE23','IGRE10','IGRE07','IGRE21','IGRE12','IGRE24','IGRE25'],tiktok:['TKPO02','TKPO03','TKPO05','TKPO07','TKPO08','TKPO09','TKPO10','TKPO23','TKPO06','TKPO14'],youtube:['YTVV02','YTVV04','YTVV05','YTVV17','YTVV06','YTVV07','YTVV08','YTVV09','YTVV11','YTVV12','YTVV14']};
const envelope=()=>({brandId:'7457339',started:'2026-12-10T19:00:00Z',observedAtUtc:'2026-12-10T19:00:03Z',reportingWindow:{from:'2026-10-01T00:00:00-05:00',to:'2026-12-10T23:59:59-06:00',timezone:'America/Chicago'},sources:{instagram:{metrics:[...columns.instagram],retrievedAtUtc:'2026-12-10T19:00:01Z',result:{text:JSON.stringify({rows:[['20261201120000','ig1','https://instagram.com/reel/source/','fixture',100,3,0,1,0,2,30]]})}},tiktok:{metrics:[...columns.tiktok],retrievedAtUtc:'2026-12-10T19:00:02Z',result:{text:JSON.stringify({rows:[['20261201120000','https://tiktok.com/@fixture/video/12345','fixture',200,4,0,0,null,10,null]]})}},youtube:{metrics:[...columns.youtube],retrievedAtUtc:'2026-12-10T19:00:03Z',result:{text:JSON.stringify({rows:[['20261201120000','public12345','https://youtube.com/watch?v=public12345','fixture',300,2,4,1,0,0,null],['20261201120000','lhzMYZOfKQQ','https://youtube.com/watch?v=lhzMYZOfKQQ','historical-unlisted',900,2,4,1,0,0,null]]})}}}});
function cas(){let record=null,rev=0;return {async read(){return {record:structuredClone(record),rev:rev?String(rev):null};},async save(value,expected){assert.equal(expected,rev?String(rev):null);record=structuredClone(value);return String(++rev);},peek:()=>record};}
const meta=(id='doc1',extra={})=>({id,name:'GS05 private Metricool source 20261210T190000000Z',mimeType:'application/vnd.google-apps.document',modifiedTime:'2026-12-10T19:00:05Z',version:'1',parents:[folderId],owners:[{emailAddress:email}],shared:false,trashed:false,...extra});
function harness(options={}){
 const grants=cas(),archives=new Map(),store=new PerformanceStore(createMemoryAdapter(emptyState())),calls=[];let exported=0,exchanges=0,clockValue=now;
 const request=async(url,init={})=>{
  calls.push(url);
  if(url==='https://oauth2.googleapis.com/token'){exchanges++;if(options.refreshError&&init.body.get('grant_type')==='refresh_token')return Response.json({error:'invalid_grant'},{status:400});return Response.json({access_token:'secret-access',refresh_token:'secret-refresh',expires_in:3600,scope:options.scope||DRIVE_SOURCE_SCOPE});}
  const u=new URL(url);
  if(u.pathname.endsWith('/about'))return Response.json({user:{emailAddress:options.email||email}});
  if(u.pathname.endsWith('/files/'+folderId))return Response.json(meta(folderId,{mimeType:'application/vnd.google-apps.folder',parents:[],...(options.folder||{})}));
  if(u.pathname.endsWith('/files')){
   if(options.deepPages){const n=Number(u.searchParams.get('pageToken')||0);if(n<5)return Response.json({files:Array.from({length:100},(_,i)=>meta('old'+(n*100+i))),nextPageToken:String(n+1)});return Response.json({files:[meta('doc1')]});}
   if((options.pages||options.knownPage)&&!u.searchParams.has('pageToken'))return Response.json({files:options.knownPage?Array.from({length:100},(_,i)=>meta('old'+i)):[],nextPageToken:'second'});
   return Response.json({files:[meta('doc1',options.doc||{})]});
  }
  if(u.pathname.endsWith('/export')){exported++;return new Response(Buffer.from(JSON.stringify(options.raw||envelope())));}
  if(u.pathname.endsWith('/files/doc1'))return Response.json(meta('doc1',options.wrongId?{id:'otherDoc'}:options.changeAfterExport&&exported?{version:'2'}:options.doc||{}));
  throw Error('Unexpected fake request '+url);
 };
 let source;const build=()=>createPerformanceDriveSource({key:'k'.repeat(32),clientId:'fixture-client',clientSecret:'fixture-secret',folderId,store,grantStore:grants,archiveStore:sha=>{if(options.archiveFailure)throw Error('private archive unavailable');if(!archives.has(sha))archives.set(sha,cas());const a=archives.get(sha);return options.archiveCorrupt?{save:a.save,read:async()=>{const x=await a.read();if(x.record)x.record.rawBase64='corrupt';return x;}}:a;},authenticate:req=>req.owner==='worker'?{kind:'worker'}:req.owner?{kind:'owner',auth:req.owner==='cookie'?'cookie':'bearer'}:null,request,clock:()=>clockValue});source=build();const restart=()=>{source=build();};
 async function call(path,method='GET',{owner=true,cookie='',origin,gsHeader}={}){const headers={};let data='';const res={writeHead(status,h){this.status=status;Object.assign(headers,h);},end(body=''){data+=body;}};await source.route({method,owner,headers:{cookie,origin,'x-gs-command':gsHeader}},res,new URL('https://gs-previewlock-api.onrender.com'+path));return {status:res.status,headers,data,json:()=>JSON.parse(data)};}
 async function connect(){const b=await call('/api/gs-performance/drive-source/connect','POST');assert.equal(b.status,200);const u=new URL(b.json().authorizationUrl);assert.equal(u.searchParams.get('scope'),DRIVE_SOURCE_SCOPE);assert.equal(u.searchParams.get('code_challenge_method'),'S256');const cookie=b.headers['set-cookie'].split(';')[0];const path='/oauth/google/callback?state='+encodeURIComponent(u.searchParams.get('state'))+'&code=fixture-code';if(options.restartBeforeCallback)restart();const r=await call(path,'GET',{cookie});return {result:r,path,cookie};}
 return {get source(){return source;},restart,advance:ms=>{clockValue+=ms;},call,connect,store,grants,archives,calls,get exported(){return exported;},get exchanges(){return exchanges;}};
}
test('native source preserves each platform time, UTC dates, raw scopes and historical visibility holds',()=>{
 const x=parseMetricoolSource(Buffer.from(JSON.stringify(envelope())),{now});assert.deepEqual(x.batches.map(b=>b.observedAtUtc),['2026-12-10T19:00:01Z','2026-12-10T19:00:02Z','2026-12-10T19:00:03Z']);assert.equal(x.batches[2].publications.length,1);assert.equal(x.batches[0].publications[0].publishedAtUtc,'2026-12-01T12:00:00.000Z');assert.equal(x.batches[2].publications[0].metrics.watch_time_seconds,120);
 for(const mutate of [x=>x.brandId='wrong',x=>x.sources.instagram.metrics.reverse(),x=>x.sources.instagram.retrievedAtUtc='2030-01-01T00:00:00Z',x=>x.reportingWindow.timezone='UTC',x=>delete x.sources.tiktok]){const x=envelope();mutate(x);assert.throws(()=>parseMetricoolSource(Buffer.from(JSON.stringify(x)),{now}));}
});
test('owner-only PKCE grant is encrypted, source-bound and one-use; status never contains tokens',async()=>{
 const h=harness({restartBeforeCallback:true});assert.equal((await h.call('/api/gs-performance/drive-source/connect','POST',{owner:false})).status,403);
 const c=await h.connect();assert.equal(c.result.status,303);assert.match(c.result.headers.location,/drive_source=connected/);assert.ok(!JSON.stringify(h.grants.peek()).includes('secret-refresh'));assert.ok(!JSON.stringify(h.grants.peek()).includes('secret-access'));
 assert.ok(!(await h.call('/api/gs-performance/drive-source/status')).data.includes('secret-'));assert.ok(!c.result.data.includes('secret-'));
 const again=await h.call(c.path,'GET',{cookie:c.cookie});assert.match(again.headers.location,/source_oauth_state_invalid/);assert.equal(h.exchanges,1);
});
test('wrong Google account or broader OAuth grant never saves a performance credential',async()=>{
 for(const options of [{email:'other@example.com'},{scope:'https://www.googleapis.com/auth/drive'}]){const h=harness(options),c=await h.connect();assert.notEqual(c.result.headers.location,'/tools/gs-performance/?drive_source=connected');assert.equal(h.grants.peek().connection,null);}
});
test('actual private Doc export archives exact bytes and idempotently ingests separate provider observations',async()=>{
 const h=harness({pages:true});await h.connect();h.restart();const r=await h.source.collect();assert.equal(r.documents.length,1,JSON.stringify(r));const s=await h.store.read();assert.equal(s.publications.length,3);assert.equal(s.driveSourceProcessed.length,1);assert.equal(s.driveSourceProcessed[0].rawEvidence.readbackVerified,true);assert.deepEqual([...new Set(s.metricSnapshots.map(x=>x.observationTimestampUtc))],['2026-12-10T19:00:01Z','2026-12-10T19:00:02Z','2026-12-10T19:00:03Z']);const count=s.metricSnapshots.length;await h.source.collect();assert.equal((await h.store.read()).metricSnapshots.length,count);assert.equal(h.exported,1);assert.ok(h.calls.some(u=>u.includes('pageToken=second')));assert.ok(h.calls.some(u=>u.includes('/export?mimeType=text%2Fplain')));
 const archived=[...h.archives.values()][0].peek();assert.deepEqual(Buffer.from(archived.rawBase64,'base64'),Buffer.from(JSON.stringify(envelope())));
});
test('public, moved, foreign-owned or concurrently edited Docs never create metric observations',async()=>{
 for(const options of [{doc:{shared:true}},{doc:{parents:['foreign-folder']}},{doc:{owners:[{emailAddress:'other@example.com'}]}},{changeAfterExport:true}]){const h=harness(options);await h.connect();await h.source.collect();assert.equal((await h.store.read()).metricSnapshots.length,0);assert.equal((await h.store.read()).driveSourceProcessed?.length||0,0);}
});
test('missing grant and malformed native sources are unavailable/held, never successful zero growth',async()=>{
 const h=harness();const missing=await h.source.collect();assert.equal(missing.state,'unavailable');assert.equal((await h.store.read()).metricSnapshots.length,0);
 const bad=harness({raw:{brandId:'wrong'}});await bad.connect();const r=await bad.source.collect();assert.equal(r.documents.length,0);assert.ok(r.errors.length);assert.equal((await bad.store.read()).driveSourceHeld.length,1);assert.equal((await bad.store.read()).metricSnapshots.length,0);
});
test('cookie controls require same origin and worker/widget identities cannot connect or inspect the source',async()=>{
 const h=harness();for(const path of ['/status','/connect','/import'])assert.equal((await h.call('/api/gs-performance/drive-source'+path,path==='/status'?'GET':'POST',{owner:'worker'})).status,403);
 assert.equal((await h.call('/api/gs-performance/drive-source/connect','POST',{owner:'cookie'})).status,403);
 assert.equal((await h.call('/api/gs-performance/drive-source/connect','POST',{owner:'cookie',origin:'https://attacker.invalid',gsHeader:'1'})).status,403);assert.equal(h.grants.peek(),null);
});
test('mismatched browser state and expired PKCE state never exchange a provider code',async()=>{
 for(const expired of [false,true]){const h=harness();const b=await h.call('/api/gs-performance/drive-source/connect','POST');const u=new URL(b.json().authorizationUrl);if(expired)h.advance(600001);const r=await h.call('/oauth/google/callback?state='+encodeURIComponent(u.searchParams.get('state'))+'&code=fixture','GET',{cookie:expired?b.headers['set-cookie'].split(';')[0]:'__Host-gs-performance-drive-state=wrong'});assert.match(r.headers.location,/source_oauth_state_invalid/);assert.equal(h.exchanges,0);assert.equal(h.grants.peek().connection,null);}
});
test('pagination skips100 processed versions and still imports the next private document',async()=>{
 const h=harness({knownPage:true});await h.store.update(s=>{s.driveSourceProcessed=Array.from({length:100},(_,i)=>({versionKey:'old'+i+':1'}));});await h.connect();const r=await h.source.collect();assert.equal(r.documents.length,1);assert.equal(h.exported,1);assert.equal((await h.store.read()).driveSourceProcessed.length,101);
});

test('malformed metric cells and normalized impossible dates are held instead of coerced to zero',()=>{
 for(const value of [false,true,[],{},-1,'-1','NaN','Infinity','   ']){const x=envelope(),rows=JSON.parse(x.sources.instagram.result.text).rows;rows[0][4]=value;x.sources.instagram.result.text=JSON.stringify({rows});assert.throws(()=>parseMetricoolSource(Buffer.from(JSON.stringify(x)),{now}),/source_rows_invalid/);}
 const x=envelope(),rows=JSON.parse(x.sources.instagram.result.text).rows;rows[0][4]=null;rows[0][5]='';x.sources.instagram.result.text=JSON.stringify({rows});const p=parseMetricoolSource(Buffer.from(JSON.stringify(x)),{now});assert.ok(!Object.hasOwn(p.batches[0].publications[0].metrics,'views'));assert.ok(!Object.hasOwn(p.batches[0].publications[0].metrics,'likes'));
 for(const time of ['2026-02-30T19:00:00Z','2026-12-10T24:00:00Z','2026-12-10T19:00:00+24:00']){const x=envelope();x.started=time;assert.throws(()=>parseMetricoolSource(Buffer.from(JSON.stringify(x)),{now}));}
});
test('metadata identity and exact archive readback are required before any ingestion',async()=>{
 for(const options of [{wrongId:true},{archiveFailure:true},{archiveCorrupt:true}]){const h=harness(options);await h.connect();const r=await h.source.collect();assert.equal(r.documents.length,0);assert.ok(r.errors.length);assert.equal((await h.store.read()).metricSnapshots.length,0);assert.equal((await h.store.read()).driveSourceProcessed?.length||0,0);}
});
test('failed atomic state commit keeps the archive and retries without declaring a processed document',async()=>{
 const h=harness();await h.connect();const update=h.store.update.bind(h.store);h.store.update=async fn=>{const preview=structuredClone(await h.store.read());await fn(preview);if(preview.driveSourceProcessed?.length)throw Error('fixture state write failure');return update(fn);};const failed=await h.source.collect();assert.equal(failed.documents.length,0);assert.equal((await h.store.read()).metricSnapshots.length,0);assert.equal(h.archives.size,1);h.store.update=update;const retry=await h.source.collect();assert.equal(retry.documents.length,1);assert.equal((await h.store.read()).driveSourceProcessed.length,1);
});
test('expired refresh grant after restart stays unavailable with counted attempts, never zero observations',async()=>{
 const h=harness({refreshError:true});await h.connect();h.restart();const result=await h.source.collect();assert.equal(result.state,'unavailable');assert.equal(result.oauthRequests,1);assert.equal(result.driveRequests,0);assert.equal(result.requestCount,1);assert.equal((await h.store.read()).metricSnapshots.length,0);assert.match(JSON.stringify(result),/source_consent_required/);assert.ok(!JSON.stringify(result).includes('secret-refresh'));
});
test('bounded pagination persists progress beyond500 known versions across process restart',async()=>{
 const h=harness({deepPages:true});await h.store.update(s=>{s.driveSourceProcessed=Array.from({length:500},(_,i)=>({versionKey:'old'+i+':1'}));});await h.connect();const first=await h.source.collect();assert.equal(first.documents.length,0);assert.equal(first.paginationLimited,true);assert.equal((await h.store.read()).driveSourceCursor.token,'5');h.restart();const next=await h.source.collect();assert.equal(next.documents.length,1);assert.equal((await h.store.read()).driveSourceProcessed.length,501);assert.equal((await h.store.read()).driveSourceCursor,null);
});

test('overlapping collection calls share one import and never duplicate a document',async()=>{const h=harness();await h.connect();const a=h.source.collect(),b=h.source.collect();assert.equal(a,b);await Promise.all([a,b]);assert.equal(h.exported,1);assert.equal((await h.store.read()).driveSourceProcessed.length,1);});
test('cross-site Google callback completes owner-initiated PKCE without the Strict Command cookie',async()=>{
 const h=harness(),b=await h.call('/api/gs-performance/drive-source/connect','POST'),u=new URL(b.json().authorizationUrl),cookie=b.headers['set-cookie'].split(';')[0];
 const r=await h.call('/oauth/google/callback?state='+encodeURIComponent(u.searchParams.get('state'))+'&code=fixture','GET',{owner:false,cookie});assert.equal(r.status,303);assert.equal(r.headers.location,'/tools/gs-performance/?drive_source=connected');assert.equal(h.exchanges,1);assert.ok(h.grants.peek().connection);
 assert.equal((await h.call('/api/gs-performance/drive-source/status','GET',{owner:false})).status,403);
});
test('anonymous callbacks cannot start, forge or replay an owner grant',async()=>{
 const h=harness();assert.equal((await h.call('/api/gs-performance/drive-source/connect','POST',{owner:false})).status,403);
 const b=await h.call('/api/gs-performance/drive-source/connect','POST'),u=new URL(b.json().authorizationUrl),path='/oauth/google/callback?state='+encodeURIComponent(u.searchParams.get('state'))+'&code=fixture';
 const forged=await h.call(path,'GET',{owner:false,cookie:'__Host-gs-performance-drive-state=forged'});assert.match(forged.headers.location,/source_oauth_state_invalid/);assert.equal(h.exchanges,0);
 const cookie=b.headers['set-cookie'].split(';')[0];await h.call(path,'GET',{owner:false,cookie});await h.call(path,'GET',{owner:false,cookie});assert.equal(h.exchanges,1);assert.equal(h.grants.peek().pending,null);
});
test('missing ownership metadata fails closed and exposes only owner-readable field diagnostics',async()=>{
 const h=harness({folder:{owners:undefined}});const c=await h.connect();assert.match(c.result.headers.location,/source_folder_not_private_owner_folder/);assert.equal(h.grants.peek().connection,null);
 const s=await h.call('/api/gs-performance/drive-source/status');assert.equal(s.json().lastFolderCheck.ownersCount,null);assert.equal(s.json().lastFolderCheck.ownerEmailPresent,false);assert.equal(s.json().lastFolderCheck.shared,false);assert.ok(!s.data.includes('secret-'));assert.ok(!JSON.stringify(s.json().lastFolderCheck).includes(email));assert.equal((await h.call('/api/gs-performance/drive-source/status','GET',{owner:false})).status,403);
});
test('explicit shared metadata stays denied with truthful diagnostics and no saved grant',async()=>{
 const h=harness({folder:{shared:true}});await h.connect();const s=(await h.call('/api/gs-performance/drive-source/status')).json();assert.equal(s.lastFolderCheck.shared,true);assert.equal(s.lastFolderCheck.ownerEmailMatches,true);assert.equal(s.credentialStored,false);assert.equal((await h.store.read()).metricSnapshots.length,0);
});
