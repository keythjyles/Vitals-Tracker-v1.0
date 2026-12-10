// Private native-Docs transport for the existing scheduled Metricool collector.
// OAuth is read-only across Drive; the narrower folder boundary is enforced here.
import {createCipheriv,createDecipheriv,createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {metricoolBatch} from './gs-performance-metricool.mjs';
import {ingestBatch} from './gs-performance-ingest.mjs';
import {centralDay} from './gs-performance-accounting.mjs';
export const DRIVE_SOURCE_FOLDER='1Y8cMETTQMOOuRfd6i0Ts8tRWZrOlArE3';
export const DRIVE_SOURCE_SCOPE='https://www.googleapis.com/auth/drive.readonly';
const EMAIL='kjiles71@gmail.com',PREFIX='gs-performance-drive.',COOKIE='__Host-gs-performance-drive-state';
const BASE='https://gs-previewlock-api.onrender.com',API='https://www.googleapis.com/drive/v3/';
const FIELDS='id,name,mimeType,modifiedTime,version,parents,owners(emailAddress),shared,trashed';
const DOC='application/vnd.google-apps.document',FOLDER='application/vnd.google-apps.folder';
const COLUMNS=Object.freeze({instagram:['IGRE02','IGRE04','IGRE06','IGRE03','IGRE23','IGRE10','IGRE07','IGRE21','IGRE12','IGRE24','IGRE25'],tiktok:['TKPO02','TKPO03','TKPO05','TKPO07','TKPO08','TKPO09','TKPO10','TKPO23','TKPO06','TKPO14'],youtube:['YTVV02','YTVV04','YTVV05','YTVV17','YTVV06','YTVV07','YTVV08','YTVV09','YTVV11','YTVV12','YTVV14']});
// Last-known private/historical-unlisted entries remain held, not declared current visibility.
const VISIBILITY_HOLDS=['lhzMYZOfKQQ','uTKHW3CTyZU','RZIPFWGcSr4','xQBJlJOa2X4','jbPeAdp--BA','5lCk6AaETH0','PAloivvd0VI','JZ7AY22LG9k','CNyAP6K2GV0','LBwcHpx2aYE','QbkKhExZkTk','xEL6O-lADtI','1BEAHYmHblk','ULNsN2zVLZY'];
const hash=v=>createHash('sha256').update(v).digest('hex');
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
class SourceError extends Error{constructor(code,status=502){super(code);this.status=status;}}
const fail=(code,status)=>{throw new SourceError(code,status);};
const safe=e=>e instanceof SourceError?e.message:'private_drive_source_unavailable';
const validTime=v=>{
 if(typeof v!=='string')return false;
 const p=v.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|[+-](\d{2}):(\d{2}))$/);if(!p)return false;
 const [y,m,d,h,min,s]=p.slice(1,7).map(Number),days=new Date(Date.UTC(y,m,0)).getUTCDate();
 return y>=2000&&m>=1&&m<=12&&d>=1&&d<=days&&h<24&&min<60&&s<60&&(!p[8]||Number(p[8])<24&&Number(p[9])<60)&&Number.isFinite(Date.parse(v));
};
const validMetric=v=>v===null||v===''||(typeof v==='number'&&Number.isFinite(v)&&v>=0)||(typeof v==='string'&&/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(v)&&Number.isFinite(Number(v))&&Number(v)>=0);

