import {createFacebookSource} from './gs-performance-facebook.mjs';
import {createCapacityMonitor} from './gs-capacity.mjs';
import {createPerformanceViews} from './gs-performance-views.mjs';
import {createCockpit} from './gs-cockpit.mjs';
import {createCurrentPerformanceAdapter,CURRENT_PERFORMANCE_PATH} from './gs-current-performance.mjs';
// GS PreviewLock — practical Dropbox upload and playback service.
import http from 'node:http';
import {createDerivativeRoute,createDerivativeDropboxStore} from './gs-derivative-route.mjs';
import {productionProtectionSnapshot} from './gs-production-family.mjs';
import {readFileSync} from 'node:fs';
import {PerformanceStore,createDropboxAdapter} from './gs-performance-store.mjs';
import {createPerformanceRoute} from './gs-performance-route.mjs';
import {createPerformanceExtra} from './gs-performance-extra.mjs';
import {createEvidenceStorage} from './gs-performance-ingest.mjs';
import {createPerformanceScheduler} from './gs-performance-collectors.mjs';
import {createPerformanceDriveSource} from './gs-performance-drive-source.mjs';
import {handleCommand,createCommandStore} from './gs-command.mjs';
import {createGithubBoardBridge} from './gs-command-github.mjs';
import {createStorageRuntime,createStorageStore} from './storage-runtime.mjs';
import {createCommandAuth} from './gs-command-auth.mjs';
import {handleCommandImport} from './gs-command-import.mjs';
import {handleGsGmail} from './gs-gmail-route.mjs';
import {handleGsGmailOwner} from './gs-gmail-owner-route.mjs';
import {createGsGmail} from './gs-gmail.mjs';
import {createGsMailboxAuth} from './gs-gmail-auth.mjs';
import {createCommunications} from './gs-comms.mjs';
import {createNextdoor} from './gs-nextdoor.mjs';
import {createYouTubeAccess, createYouTubeStore, createYouTubeRoute} from './gs-youtube.mjs';
import {handleJokeProject} from './joke-project.mjs';
import {listAssets} from './asset-catalog.mjs';
import {geminiConfiguration,geminiHealth,checkGeminiAccess,handleGeminiPreflight} from './gemini-preflight.mjs';
import {handleJokeLab} from './jokelab-state.mjs';
import {handleGeminiCollaboration} from './gemini-collaboration.mjs';
import {handleFieldGuideGemini} from './fieldguide-gemini.mjs';
import {googleOAuthRoutes,googleDriveReady} from './drive-private.mjs';
import {runExperiment,handleExperimentRead} from './gemini-experiment.mjs';
import {handleOwnerNotes} from './gemini-owner-notes.mjs';
import {handleAudio} from './audio-store.mjs';
import {audioDriveAuth} from './audio-drive-auth.mjs';
import {handleDriveAudio} from './audio-drive-store.mjs';
import {createDriveManager} from './drive-manager.mjs';
import {createLyricLock} from './lyriclock-store.mjs';
import {handleScribe} from './scribe-store.mjs';
import {scribeAuth} from './scribe-auth.mjs';
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
const PORT=Number(process.env.PORT||3101);
const BASE='https://gs-previewlock-api.onrender.com';
const KEY=process.env.DROPBOX_APP_KEY||'';
const SECRET=process.env.DROPBOX_APP_SECRET||'';
const REFRESH=process.env.DROPBOX_REFRESH_TOKEN||'';
const ADMIN=process.env.PREVIEWLOCK_SETUP_KEY||'';
const commandAuth=createCommandAuth();
const commandStore=createCommandStore(token);
const storageRuntime=createStorageRuntime(token);
const githubBoardBridge=createGithubBoardBridge(token,{storageRuntime,store:commandStore});
const gsMailbox=createGsGmail(process.env,fetch,()=>gsMailboxAuth.credentials());
const gsMailboxAuth=createGsMailboxAuth({getToken:token,authenticate:commandAuth.authenticate,gmail:gsMailbox});
const communications=createCommunications({getToken:token,authenticate:commandAuth.authenticate,gmail:gsMailbox});
const nextdoor=createNextdoor({getToken:token,authenticate:commandAuth.authenticate});
const youtubeAccess=createYouTubeAccess({key:process.env.GS_COMMAND_SESSION_KEY||ADMIN,
 clientId:process.env.GOOGLE_OAUTH_CLIENT_ID,clientSecret:process.env.GOOGLE_OAUTH_CLIENT_SECRET,
 expectedChannelId:process.env.GS_YOUTUBE_CHANNEL_ID||'UCxAxAQfCu8gnDzeRb1gPNcQ',store:createYouTubeStore(token),
 operationStore:createYouTubeStore(token,fetch,'/Grill Sergeant/Command Center/youtube-operations.json',{maxBytes:1048576}),origin:BASE});