export function parseMetricoolSource(bytes,{now=Date.now(),sourceHash=hash(bytes)}={}){
 if(bytes.length>512000)fail('source_document_too_large',413);
 let x;try{x=JSON.parse(Buffer.from(bytes).toString('utf8').replace(/^\uFEFF/,''));}catch{fail('source_json_invalid',400);}
 if(x.brandId!=='7457339'||!x.sources||!validTime(x.started)||!validTime(x.observedAtUtc)||Date.parse(x.started)>Date.parse(x.observedAtUtc)||Date.parse(x.observedAtUtc)>now+60000)fail('source_envelope_invalid',400);
 const w=x.reportingWindow;
 if(w?.from!=='2026-10-01T00:00:00-05:00'||w.timezone!=='America/Chicago'||!validTime(w.to)||Date.parse(w.to)<Date.parse(x.observedAtUtc)||centralDay(w.to)!==centralDay(x.observedAtUtc))fail('source_reporting_window_invalid',400);
 if(!x.sources.instagram||!x.sources.tiktok||Object.keys(x.sources).some(k=>!Object.hasOwn(COLUMNS,k)))fail('source_platforms_invalid',400);
 const exclusions=x.excludeYoutubeVideoIds||[];
 if(!Array.isArray(exclusions)||exclusions.length>2000||exclusions.some(id=>typeof id!=='string'||!/^[A-Za-z0-9_-]{11}$/.test(id)))fail('source_visibility_ids_invalid',400);
 const batches=[];
 for(const [platform,source]of Object.entries(x.sources)){
  if(JSON.stringify(source.metrics)!==JSON.stringify(COLUMNS[platform])||!validTime(source.retrievedAtUtc)||Date.parse(source.retrievedAtUtc)<Date.parse(x.started)||Date.parse(source.retrievedAtUtc)>Date.parse(x.observedAtUtc))fail('source_columns_or_time_invalid',400);
  let result;try{result=typeof source.result?.text==='string'?JSON.parse(source.result.text):source.result;}catch{fail('source_rows_invalid',400);}
  const rows=result?.rows;
  if(!Array.isArray(rows)||rows.length>2000||rows.some(row=>!Array.isArray(row)||row.length!==COLUMNS[platform].length||row.slice(platform==='tiktok'?3:4).some(v=>!validMetric(v))))fail('source_rows_invalid',400);
  const batch=metricoolBatch({[platform+'Rows']:rows,observedAtUtc:source.retrievedAtUtc,reportingWindow:w,excludeYoutubeVideoIds:[...new Set([...VISIBILITY_HOLDS,...exclusions])]});
  batch.sourceReference='private_drive_raw_sha256:'+sourceHash;
  batches.push(batch);
 }
 return {batches,platforms:Object.keys(x.sources),providerQueries:batches.length,sourceObservedAtUtc:x.observedAtUtc};
}

export function createPerformanceDriveSource({key,clientId,clientSecret,store,grantStore,archiveStore,authenticate,request=fetch,clock=Date.now,folderId=DRIVE_SOURCE_FOLDER,expectedEmail=EMAIL,origin=BASE}){
 const configured=Boolean(key?.length>=32&&clientId&&clientSecret&&store&&grantStore&&archiveStore);
 const callback=origin+'/oauth/google/callback';
 const secret=configured?createHmac('sha256',clientSecret).update('GS performance private Drive source v1:'+key).digest():null;
 const aad=Buffer.from('GS performance private Drive source v1:'+clientId+':'+expectedEmail+':'+folderId);
 let cached=null,refreshing=null,collecting=null,backoffUntil=0,lastError=null,lastFolderCheck=null,trace=null;
 const record=()=>({schema:'GS-Performance-Drive-Connection-1',folderId,email:expectedEmail,connection:null,pending:null});
 const seal=value=>{const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',secret,iv);cipher.setAAD(aad);const out=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),out]).toString('base64url');};
 const unseal=value=>{try{const b=Buffer.from(value,'base64url'),cipher=createDecipheriv('aes-256-gcm',secret,b.subarray(0,12));cipher.setAAD(aad);cipher.setAuthTag(b.subarray(12,28));return JSON.parse(Buffer.concat([cipher.update(b.subarray(28)),cipher.final()]));}catch{fail('source_grant_invalid',401);}};
 async function load(){
  if(!configured)fail('source_configuration_missing',503);
  const v=await grantStore.read();const r=v.record||record();
  if(r.schema!==record().schema||r.folderId!==folderId||r.email!==expectedEmail)fail('source_grant_binding_mismatch',409);
  return {record:r,rev:v.rev};
 }
 async function exchange(params){
  if(trace)trace.oauthRequests++;
  const r=await request('https://oauth2.googleapis.com/token',{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),body:new URLSearchParams({client_id:clientId,client_secret:clientSecret,...params})});
  const x=await r.json().catch(()=>({}));
  if(x.error==='invalid_grant')fail('source_consent_required',401);
  if(!r.ok||typeof x.access_token!=='string'||!x.access_token)fail('source_token_exchange_failed');
  if((params.grant_type==='authorization_code'||x.scope)&&x.scope!==DRIVE_SOURCE_SCOPE)fail('source_unexpected_scope',403);
  const seconds=Number(x.expires_in);if(!Number.isFinite(seconds)||seconds<=0)fail('source_token_exchange_failed');
  return {token:x.access_token,refreshToken:typeof x.refresh_token==='string'&&x.refresh_token.length<=20000?x.refresh_token:null,until:clock()+Math.max(0,Math.min(seconds,3600)-60)*1000};
 }
 async function access(){
  if(cached?.until>clock())return cached.token;
  if(refreshing)return refreshing;
  refreshing=(async()=>{const {record:r}=await load();if(!r.connection)fail('source_consent_required',401);const c=unseal(r.connection);if(c.email!==expectedEmail||c.scope!==DRIVE_SOURCE_SCOPE)fail('source_grant_binding_mismatch',403);cached=await exchange({grant_type:'refresh_token',refresh_token:c.refreshToken});return cached.token;})().finally(()=>{refreshing=null;});return refreshing;
 }
 async function google(path,token){
  const credential=token||await access();if(trace)trace.driveRequests++;
  const r=await request(API+path,{headers:{authorization:'Bearer '+credential},redirect:'error',signal:AbortSignal.timeout(20000)});
  if(r.status===401){cached=null;fail('source_consent_required',401);}
  if(!r.ok)fail(r.status===403?'source_drive_permission_denied':'source_drive_read_failed',r.status===403?403:502);
  return r;
 }
 const ownedPrivate=m=>m&&m.shared===false&&m.trashed!==true&&Array.isArray(m.owners)&&m.owners.length===1&&typeof m.owners[0].emailAddress==='string'&&m.owners[0].emailAddress.toLowerCase()===expectedEmail;
 async function folder(token){const f=await(await google('files/'+folderId+'?fields='+encodeURIComponent(FIELDS),token)).json();
  // Owner-only diagnostics record field presence/types and equality, never raw
  // provider data, owner addresses, OAuth codes or credentials. Unknown stays unknown.
  lastFolderCheck={atUtc:new Date(clock()).toISOString(),metadataKeys:Object.keys(f||{}).filter(k=>/^[A-Za-z_]{1,40}$/.test(k)).slice(0,30),idMatches:f?.id===folderId,mimeTypeMatches:f?.mimeType===FOLDER,sharedPresent:Object.hasOwn(f||{},'shared'),shared:typeof f?.shared==='boolean'?f.shared:null,trashedPresent:Object.hasOwn(f||{},'trashed'),trashed:typeof f?.trashed==='boolean'?f.trashed:null,ownersArray:Array.isArray(f?.owners),ownersCount:Array.isArray(f?.owners)?f.owners.length:null,ownerEmailPresent:typeof f?.owners?.[0]?.emailAddress==='string',ownerEmailMatches:typeof f?.owners?.[0]?.emailAddress==='string'&&f.owners[0].emailAddress.toLowerCase()===expectedEmail,ownedByMePresent:Object.hasOwn(f||{},'ownedByMe'),ownedByMe:typeof f?.ownedByMe==='boolean'?f.ownedByMe:null,driveIdPresent:typeof f?.driveId==='string'&&Boolean(f.driveId)};
  if(f?.id!==folderId||f?.mimeType!==FOLDER||!ownedPrivate(f))fail('source_folder_not_private_owner_folder',403);return f;}
 const validDoc=m=>m?.mimeType===DOC&&ownedPrivate(m)&&m.parents?.length===1&&m.parents[0]===folderId&&/^GS05 private Metricool source \d{8}T\d{9}Z$/.test(m.name||'')&&/^\d{1,30}$/.test(String(m.version||''))&&validTime(m.modifiedTime);
 async function begin(){
  const {record:r,rev}=await load(),state=PREFIX+randomBytes(32).toString('base64url'),verifier=randomBytes(32).toString('base64url');
  r.pending={stateHash:hash(state),issuedAt:clock(),verifier:seal({verifier})};await grantStore.save(r,rev);
  const q=new URLSearchParams({client_id:clientId,redirect_uri:callback,response_type:'code',scope:DRIVE_SOURCE_SCOPE,access_type:'offline',prompt:'consent',login_hint:expectedEmail,state,code_challenge:hashChallenge(verifier),code_challenge_method:'S256'});
  return {state,url:'https://accounts.google.com/o/oauth2/v2/auth?'+q};
 }
 async function finish({state,cookie,code,error}){
  const {record:r,rev}=await load(),p=r.pending,age=clock()-p?.issuedAt;
  if(!state?.startsWith(PREFIX)||!equal(state,cookie)||!p||!equal(p.stateHash,hash(state))||!Number.isFinite(age)||age<0||age>600000)fail('source_oauth_state_invalid',400);
  const {verifier}=unseal(p.verifier);r.pending=null;const cleared=await grantStore.save(r,rev);
  if(error||typeof code!=='string'||!code||code.length>4096)fail('source_oauth_cancelled',400);
  const t=await exchange({grant_type:'authorization_code',code,redirect_uri:callback,code_verifier:verifier});
  if(!t.refreshToken)fail('source_offline_grant_missing',409);
  const about=await(await google('about?fields=user(emailAddress)',t.token)).json();
  if(about.user?.emailAddress?.toLowerCase()!==expectedEmail)fail('source_wrong_account',403);
  await folder(t.token);
  r.connection=seal({refreshToken:t.refreshToken,email:expectedEmail,scope:DRIVE_SOURCE_SCOPE,verifiedAtUtc:new Date(clock()).toISOString()});
  await grantStore.save(r,cleared);cached=t;lastError=null;backoffUntil=0;
 }
 async function archive(raw,metadata){
  const sha256=hash(raw),storage=archiveStore(sha256),old=await storage.read();
  const expected={schema:'GS-Performance-Drive-Raw-1',sha256,byteLength:raw.length,rawBase64:raw.toString('base64'),firstSource:{id:metadata.id,version:String(metadata.version),modifiedTime:metadata.modifiedTime}};
  let rev=old.rev;
  if(!old.record){try{rev=await storage.save(expected,null);}catch(e){if(e.status!==409)throw e;}}
  const check=await storage.read();
  if(check.record?.sha256!==sha256||check.record?.byteLength!==raw.length||check.record?.rawBase64!==expected.rawBase64)fail('source_archive_readback_failed');
  return {path:'/Grill Sergeant/GS Performance Monitor/drive-source-'+sha256+'.json',sha256,bytes:raw.length,rev:check.rev||rev,readbackVerified:true};
 }
 async function runCollect(){
  if(clock()<backoffUntil)return {state:'backoff',error:lastError,nextEligibleUtc:new Date(backoffUntil).toISOString()};
  let calls=0;const at=new Date(clock()).toISOString(),result={state:'ok',documents:[],errors:[],requestCount:0};trace={oauthRequests:0,driveRequests:0};
  try{
   await folder();calls++;
   const state=await store.read(),seen=new Set([...(state.driveSourceProcessed||[]),...(state.driveSourceHeld||[])].map(x=>x.versionKey));
   let pageToken=state.driveSourceCursor?.expiresAt>clock()?state.driveSourceCursor.token||'':'',pages=0,attempted=0;
   do{
    const currentPageToken=pageToken;let pageIncomplete=false;
    const q=new URLSearchParams({q:"'"+folderId+"' in parents and trashed = false and mimeType = '"+DOC+"'",fields:'nextPageToken,files('+FIELDS+')',pageSize:'100',orderBy:'modifiedTime desc'});if(pageToken)q.set('pageToken',pageToken);
    const page=await(await google('files?'+q)).json();calls++;pages++;
    for(const listed of page.files||[]){
     if(!validDoc(listed))continue;const versionKey=listed.id+':'+listed.version;if(seen.has(versionKey))continue;if(attempted>=10){pageIncomplete=true;break;}attempted++;
     let archivedEvidence=null;
     try{
      const before=await(await google('files/'+encodeURIComponent(listed.id)+'?fields='+encodeURIComponent(FIELDS))).json();calls++;
      if(!validDoc(before)||before.id!==listed.id||String(before.version)!==String(listed.version))fail('source_document_changed_during_read',409);
      const exported=await google('files/'+encodeURIComponent(listed.id)+'/export?mimeType=text%2Fplain');calls++;
      const raw=await boundedBytes(exported,512000);
      const after=await(await google('files/'+encodeURIComponent(listed.id)+'?fields='+encodeURIComponent(FIELDS))).json();calls++;
      if(!validDoc(after)||after.id!==listed.id||String(before.version)!==String(after.version)||before.modifiedTime!==after.modifiedTime)fail('source_document_changed_during_read',409);
      const saved=await archive(raw,before);archivedEvidence=saved;const parsed=parseMetricoolSource(raw,{now:clock(),sourceHash:saved.sha256});
      const write=await store.update(s=>{
       s.driveSourceProcessed||=[];
       if(s.driveSourceProcessed.some(x=>x.versionKey===versionKey))return {duplicate:true,inserted:0};
       const receipts=parsed.batches.map(b=>ingestBatch(s,b));
       const receipt={versionKey,documentId:before.id,documentVersion:String(before.version),documentModifiedAtUtc:before.modifiedTime,rawEvidence:saved,providerQueries:parsed.providerQueries,sourceObservedAtUtc:parsed.sourceObservedAtUtc,receipts,ingestedAtUtc:new Date(clock()).toISOString()};
       s.driveSourceProcessed.push(receipt);return receipt;
      });
      result.documents.push(write.result);seen.add(versionKey);
     }catch(e){
      const error=safe(e);result.errors.push({documentId:listed.id,error});
      // A changing/incomplete Doc is retried after its next version, not declared ingested.
      if(['source_document_too_large','source_json_invalid','source_envelope_invalid','source_reporting_window_invalid','source_platforms_invalid','source_visibility_ids_invalid','source_columns_or_time_invalid','source_rows_invalid'].includes(error))await store.update(s=>{s.driveSourceHeld||=[];if(!s.driveSourceHeld.some(x=>x.versionKey===versionKey))s.driveSourceHeld.push({versionKey,documentId:listed.id,error,rawEvidence:archivedEvidence,atUtc:at});});
     }
    }
    pageToken=pageIncomplete?currentPageToken:page.nextPageToken||'';
    result.paginationLimited=pageIncomplete||Boolean(pageToken);
    await store.update(s=>{s.driveSourceCursor=result.paginationLimited?{token:pageToken,expiresAt:clock()+43200000}:null;});
    if(pageIncomplete)break;
   }while(pageToken&&pages<5&&attempted<10);
   result.state=result.errors.length?(result.documents.length?'partial':'held'):'ok';lastError=null;
  }catch(e){lastError=safe(e);if(lastError==='source_drive_read_failed')await store.update(s=>{s.driveSourceCursor=null;});backoffUntil=clock()+(['source_consent_required','source_configuration_missing'].includes(lastError)?3600000:300000);result.state='unavailable';result.errors.push({error:lastError});result.requestCount=calls;}
  result.oauthRequests=trace.oauthRequests;result.driveRequests=trace.driveRequests;result.requestCount=trace.oauthRequests+trace.driveRequests;result.requestCountScope='Google Drive/OAuth HTTP attempts; private storage and connected Metricool query counts are separate';trace=null;
  await store.update(s=>{s.driveSourceRuns||=[];s.driveSourceRuns.push({...result,atUtc:at});s.driveSourceRuns=s.driveSourceRuns.slice(-100);});
  return result;
 }
 function collect(){if(!collecting)collecting=runCollect().finally(()=>{collecting=null;});return collecting;}
 async function status(){const {record:r}=await load();const s=await store.read();return {configured,scope:DRIVE_SOURCE_SCOPE,credentialStored:Boolean(r.connection),folderId,lastError,lastFolderCheck,lastRun:s.driveSourceRuns?.at(-1)||null,processedDocuments:s.driveSourceProcessed?.length||0,heldDocuments:s.driveSourceHeld?.length||0};}
 const headers={'cache-control':'private, no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff'};
 const cookie=(v,seconds)=>COOKIE+'='+v+'; Path=/; Max-Age='+seconds+'; Secure; HttpOnly; SameSite=Lax';
 const send=(res,status,data,extra={})=>{res.writeHead(status,{...headers,'content-type':'application/json; charset=utf-8',...extra});res.end(JSON.stringify(data));return true;};
 async function route(req,res,url){
  const callbackRequest=url.pathname==='/oauth/google/callback'&&url.searchParams.get('state')?.startsWith(PREFIX);
  if(!callbackRequest&&!url.pathname.startsWith('/api/gs-performance/drive-source/'))return false;
  try{
   if(callbackRequest){
    // The Command session is SameSite=Strict and is absent on Google's return.
    // Owner-only begin already bound this flow to persisted one-use PKCE/state
    // and the HttpOnly Lax cookie; finish also verifies the exact Google owner.
    if(req.method!=='GET')return send(res,405,{error:'method_not_allowed'});
    const cookies=Object.fromEntries((req.headers.cookie||'').split(';').map(v=>v.trim().split(/=(.*)/s)).filter(v=>v.length>1));let outcome='connected';
    try{await finish({state:url.searchParams.get('state'),cookie:cookies[COOKIE],code:url.searchParams.get('code'),error:url.searchParams.get('error')});}catch(e){lastError=safe(e);outcome=lastError;}
    res.writeHead(303,{...headers,location:'/tools/gs-performance/?drive_source='+encodeURIComponent(outcome),'set-cookie':cookie('',0)});res.end();return true;
   }
   const actor=await authenticate(req);if(actor?.kind!=='owner')return send(res,403,{error:'owner_required'});
   if(req.method==='GET'&&url.pathname==='/api/gs-performance/drive-source/status')return send(res,200,await status());
   if(req.method!=='POST')return send(res,405,{error:'method_not_allowed'});
   if(actor.auth!=='bearer'&&(req.headers.origin!==origin||req.headers['x-gs-command']!=='1'))return send(res,403,{error:'origin_denied'});
   if(url.pathname==='/api/gs-performance/drive-source/connect'){const b=await begin();return send(res,200,{authorizationUrl:b.url,scope:DRIVE_SOURCE_SCOPE},{'set-cookie':cookie(b.state,600)});}
   if(url.pathname==='/api/gs-performance/drive-source/import')return send(res,200,await collect());
   return send(res,404,{error:'not_found'});
  }catch(e){return send(res,e.status||502,{error:safe(e)});}
 }
 return {route,collect,configured};
}
function hashChallenge(v){return createHash('sha256').update(v).digest('base64url');}
async function boundedBytes(response,limit){const chunks=[];let n=0;for await(const c of response.body){n+=c.length;if(n>limit)fail('source_document_too_large',413);chunks.push(Buffer.from(c));}return Buffer.concat(chunks);}