const youtubeRoute=createYouTubeRoute({access:youtubeAccess,authenticate:commandAuth.authenticate});
const capacity=createCapacityMonitor();
const cockpit=createCockpit({storage:createYouTubeStore(token,fetch,'/Grill Sergeant/GS Performance Monitor/cockpit-current.json',{maxBytes:262144})});
const currentPerformance=createCurrentPerformanceAdapter({archive:createDropboxAdapter(token,fetch,undefined,capacity),active:createDropboxAdapter(token,fetch,CURRENT_PERFORMANCE_PATH,capacity,64*1048576),capacity});
const performanceStore=new PerformanceStore(currentPerformance,{capacity,onSnapshot:cockpit.observe});
const performanceViews=createPerformanceViews({store:performanceStore,capacity});
const performanceEvidence=createEvidenceStorage(token);
const facebookSource=createFacebookSource({key:process.env.GS_COMMAND_SESSION_KEY||ADMIN,store:performanceStore,grantStore:createYouTubeStore(token,fetch,'/Grill Sergeant/GS Performance Monitor/facebook-connection.json',{maxBytes:262144}),authenticate:commandAuth.authenticate,origin:BASE});
const performanceRoute=createPerformanceRoute({store:performanceStore,authenticate:commandAuth.authenticate,youtubeAccess,facebookSource,gsMailbox,views:performanceViews});
const performanceExtra=createPerformanceExtra({store:performanceStore,authenticate:commandAuth.authenticate,evidence:performanceEvidence,facebookSource,views:performanceViews,cockpit});
const performanceDriveSource=createPerformanceDriveSource({key:process.env.GS_COMMAND_SESSION_KEY||ADMIN,
 clientId:process.env.GOOGLE_OAUTH_CLIENT_ID,clientSecret:process.env.GOOGLE_OAUTH_CLIENT_SECRET,
 store:performanceStore,grantStore:createYouTubeStore(token,fetch,'/Grill Sergeant/GS Performance Monitor/drive-source-connection.json'),
 archiveStore:sha=>createYouTubeStore(token,fetch,'/Grill Sergeant/GS Performance Monitor/drive-source-'+sha+'.json',{maxBytes:1048576}),
 authenticate:commandAuth.authenticate});
const performanceScheduler=createPerformanceScheduler({store:performanceStore,youtubeAccess,facebookSource,gsMailbox,evidence:performanceEvidence,driveSource:performanceDriveSource,onTick:async()=>{
 const results=await Promise.allSettled([communications.runDueInitiative(),nextdoor.runDue()]);
 for(let i=0;i<results.length;i++)if(results[i].status==='rejected')console.error(i===0?'GS household due check unavailable':'GS Nextdoor preparation unavailable');
}});
const states=new Map();
const scribe=scribeAuth({key:ADMIN,clientId:process.env.GOOGLE_OAUTH_CLIENT_ID,clientSecret:process.env.GOOGLE_OAUTH_CLIENT_SECRET});
const audioDrive=audioDriveAuth({key:ADMIN,clientId:process.env.GOOGLE_OAUTH_CLIENT_ID,clientSecret:process.env.GOOGLE_OAUTH_CLIENT_SECRET});
const derivativeStore=createDerivativeDropboxStore(token);
const storageProtectionStore=createStorageStore(token);
const activeFamilyHolds=JSON.parse(readFileSync(new URL('../../tools/command-center/methods/examples/ACTIVE_PRODUCTION_FAMILIES_R1.json',import.meta.url),'utf8'));
const driveManager=createDriveManager({key:ADMIN,clientId:process.env.GOOGLE_OAUTH_CLIENT_ID,clientSecret:process.env.GOOGLE_OAUTH_CLIENT_SECRET,
 getProductionFamilyProtection:async({email})=>{
  const [{state},{record}]=await Promise.all([derivativeStore.readState(),storageProtectionStore.read()]),snapshot=productionProtectionSnapshot(state);
  const holds=activeFamilyHolds.families.filter(f=>f.ownerEmail===email&&f.active===true);
  const account=email==='kjiles71@gmail.com'?'primary':'secondary';
  const protectedStorage=Object.values(record.assets||{}).filter(a=>a.provider==='google_drive'&&a.scope==='GS'&&(!a.account||a.account===account||a.account==='shared-five-batch-review')&&(a.active===true||a.activeProduction===true||['A','B','C'].includes(a.category)||a.familyId||a.familyRole||a.productionFamilyId||a.rootProductionSha256||a.activeProductionFamily===true));
  return {...snapshot,verified:true,assets:[...holds.flatMap(f=>[{folderId:f.folderId,rootProductionSha256:f.rootSha256},...f.fileIds.map(fileId=>({fileId,rootProductionSha256:f.rootSha256}))]),...protectedStorage.map(a=>({fileId:a.providerId,folderId:a.parentProviderIds?.[0],rootProductionSha256:a.rootProductionSha256}))]};
 }});
const derivativeRoute=createDerivativeRoute({authenticate:commandAuth.authenticate,getToken:token,driveManager,store:derivativeStore});
const lyricLock=createLyricLock({authenticate:commandAuth.authenticate,getToken:token,driveManager});
const send=(r,s,o)=>{r.writeHead(s,{'content-type':'application/json','cache-control':'no-store','access-control-allow-origin':'*'});r.end(JSON.stringify(o));};
const eq=(a,b)=>{if(!a||!b)return false;let x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)};
let tokenValue='',tokenExpiry=0,tokenPending=null;
async function token(){
 if(tokenValue&&tokenExpiry>Date.now()+30000)return tokenValue;
 if(tokenPending)return tokenPending;
 tokenPending=(async()=>{const body=new URLSearchParams({grant_type:'refresh_token',refresh_token:REFRESH,client_id:KEY,client_secret:SECRET});const r=await fetch('https://api.dropbox.com/oauth2/token',{method:'POST',body});if(!r.ok)throw Error('Dropbox authorization failed');const d=await r.json();tokenValue=d.access_token;tokenExpiry=Date.now()+Math.max(60,Number(d.expires_in)||3600)*1000;return tokenValue})();
 try{return await tokenPending}finally{tokenPending=null}
}
async function metadata(path,t){const r=await fetch('https://api.dropboxapi.com/2/files/get_metadata',{method:'POST',headers:{authorization:'Bearer '+t,'content-type':'application/json'},body:JSON.stringify({path})});if(!r.ok)throw Error('Dropbox metadata failed');return r.json()}
const server=http.createServer(async(req,res)=>{
 const u=new URL(req.url||'/',BASE);
 capacity.track(req,res);
 if(u.pathname==='/api/service-health'&&req.method==='GET')return send(res,200,{...await capacity.status(),readCache:performanceViews.stats(),cockpit:cockpit.status(),currentModel:currentPerformance.status()});
 if(u.pathname.startsWith('/tools/service-health/')){if(await performanceRoute(req,res,u))return;return send(res,404,{error:'not_found'});}
 if(await commandAuth.route(req,res,u))return;
 if(await nextdoor.route(req,res,u))return;
 if(await derivativeRoute(req,res,u))return;
 if(await gsMailboxAuth.route(req,res,u))return;
 if(await handleGsGmailOwner(req,res,u,{authenticate:commandAuth.authenticate,gmail:gsMailbox}))return;
 if(await communications.route(req,res,u))return;
 if(await youtubeRoute(req,res,u))return;
 if(await facebookSource.route(req,res,u))return;
 if(await performanceDriveSource.route(req,res,u))return;
 if(await lyricLock.route(req,res,u))return;
 if(u.pathname.startsWith('/api/gs-performance')||u.pathname.startsWith('/tools/gs-performance')){
  try{if(await performanceExtra(req,res,u))return;if(await performanceRoute(req,res,u))return;}catch(error){if(error.status===503){res.setHeader('retry-after','30');return send(res,503,{error:'capacity_protection',message:'Saved observations retained. Heavy refresh is waiting for memory.',retryAfterSeconds:30});}return send(res,502,{error:'performance_unavailable'});}
 }
 if(req.method==='GET'&&['/','/health'].includes(u.pathname))return send(res,200,{service:'gs-previewlock-api',status:'ok',performanceMonitorVersion:2,lyricLockVersion:1,commandVersion:10.2,methodsLibraryVersion:'1.0.0',storageLifecycleVersion:1.1,commandOwnerAuthConfigured:commandAuth.configured,assetCatalogVersion:2,jokeProjectVersion:1,cutJokeletVersion:1,productionStagesVersion:1,contentReviewVersion:1,jokeLabProductionVersion:1,gemini:geminiHealth(),audioSaveVersion:1,audioDriveVersion:1,audioDriveConfigured:audioDrive.configured,driveManagerVersion:1,driveManagerConfigured:driveManager.configured,audioDeleteVersion:1,audioClassificationVersion:1,scribeHistoryVersion:1,dropboxReady:Boolean(KEY&&SECRET&&REFRESH),privateDriveReady:googleDriveReady()});
 if(await driveManager.route(req,res,u))return;
 if(await scribe.route(req,res,u))return;
 if(await audioDrive.route(req,res,u))return;
 if(await googleOAuthRoutes(req,res,u))return;
 if(req.method==='GET'&&u.pathname==='/setup'){
  res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff'});
  return res.end(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PreviewLock Dropbox setup</title><style>body{font:20px system-ui;background:#151515;color:white;max-width:560px;margin:40px auto;padding:16px}input,button{box-sizing:border-box;width:100%;font:20px system-ui;padding:16px;margin:12px 0;border-radius:8px}button{background:#fff;color:#111;font-weight:700}label{display:block;margin-top:20px}</style><h1>Connect Dropbox</h1><p>Paste the PreviewLock setup key from Render. It is submitted securely and will not be added to the address bar.</p><form action="/setup" method="post"><label for="key">Setup key</label><input id="key" name="key" type="password" required autocomplete="off"><button type="submit">Connect Dropbox</button></form></html>`);
 }
 if(req.method==='POST'&&u.pathname==='/setup'){
  let data='';for await(const chunk of req){data+=chunk.toString();if(data.length>4096)return send(res,413,{error:'request_too_large'});}
  const key=new URLSearchParams(data).get('key')||'';
  if(!eq(key,ADMIN)){res.writeHead(401,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});return res.end('<h2>Setup key not accepted</h2><p>Check that you copied PREVIEWLOCK_SETUP_KEY from Render, then <a href="/setup">try again</a>.</p>');}
  if(!KEY||!SECRET)return send(res,503,{error:'configure_dropbox_app_credentials'});
  const state=randomBytes(24).toString('hex');states.set(state,Date.now()+600000);
  const q=new URLSearchParams({client_id:KEY,response_type:'code',token_access_type:'offline',redirect_uri:BASE+'/oauth/dropbox/callback',state,scope:'files.metadata.read files.metadata.write files.content.read files.content.write sharing.read sharing.write'});
  res.writeHead(303,{location:'https://www.dropbox.com/oauth2/authorize?'+q.toString(),'cache-control':'no-store','referrer-policy':'no-referrer'});return res.end();
 }
 if(req.method==='GET'&&u.pathname==='/oauth/dropbox/start'){
  if(!eq(u.searchParams.get('setup'),ADMIN))return send(res,401,{error:'unauthorized'});
  if(!KEY||!SECRET)return send(res,503,{error:'configure_dropbox_app_credentials'});
  const state=randomBytes(24).toString('hex');states.set(state,Date.now()+600000);
  const q=new URLSearchParams({client_id:KEY,response_type:'code',token_access_type:'offline',redirect_uri:BASE+'/oauth/dropbox/callback',state,scope:'files.metadata.read files.metadata.write files.content.read files.content.write sharing.read sharing.write'});
  res.writeHead(302,{location:'https://www.dropbox.com/oauth2/authorize?'+q.toString()});return res.end();
 }
 if(req.method==='GET'&&u.pathname==='/oauth/dropbox/callback'){
  const state=u.searchParams.get('state');const expiry=states.get(state);states.delete(state);
  if(!expiry||expiry<Date.now()||!u.searchParams.get('code'))return send(res,400,{error:'invalid_authorization'});
  const body=new URLSearchParams({code:u.searchParams.get('code'),grant_type:'authorization_code',client_id:KEY,client_secret:SECRET,redirect_uri:BASE+'/oauth/dropbox/callback'});
  try{const r=await fetch('https://api.dropbox.com/oauth2/token',{method:'POST',body});if(!r.ok)throw Error('Dropbox authorization failed');const d=await r.json();
   // Token displayed only once in private OAuth browser; user saves directly to Render environment.
   res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer'});
   return res.end('<!doctype html><meta name="viewport" content="width=device-width"><title>GS PreviewLock</title><h2>Dropbox authorized</h2><p>Copy the refresh token below directly into Render environment variable DROPBOX_REFRESH_TOKEN. Do not send it in chat.</p><textarea style="width:95%;height:120px" readonly>'+d.refresh_token+'</textarea><p>After saving the Render environment variable, close this page.</p>');
  }catch{return send(res,502,{error:'dropbox_authorization_failed'})}
 }
 if(req.method==='OPTIONS'){res.writeHead(204,{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type,x-asset-name,x-audio-id,x-audio-name,x-audio-info,x-audio-sha256','access-control-allow-methods':'GET,POST,OPTIONS'});return res.end()}
 if(await githubBoardBridge(req,res,u))return;
 if(await handleCommandImport(req,res,u,token,{authenticate:commandAuth.authenticate,store:commandStore}))return;
 if(await handleCommand(req,res,u,token,{authenticate:commandAuth.authenticate,storageRuntime,store:commandStore}))return;
 if(await handleGsGmail(req,res,u,{authenticate:commandAuth.authenticate,getToken:token,gmail:gsMailbox}))return;
 // FG-01 uses the private Drive master and a separately authenticated test operator.
 if(u.pathname==='/api/fieldguide/fg01'){
  try{return await handleFieldGuideGemini(req,res,u)}catch{return send(res,502,{error:'fieldguide_unavailable'})}
 }
 if(u.pathname.startsWith('/api/')){
  const credential=req.headers.authorization?.replace(/^Bearer /,'');
  if(/^\/api\/audio-drive-(?:save|record|original|rename|delete|classify)$/.test(u.pathname)){
   return await handleDriveAudio(req,res,u,audioDrive,credential);
  }
  const isScribe=u.pathname==='/api/scribe-history';
  if(!eq(credential,ADMIN)&&!(isScribe&&scribe.verify(credential)))return send(res,401,{error:'unauthorized'});
  if(!KEY||!SECRET||!REFRESH)return send(res,503,{error:'dropbox_not_configured'});
  try{
   const t=await token();
   if(isScribe)return await handleScribe(req,res,u,t);
   if(await handleJokeProject(req,res,u,t))return;
   if(await handleAudio(req,res,u,t))return;
   if(await handleJokeLab(req,res,u,t))return;
   if(await handleGeminiCollaboration(req,res,u,t))return;
   if(await handleOwnerNotes(req,res,u,t))return;
   if(await handleExperimentRead(req,res,u,t))return;
   if(await handleGeminiPreflight(req,res,u))return;
   if(req.method==='GET'&&u.pathname==='/api/release-catalog'){
    const r=await fetch('https://content.dropboxapi.com/2/files/download',{method:'POST',headers:{authorization:'Bearer '+t,'dropbox-api-arg':JSON.stringify({path:'/Grill Sergeant/Timmy Motion Library/GS_Release_Review_Catalog_v02.json'})}});
    if(!r.ok)return send(res,502,{error:'private_catalog_unavailable'});
    return send(res,200,await r.json());
   }
   if(u.pathname==='/api/content-review'){
    const assetId=u.searchParams.get('id')||'';
    if(!/^[a-z0-9-]{8,80}$/.test(assetId))return send(res,400,{error:'invalid_asset_id'});
    const reviewPath='/Grill Sergeant/Content Reviews/'+assetId+'.json';
    const read=await fetch('https://content.dropboxapi.com/2/files/download',{method:'POST',headers:{authorization:'Bearer '+t,'dropbox-api-arg':JSON.stringify({path:reviewPath})}});
    let prior=null,rev=null;
    if(read.ok){rev=JSON.parse(read.headers.get('dropbox-api-result')||'{}').rev;prior=await read.json()}
    else {const detail=await read.text();if(!detail.includes('not_found'))return send(res,502,{error:'review_read_failed'})}
    if(req.method==='GET')return send(res,200,{review:prior,rev});
    if(req.method!=='POST')return send(res,405,{error:'method_not_allowed'});
    let raw='';for await(const c of req){raw+=c.toString();if(raw.length>16000)return send(res,413,{error:'request_too_large'})}
    let data;try{data=JSON.parse(raw)}catch{return send(res,400,{error:'invalid_json'})}
    if(!['KEEP','EDIT','PUBLISH','HOLD','REMOVE'].includes(data.decision)||typeof data.notes!=='string'||data.notes.length>8000||!/^[a-f0-9]{64}$/.test(data.sha256||''))return send(res,400,{error:'invalid_review'});
    if((data.rev||null)!==(rev||null))return send(res,409,{error:'review_changed_reload'});
    const event={decision:data.decision,notes:data.notes,sha256:data.sha256,at:new Date().toISOString()};
    const review={assetId,...event,history:[...(prior?.history||[]),event]};
    const mk=await fetch('https://api.dropboxapi.com/2/files/create_folder_v2',{method:'POST',headers:{authorization:'Bearer '+t,'content-type':'application/json'},body:JSON.stringify({path:'/Grill Sergeant/Content Reviews',autorename:false})});
    if(!mk.ok&&!(await mk.text()).includes('conflict'))return send(res,502,{error:'review_folder_failed'});
    const saved=await fetch('https://content.dropboxapi.com/2/files/upload',{method:'POST',headers:{authorization:'Bearer '+t,'content-type':'application/octet-stream','dropbox-api-arg':JSON.stringify({path:reviewPath,mode:rev?{'.tag':'update',update:rev}:{'.tag':'add'},autorename:false,strict_conflict:true,mute:true})},body:JSON.stringify(review)});
    if(!saved.ok)return send(res,saved.status===409?409:502,{error:'review_save_failed_reload'});
    const receipt=await saved.json();return send(res,200,{review,rev:receipt.rev,persisted:true});
   }
   if(req.method==='GET'&&u.pathname==='/api/assets'){
    return send(res,200,await listAssets(t));
   }
   if(req.method==='POST'&&u.pathname==='/api/upload'){
    const name=String(req.headers['x-asset-name']||'').trim();
    if(!/^[^\\/<>:\"|?*\\x00-\\x1f]{1,196}\.mp4$/i.test(name))return send(res,400,{error:'invalid_mp4_name'});
    const chunks=[];let size=0;for await(const c of req){size+=c.length;if(size>140*1024*1024)return send(res,413,{error:'file_too_large'});chunks.push(c)}
    const data=Buffer.concat(chunks);if(data.length<12||data.toString('ascii',4,8)!=='ftyp')return send(res,415,{error:'not_mp4'});
    const path='/Grill Sergeant/Timmy Motion Library/'+name;
    const r=await fetch('https://content.dropboxapi.com/2/files/upload',{method:'POST',headers:{authorization:'Bearer '+t,'content-type':'application/octet-stream','dropbox-api-arg':JSON.stringify({path,mode:'add',autorename:false,mute:true})},body:data});if(!r.ok)return send(res,502,{error:'dropbox_upload_failed',detail:(await r.text()).slice(0,400)});
    const d=await r.json();const m=await metadata(d.id,t);return send(res,201,{id:d.id,path:d.path_display,size:m.size,rev:m.rev,sha256:createHash('sha256').update(data).digest('hex'),dropbox_content_hash:m.content_hash});
   }

   if(req.method==='POST'&&u.pathname==='/api/archive'){
    let raw='';for await(const c of req){raw+=c.toString();if(raw.length>4096)return send(res,413,{error:'request_too_large'})}
    let data;try{data=JSON.parse(raw)}catch{return send(res,400,{error:'invalid_json'})}
    const from=String(data.path||'');
    if(!from.startsWith('/Grill Sergeant/')||!from.toLowerCase().endsWith('.mp4')||from.includes('..')||from.startsWith('/Grill Sergeant/PreviewLock Archive/'))return send(res,400,{error:'invalid_source'});
    const folder='/Grill Sergeant/PreviewLock Archive';
    const mk=await fetch('https://api.dropboxapi.com/2/files/create_folder_v2',{method:'POST',headers:{authorization:'Bearer '+t,'content-type':'application/json'},body:JSON.stringify({path:folder,autorename:false})});
    if(!mk.ok){const detail=await mk.text();if(!detail.includes('conflict'))return send(res,502,{error:'archive_folder_failed',detail:detail.slice(0,300)})}
    const name=from.split('/').pop(),destination=folder+'/'+Date.now()+'_'+name;
    const moved=await fetch('https://api.dropboxapi.com/2/files/move_v2',{method:'POST',headers:{authorization:'Bearer '+t,'content-type':'application/json'},body:JSON.stringify({from_path:from,to_path:destination,autorename:false})});
    if(!moved.ok)return send(res,502,{error:'archive_failed',detail:(await moved.text()).slice(0,400)});
    const result=await moved.json();return send(res,200,{archived:true,path:result.metadata.path_display});
   }
   if(req.method==='POST'&&u.pathname==='/api/duplicate'){
    let raw='';for await(const c of req){raw+=c.toString();if(raw.length>4096)return send(res,413,{error:'request_too_large'})}
    let data;try{data=JSON.parse(raw)}catch{return send(res,400,{error:'invalid_json'})}
    const from=String(data.from||''),name=String(data.name||'').trim();
    if(!from.startsWith('/Grill Sergeant/')||!from.toLowerCase().endsWith('.mp4')||from.includes('..'))return send(res,400,{error:'invalid_source'});
    if(!/^[^\\/<>:\"|?*\\x00-\\x1f]{1,196}\.mp4$/i.test(name))return send(res,400,{error:'invalid_mp4_name'});
    const to=from.slice(0,from.lastIndexOf('/')+1)+name;
    if(to.toLowerCase()===from.toLowerCase())return send(res,409,{error:'choose_a_different_name'});
    const r=await fetch('https://api.dropboxapi.com/2/files/copy_v2',{method:'POST',headers:{authorization:'Bearer '+t,'content-type':'application/json'},body:JSON.stringify({from_path:from,to_path:to,autorename:false})});
    if(!r.ok)return send(res,409,{error:'duplicate_failed',detail:(await r.text()).slice(0,500)});
    const d=await r.json();return send(res,201,{path:d.metadata.path_display,name:d.metadata.name});
   }
   if(req.method==='POST'&&u.pathname==='/api/upload-chunk'){
    const phase=u.searchParams.get('phase'),name=u.searchParams.get('name')||'',id=u.searchParams.get('id')||'',offset=Number(u.searchParams.get('offset')||0);
    if(!['start','append','finish'].includes(phase))return send(res,400,{error:'invalid_phase'});
    if(phase==='finish'&&!/^[^\\/<>:\"|?*\\x00-\\x1f]{1,196}\.mp4$/i.test(name))return send(res,400,{error:'invalid_mp4_name'});
    if(phase!=='start'&&(!/^[A-Za-z0-9_:-]{10,300}$/.test(id)||!Number.isSafeInteger(offset)||offset<0))return send(res,400,{error:'invalid_session'});
    let size=0;const chunks=[];for await(const c of req){size+=c.length;if(size>8*1024*1024)return send(res,413,{error:'chunk_too_large'});chunks.push(c)}
    const body=Buffer.concat(chunks);
    if(phase==='start'&&(body.length<12||body.toString('ascii',4,8)!=='ftyp'))return send(res,415,{error:'not_mp4'});
    const arg=phase==='start'?{close:false}:phase==='append'?{cursor:{session_id:id,offset},close:false}:{cursor:{session_id:id,offset},commit:{path:'/Grill Sergeant/Timmy Motion Library/'+name,mode:'add',autorename:false,mute:true}};
    const endpoint=phase==='start'?'upload_session/start':phase==='append'?'upload_session/append_v2':'upload_session/finish';
    const r=await fetch('https://content.dropboxapi.com/2/files/'+endpoint,{method:'POST',headers:{authorization:'Bearer '+t,'content-type':'application/octet-stream','dropbox-api-arg':JSON.stringify(arg)},body});
    if(!r.ok)return send(res,502,{error:'chunk_upload_failed',detail:(await r.text()).slice(0,500)});
    const d=await r.json().catch(()=>({}));
    return send(res,phase==='finish'?201:200,phase==='start'?{id:d.session_id}:phase==='finish'?{path:d.path_display,name:d.name}: {ok:true});
   }
   if(req.method==='POST'&&u.pathname==='/api/rename'){
    let raw='';for await(const c of req){raw+=c.toString();if(raw.length>4096)return send(res,413,{error:'request_too_large'})}
    let data;try{data=JSON.parse(raw)}catch{return send(res,400,{error:'invalid_json'})}
    const from=String(data.from||''),name=String(data.name||'').trim();
    if(!from.startsWith('/Grill Sergeant/')||!from.toLowerCase().endsWith('.mp4')||from.includes('..'))return send(res,400,{error:'invalid_source'});
    if(!/^[^\\/<>:\"|?*\\x00-\\x1f]{1,196}\.mp4$/i.test(name))return send(res,400,{error:'invalid_mp4_name'});
    const parent=from.slice(0,from.lastIndexOf('/'));const to=parent+'/'+name;
    if(to===from)return send(res,200,{path:from,unchanged:true});
    const r=await fetch('https://api.dropboxapi.com/2/files/move_v2',{method:'POST',headers:{authorization:'Bearer '+t,'content-type':'application/json'},body:JSON.stringify({from_path:from,to_path:to,autorename:false,allow_shared_folder:false})});
    if(!r.ok){const detail=await r.text();return send(res,409,{error:'rename_failed',detail:detail.slice(0,600)})}
    const d=await r.json();return send(res,200,{path:d.metadata.path_display,name:d.metadata.name,id:d.metadata.id});
   }
   if(req.method==='GET'&&u.pathname==='/api/playback'){
    const path=u.searchParams.get('path');if(!path?.startsWith('/Grill Sergeant/'))return send(res,400,{error:'invalid_path'});
    const r=await fetch('https://api.dropboxapi.com/2/files/get_temporary_link',{method:'POST',headers:{authorization:'Bearer '+t,'content-type':'application/json'},body:JSON.stringify({path})});if(!r.ok)throw Error('link failed');return send(res,200,{url:(await r.json()).link,temporary:true});
   }
  }catch{return send(res,502,{error:'dropbox_operation_failed'})}
 }
 return send(res,404,{error:'not_found'});
});server.listen(PORT,'0.0.0.0',()=>{console.log('PreviewLock listening');if(geminiConfiguration().configured)void checkGeminiAccess();if(process.env.GEMINI_EXPERIMENT_RUN_ID)void token().then(t=>runExperiment(t)).then(result=>console.log('Gemini experiment',JSON.stringify(result))).catch(()=>console.error('Gemini experiment stopped; inspect durable record before retry'))});

// Existing service only; no separate worker, paid service or new recurring automation.
capacity.start();
performanceScheduler.start();

