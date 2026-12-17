// Facebook Page connection and direct, read-only Reel metrics. Credentials never
// enter the performance database, browser, board, URLs returned to the client, or logs.
import {createCipheriv,createDecipheriv,createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {upsertAccount,upsertProduction,upsertPublication,appendMetricSnapshot} from './gs-performance-store.mjs';

export const FACEBOOK_GRAPH_VERSION='v27.0';
export const FACEBOOK_REEL_SOURCE='facebook_graph:fb_reels_total_plays:'+FACEBOOK_GRAPH_VERSION;
export const FACEBOOK_SCOPES=Object.freeze(['pages_show_list','pages_read_engagement','read_insights','pages_manage_engagement','pages_read_user_content']);
const GRAPH='https://graph.facebook.com/'+FACEBOOK_GRAPH_VERSION+'/', SCHEMA='GS-Performance-Facebook-Connection-1';
const COOKIE='__Host-gs-performance-facebook', PREFIX='gs-performance-facebook.';
// Fixed read batches reduce transport latency, not provider quota usage. The
// deadline and rotating cursor still bound catalogs larger than one pass.
const MAX_VIDEOS_PER_CYCLE=300,MAX_BATCH_READS=50;
const VIDEO_FIELDS='id,from,title,description,created_time,permalink_url,length';
const REEL_METRICS='fb_reels_total_plays,post_video_view_time,post_video_avg_time_watched,post_video_followers';
const numericId=v=>typeof v==='string'&&/^\d{5,40}$/.test(v);
const hash=v=>createHash('sha256').update(v).digest('hex');
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const count=v=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:typeof v==='string'&&/^\d+$/.test(v)&&Number.isSafeInteger(Number(v))?Number(v):null;
const nonNegative=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:typeof v==='string'&&/^\d+(?:\.\d+)?$/.test(v)&&Number.isFinite(Number(v))?Number(v):null;
const iso=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
class FacebookError extends Error{constructor(code,status=502,retryAfterSeconds=null){super(code);this.status=status;this.retryAfterSeconds=retryAfterSeconds;}}
const fail=(code,status,retry)=>{throw new FacebookError(code,status,retry);};
const safe=e=>e instanceof FacebookError?e.message:'facebook_source_unavailable';
const cursor=v=>typeof v==='string'&&v.length<=4096&&/^[A-Za-z0-9_+/=.-]+$/.test(v)?v:null;

// Reel inventory is flat; unlike Page posts, it has no attachment targets.
// updated_time is an edit time, not proof of when the video was published.
export function facebookReelTargets(reels){
 if(!Array.isArray(reels)||reels.length>1000)fail('facebook_reel_inventory_invalid');
 const found=new Map();
 for(const reel of reels){
  if(!numericId(reel?.id))continue;
  found.set(reel.id,{videoId:reel.id,title:typeof reel.description==='string'&&reel.description.trim()?reel.description.slice(0,1000):null,publishedAtUtc:null,publicationUrl:'https://www.facebook.com/reel/'+reel.id});
 }
 return [...found.values()];
}

// Follow only same-provider attachment targets, never arbitrary paging URLs.
export function facebookVideoTargets(posts){
 const found=new Map();
 function visit(attachment,post,depth=0){
  if(!attachment||depth>3)return;
  const target=attachment.target||{},kind=String(attachment.media_type||attachment.type||'');
  if(/video|reel/i.test(kind)&&numericId(String(target.id||''))){
   const id=String(target.id),url=typeof target.url==='string'?target.url:'';
   let permalink=null;try{const u=new URL(url);if(u.protocol==='https:'&&['facebook.com','www.facebook.com','m.facebook.com'].includes(u.hostname)&&!u.username&&!u.password)permalink=u.origin+u.pathname;}catch{}
   if(!found.has(id))found.set(id,{videoId:id,postId:post.id,title:String(post.message||attachment.title||'Facebook Reel '+id).slice(0,1000),publishedAtUtc:iso(post.created_time),publicationUrl:permalink||'https://www.facebook.com/reel/'+id});
  }
  for(const child of attachment.subattachments?.data||[])visit(child,post,depth+1);
 }
 for(const post of posts||[])for(const attachment of post.attachments?.data||[])visit(attachment,post);
 return [...found.values()];
}
export function facebookReelMetrics(payload){
 const metrics={};
 for(const row of payload?.data||[]){
  if(row.period!=='lifetime'||!Array.isArray(row.values)||!row.values.length)continue;
  const isTime=['post_video_view_time','post_video_avg_time_watched'].includes(row.name);
  const value=(isTime?nonNegative:count)(row.values.at(-1)?.value);if(value===null)continue;
  if(row.name==='fb_reels_total_plays')metrics.views=value;
  if(row.name==='post_video_view_time')metrics.watch_time_seconds=value/1000;
  if(row.name==='post_video_avg_time_watched')metrics.average_watch_seconds=value/1000;
  if(row.name==='post_video_followers')metrics.attributed_follows=value;
 }
 return metrics;
}

export function createFacebookSource({store,grantStore,authenticate,key,env=process.env,request=fetch,clock=Date.now,cycleBudgetMs=45000,origin='https://gs-previewlock-api.onrender.com'}){
 const usable=typeof key==='string'&&key.length>=32&&store&&grantStore;
 const secret=usable?createHash('sha256').update('GS Facebook private connection v1:'+key).digest():null;
 const aad=Buffer.from(SCHEMA+':'+origin),callback=origin+'/oauth/gs-performance/facebook/callback';
 let collecting=null,connectionStatus=null,pageDiscovery=null;
 const blank=()=>({app:null,pending:null,pages:[],selected:null});
 const seal=x=>{const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',secret,iv);c.setAAD(aad);const b=Buffer.concat([c.update(JSON.stringify(x)),c.final()]);return Buffer.concat([iv,c.getAuthTag(),b]).toString('base64url');};
 const unseal=s=>{try{const b=Buffer.from(s,'base64url'),c=createDecipheriv('aes-256-gcm',secret,b.subarray(0,12));c.setAAD(aad);c.setAuthTag(b.subarray(12,28));return JSON.parse(Buffer.concat([c.update(b.subarray(28)),c.final()]));}catch{fail('facebook_connection_invalid',401);}};
 async function load(){
  if(!usable)fail('facebook_private_storage_unavailable',503);
  const saved=await grantStore.read();
  if(saved.record&&saved.record.schema!==SCHEMA)fail('facebook_connection_binding_mismatch',409);
  return {value:saved.record?unseal(saved.record.sealed):blank(),rev:saved.rev};
 }
 async function save(value,rev){
  const record={schema:SCHEMA,sealed:seal(value)};const next=await grantStore.save(record,rev);
  const readback=await grantStore.read();
  if(readback.rev!==next||readback.record?.sealed!==record.sealed)fail('facebook_connection_write_unverified');
  return next;
 }
 function app(value){
  const appId=env.GS_FACEBOOK_APP_ID||env.FACEBOOK_APP_ID||env.META_APP_ID||value.app?.id;
  const appSecret=env.GS_FACEBOOK_APP_SECRET||env.FACEBOOK_APP_SECRET||env.META_APP_SECRET||value.app?.secret;
  return numericId(String(appId||''))&&typeof appSecret==='string'&&/^[a-fA-F0-9]{32,128}$/.test(appSecret)?{id:String(appId),secret:appSecret}:null;
 }
 function responseError(status,data,retryAfter){
  if(status>=200&&status<300&&!Object.hasOwn(data,'error'))return null;
  const code=count(data.error?.code),seconds=typeof retryAfter==='string'||typeof retryAfter==='number'?Number(retryAfter):NaN,retry=Math.min(21600,Math.max(60,seconds||300));
  if(status===429||[4,17,32,613,80001].includes(code))return new FacebookError('facebook_rate_limited',429,retry);
  if(status===401||code===190)return new FacebookError('facebook_authorization_required',401);
  if(status===403||[10,200,283].includes(code))return new FacebookError('facebook_permission_required',403);
  if(code===100)return new FacebookError('facebook_metric_or_object_unavailable',422);
  return new FacebookError('facebook_request_failed',502);
 }
 function responseFailure(code,status,retryAfter){
  const error=responseError(status,{},retryAfter);if([401,403,429].includes(error?.status))throw error;
  fail(code);
 }
 function responseData(text,status,retryAfter,allowArray=false){
  let data;try{data=JSON.parse(text);}catch{}
  if(!data||typeof data!=='object'||(!allowArray&&Array.isArray(data))){
   // An explicit failure status remains meaningful even if its body is absent
   // or malformed. In particular, do not erase mandatory provider backoff.
   responseFailure('facebook_response_invalid',status,retryAfter);
  }
  const error=responseError(status,data,retryAfter);if(error)throw error;
  return data;
 }
 async function jsonResponse(response){
  const retry=response.headers.get('retry-after');
  if(Number(response.headers.get('content-length'))>1048576)responseFailure('facebook_response_too_large',response.status,retry);
  const chunks=[];let bytes=0;
  try{if(response.body)for await(const chunk of response.body){bytes+=chunk.byteLength;if(bytes>1048576)responseFailure('facebook_response_too_large',response.status,retry);chunks.push(Buffer.from(chunk));}}
  catch(e){if(e instanceof FacebookError)throw e;responseFailure('facebook_network_unavailable',response.status,retry);}
  const text=Buffer.concat(chunks).toString('utf8');
  return responseData(text,response.status,retry,true);
 }
 async function graph(path,token,params={},config=null,timeoutMs=15000){
  if(!/^(?:debug_token|me(?:\/(?:accounts|permissions))?|\d{5,40}(?:\/(?:published_posts|video_reels|video_insights|insights))?)$/.test(path))fail('facebook_path_invalid',400);
  const q=new URLSearchParams(params);if(config?.secret)q.set('appsecret_proof',createHmac('sha256',config.secret).update(token).digest('hex'));
  let response;try{response=await request(GRAPH+path+'?'+q,{headers:{authorization:'Bearer '+token,accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(timeoutMs)});}catch{fail('facebook_network_unavailable');}
  return jsonResponse(response);
 }
 // No caller-supplied methods, paths, parameters, tokens or arbitrary URLs can
 // enter a subrequest. Metadata and the two existing metric sets are the entire
 // batch surface; OAuth and Page authorization continue through direct reads.
 async function graphBatch(ids,kind,token,config,timeoutMs){
  if(!Array.isArray(ids)||!ids.length||ids.length>MAX_BATCH_READS||ids.some(id=>!numericId(id))||!['metadata','insights','primary'].includes(kind))fail('facebook_batch_invalid',400);
  const params=kind==='metadata'?{fields:VIDEO_FIELDS}:{metric:kind==='primary'?'fb_reels_total_plays':REEL_METRICS,period:'lifetime'};
  const batch=ids.map(id=>({method:'GET',relative_url:id+(kind==='metadata'?'':'/video_insights')+'?'+new URLSearchParams(params)}));
  const body=new URLSearchParams({access_token:token,batch:JSON.stringify(batch),include_headers:'true'});
  if(config?.secret)body.set('appsecret_proof',createHmac('sha256',config.secret).update(token).digest('hex'));
  let data;
  try{data=await jsonResponse(await request(GRAPH,{method:'POST',body,headers:{authorization:'Bearer '+token,accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(timeoutMs)}));}
  catch(e){if(e instanceof FacebookError)throw e;fail('facebook_network_unavailable');}
  if(!Array.isArray(data)||data.length!==ids.length)fail('facebook_response_invalid');
  // Meta returns one positional result per read, including null for unfinished
  // items. Never compact the array or let one malformed item shift another ID.
  return data.map(reply=>{
   try{
    if(reply===null)fail('facebook_batch_item_unavailable');
    if(!reply||typeof reply!=='object'||!Number.isInteger(reply.code)||reply.code<100||reply.code>599)fail('facebook_response_invalid');
    const retry=Array.isArray(reply.headers)?reply.headers.find(h=>typeof h?.name==='string'&&h.name.toLowerCase()==='retry-after')?.value:null;
    return {data:responseData(typeof reply.body==='string'?reply.body:'',reply.code,retry)};
   }catch(e){return {error:e instanceof FacebookError?e:new FacebookError('facebook_response_invalid')};}
  });
 }
 async function exchange(params,config){
  let response;try{response=await request(GRAPH+'oauth/access_token',{method:'POST',body:new URLSearchParams({client_id:config.id,client_secret:config.secret,...params}),redirect:'error',signal:AbortSignal.timeout(15000)});}catch{fail('facebook_network_unavailable');}
  const data=await jsonResponse(response);
  if(typeof data.access_token!=='string'||data.access_token.length<16||data.access_token.length>20000)fail('facebook_token_exchange_failed');
  return data;
 }
 // Business-linked Pages can be absent from /me/accounts without the broader
 // business_management scope. Use only a single explicitly granted Page target,
 // and require Meta itself to authorize an actual ANALYZE-protected read. This
 // is capability evidence, never a fabricated task from the accounts edge.
 async function grantedPageWithInsights(token,config){
  const metadata=await graph('debug_token',config.id+'|'+config.secret,{input_token:token},config),data=metadata.data;
  if(!data||data.is_valid!==true||String(data.app_id)!==config.id||data.type!=='USER'||!numericId(String(data.user_id||''))||!Array.isArray(data.scopes)||FACEBOOK_SCOPES.some(s=>!data.scopes.includes(s)))fail('facebook_granted_page_unverified',403);
  for(const field of ['expires_at','data_access_expires_at'])if(data[field]!==undefined&&(!Number.isSafeInteger(data[field])||data[field]<0||(data[field]!==0&&data[field]*1000<=clock())))fail('facebook_authorization_required',401);
  if(!Array.isArray(data.granular_scopes)||data.granular_scopes.length>1000)fail('facebook_granted_page_unverified',403);
  let targets=null;
  for(const grant of data.granular_scopes){
   if(!FACEBOOK_SCOPES.includes(grant?.scope)||grant.target_ids===undefined)continue;
   if(!Array.isArray(grant.target_ids)||grant.target_ids.length>1000)fail('facebook_granted_page_unverified',403);
   const ids=grant.target_ids.map(id=>typeof id==='number'&&Number.isSafeInteger(id)&&id>=0?String(id):id);
   if(ids.some(id=>!numericId(id)))fail('facebook_granted_page_unverified',403);
   const allowed=new Set(ids);targets=targets===null?allowed:new Set([...targets].filter(id=>allowed.has(id)));
  }
  // An absent target list may cover all assets, but does not identify a Page.
  // Never guess an ID, enumerate additional businesses or query several assets.
  if(!targets||targets.size!==1)return [];
  pageDiscovery.directCandidatePages=1;
  const [pageId]=targets,page=await graph(pageId,token,{fields:'id,name,access_token'},config);
  if(String(page.id)!==pageId||typeof page.access_token!=='string'||page.access_token.length<16||page.access_token.length>20000)fail('facebook_page_token_required',403);
  const identity=await graph('me',page.access_token,{fields:'id,name'},config);
  if(String(identity.id)!==pageId)fail('facebook_wrong_page',403);
  const day=Math.floor(clock()/86400000)*86400;
  const insights=await graph(pageId+'/insights',page.access_token,{metric:'page_media_view',period:'day',since:String(day-172800),until:String(day)},config);
  const row=Array.isArray(insights.data)&&insights.data.length===1?insights.data[0]:null;
  if(!row||row.name!=='page_media_view'||row.period!=='day'||row.id!==pageId+'/insights/page_media_view/day'||!Array.isArray(row.values)||!row.values.length||row.values.length>100||row.values.some(v=>count(v?.value)===null||!iso(v?.end_time)))fail('facebook_analytics_proof_unverified',403);
  pageDiscovery.directVerifiedPages=1;
  return [{id:pageId,name:String(page.name||identity.name||pageId).slice(0,250),token:page.access_token,tasks:[],analysisProof:{kind:'provider_authorized_insights',pageId,metric:'page_media_view',period:'day',graphVersion:FACEBOOK_GRAPH_VERSION,verifiedAtUtc:new Date(clock()).toISOString()}}];
 }
 async function pagesForUser(token,config){
  pageDiscovery=null;
  const permissions=await graph('me/permissions',token,{},config),granted=new Set((permissions.data||[]).filter(p=>p.status==='granted').map(p=>p.permission));
  if(FACEBOOK_SCOPES.some(s=>!granted.has(s)))fail('facebook_permission_required',403);
  // Counts only: never retain the raw response, User token or rejected Page tokens.
  const diagnostic={returnedPages:0,invalidPageIds:0,missingTaskPages:0,unsupportedTaskPages:0,analysisTaskPages:0,missingTokenPages:0,acceptedPages:0,directCandidatePages:0,directVerifiedPages:0};
  pageDiscovery=diagnostic;
  const pages=[];let after=null,more=false;
  for(let n=0;n<10;n++){
   const result=await graph('me/accounts',token,{fields:'id,name,access_token,tasks',limit:'100',...(after?{after}:{})},config);
   if(!Array.isArray(result.data)||result.data.length>1000)fail('facebook_page_inventory_invalid',502);
   for(const p of result.data){
    diagnostic.returnedPages++;
    if(!p||!numericId(String(p.id))){diagnostic.invalidPageIds++;continue;}
    if(!Array.isArray(p.tasks)){diagnostic.missingTaskPages++;continue;}
    // Meta's current task enum supports both classic and New Pages Experience.
    if(!p.tasks.some(task=>task==='ANALYZE'||task==='PROFILE_PLUS_ANALYZE')){diagnostic.unsupportedTaskPages++;continue;}
    diagnostic.analysisTaskPages++;
    if(typeof p.access_token!=='string'||!p.access_token.length||p.access_token.length>20000){diagnostic.missingTokenPages++;continue;}
    pages.push({id:String(p.id),name:String(p.name||p.id).slice(0,250),token:p.access_token,tasks:p.tasks});
   }
   more=Boolean(result.paging?.next);if(!more)break;after=cursor(result.paging?.cursors?.after);if(!after)fail('facebook_paging_invalid');
  }
  if(more)fail('facebook_page_inventory_limited',409);
  if(!diagnostic.returnedPages)pages.push(...await grantedPageWithInsights(token,config));
  const unique=[...new Map(pages.map(p=>[p.id,p])).values()];diagnostic.acceptedPages=unique.length;
  if(!unique.length){
   if(!diagnostic.returnedPages)fail('facebook_no_pages_returned',403);
   if(diagnostic.invalidPageIds===diagnostic.returnedPages)fail('facebook_page_inventory_invalid',502);
   if(diagnostic.missingTaskPages+diagnostic.invalidPageIds===diagnostic.returnedPages)fail('facebook_page_tasks_missing',403);
   if(!diagnostic.analysisTaskPages)fail('facebook_analyze_page_required',403);
   fail('facebook_page_token_required',403);
  }
  return unique;
 }
 async function bindPage(value,pageId){
  const selected=value.pages.find(p=>p.id===pageId);if(!selected)fail('facebook_page_selection_invalid',400);
  const configured=app(value),actual=await graph('me',selected.token,{fields:'id,name'},configured);
  if(String(actual.id)!==selected.id)fail('facebook_wrong_page',403);
  value.selected={...selected,verifiedAtUtc:new Date(clock()).toISOString()};
  return value.selected;
 }
 async function begin(){
  const {value,rev}=await load(),config=app(value);if(!config)fail('facebook_app_setup_required',409);
  const state=PREFIX+randomBytes(32).toString('base64url');
  value.pending={stateHash:hash(state),issued:clock(),appId:config.id};await save(value,rev);
  const q=new URLSearchParams({client_id:config.id,redirect_uri:callback,state,response_type:'code',scope:FACEBOOK_SCOPES.join(','),auth_type:'rerequest'});
  return {state,url:'https://www.facebook.com/'+FACEBOOK_GRAPH_VERSION+'/dialog/oauth?'+q};
 }
 async function finish({state,cookie,code,error}){
  const {value,rev}=await load(),pending=value.pending,age=clock()-pending?.issued,config=app(value);
  if(!config||!equal(state,cookie)||!state?.startsWith(PREFIX)||!pending||pending.appId!==config.id||!equal(pending.stateHash,hash(state))||!Number.isFinite(age)||age<0||age>600000)fail('facebook_oauth_state_invalid',400);
  value.pending=null;const cleared=await save(value,rev); // consume before provider calls; replay cannot exchange twice
  if(error||typeof code!=='string'||!code||code.length>4096)fail('facebook_connection_cancelled',400);
  const short=await exchange({code,redirect_uri:callback},config);
  const long=await exchange({grant_type:'fb_exchange_token',fb_exchange_token:short.access_token},config);
  value.pages=await pagesForUser(long.access_token,config);value.selected=null;
  const expected=env.GS_FACEBOOK_PAGE_ID;
  if(expected){await bindPage(value,expected);}else if(value.pages.length===1){await bindPage(value,value.pages[0].id);}
  await save(value,cleared);await store.update(s=>{if(s.checkpoints.facebook_graph)s.checkpoints.facebook_graph.nextEligibleUtc=null;});connectionStatus=null;
  return value.selected?'connected':'choose_page';
 }
 async function status(){
  try{const {value}=await load(),s=await store.read();return {configured:Boolean(app(value)),connected:Boolean(value.selected),page:value.selected?{id:value.selected.id,name:value.selected.name}:null,pages:value.pages.map(p=>({id:p.id,name:p.name})),needsPageSelection:value.pages.length>0&&!value.selected,requiredScopes:FACEBOOK_SCOPES,callbackUri:callback,lastRun:s.checkpoints.facebook_graph?.lastResult||null,error:connectionStatus,pageDiscovery:pageDiscovery?{...pageDiscovery}:null,reportingNote:'Reel plays include replays. Meta may delay reporting. Reel inventory and published posts are combined; historical completeness must be reconciled against the Page.'};}catch(e){return {configured:false,connected:false,error:safe(e),callbackUri:callback,requiredScopes:FACEBOOK_SCOPES};}
 }
 async function runCollect({force=false}={}){
  force=force===true;
  const started=new Date(clock()).toISOString(),{checkpoints,publications}=await store.read();
  const notDue=cp=>(force&&clock()-Date.parse(cp.lastRunUtc)<60000)||(cp.nextEligibleUtc&&clock()<Date.parse(cp.nextEligibleUtc)&&(!force||cp.failures>0));
  const skipped=(cp,errorCategory=cp.lastResult?.errorCategory||null,nextEligibleUtc=cp.nextEligibleUtc)=>({source:FACEBOOK_REEL_SOURCE,status:'skipped_checkpoint',requestCount:0,transportRequestCount:0,nextEligibleUtc,errorCategory});
  let cp=checkpoints.facebook_graph||{};if(notDue(cp))return skipped(cp);
  const validLease=l=>l&&typeof l.id==='string'&&/^[a-f0-9]{32}$/.test(l.id)&&typeof l.startedAtUtc==='string'&&typeof l.expiresAtUtc==='string'&&Number.isFinite(Date.parse(l.startedAtUtc))&&Number.isFinite(Date.parse(l.expiresAtUtc))&&Date.parse(l.expiresAtUtc)>Date.parse(l.startedAtUtc);
  const claimId=randomBytes(16).toString('hex'),expiresAtUtc=new Date(clock()+Math.max(300000,cycleBudgetMs+180000)).toISOString();
  try{
   const {receipt}=await store.update(draft=>{
    const current=draft.checkpoints.facebook_graph||{},lease=current.collectionLease;
    if(lease&&!validLease(lease))fail('facebook_collection_claim_invalid',503);
    if(lease&&Date.parse(lease.expiresAtUtc)>clock())throw Object.assign(new FacebookError('facebook_collection_in_progress',409),{nextEligibleUtc:lease.expiresAtUtc});
    if(notDue(current))throw Object.assign(new FacebookError('facebook_collection_not_due',409),{nextEligibleUtc:current.nextEligibleUtc});
    draft.checkpoints.facebook_graph={...current,collectionLease:{id:claimId,startedAtUtc:started,expiresAtUtc}};return current;
   });
   if(receipt?.persisted!==true)fail('facebook_collection_claim_unverified',503);
   const {checkpoints:verified}=await store.read();cp=verified.facebook_graph||{};
   if(!validLease(cp.collectionLease)||cp.collectionLease.id!==claimId||cp.collectionLease.startedAtUtc!==started||cp.collectionLease.expiresAtUtc!==expiresAtUtc||Date.parse(cp.collectionLease.expiresAtUtc)<=clock())fail('facebook_collection_claim_unverified',503);
  }catch(e){if(['facebook_collection_in_progress','facebook_collection_not_due'].includes(e.message))return skipped(cp,e.message,e.nextEligibleUtc);throw e;}
  let commitObservations=null;
  const result={source:FACEBOOK_REEL_SOURCE,forced:force===true,status:'unavailable',requestCount:0,transportRequestCount:0,insertedSnapshots:0,discoveredPubs:0,observedAtUtc:null,coverage:'Reel inventory plus published posts; historical account completeness is not established.',reelInventory:{pages:0,discovered:0,more:false,errorCategory:null}};
  try{
   const {value}=await load(),config=app(value);if(!config)fail('facebook_app_setup_required',409);if(!value.selected)fail(value.pages.length?'facebook_choose_page':'facebook_authorization_required',401);
   const page=value.selected,deadline=Date.now()+cycleBudgetMs;let budgetLimited=false,processed=0,stopError=null;
   const call=async(path,params,timeoutMs=15000)=>{const remaining=deadline-Date.now();if(remaining<1)fail('facebook_cycle_budget');result.requestCount++;result.transportRequestCount++;try{return await graph(path,page.token,params,config,Math.min(15000,remaining,Math.max(1,timeoutMs)));}catch(e){if(Date.now()>=deadline&&!(e instanceof FacebookError&&[401,403,429].includes(e.status)))fail('facebook_cycle_budget');throw e;}};
   const callBatch=async(items,kind)=>{const remaining=deadline-Date.now();if(remaining<1)fail('facebook_cycle_budget');result.requestCount+=items.length;result.transportRequestCount++;try{return await graphBatch(items.map(item=>item.video.videoId),kind,page.token,config,Math.min(15000,remaining));}catch(e){if(Date.now()>=deadline&&!(e instanceof FacebookError&&[401,403,429].includes(e.status)))fail('facebook_cycle_budget');throw e;}};
   const identity=await call('me',{fields:'id,name'});if(String(identity.id)!==page.id)fail('facebook_wrong_page',403);
   const targets=new Map();
   for(const pub of publications)if(pub.platform==='facebook'&&pub.platformAccountId===page.id&&numericId(pub.nativePublicationId))targets.set(pub.nativePublicationId,{videoId:pub.nativePublicationId,title:pub.publicationTitle,publishedAtUtc:pub.publishedAtUtc,publicationUrl:pub.publicationUrl,previous:pub});
   const mergeTarget=video=>{const old=targets.get(video.videoId),merged={...old,...video,title:video.title||old?.title||'Facebook Reel '+video.videoId,publishedAtUtc:video.publishedAtUtc||old?.publishedAtUtc||null};targets.set(video.videoId,merged);return merged;};
   const reelTargets=new Map();let reelAfter=cursor(cp.reelsDiscoveryAfter),reelPaginationLimited=false;
   // Discovery is additive; reserve the rest of the existing45s cycle for
   // measurements even when the new inventory endpoint is slow.
   const reelDeadline=Date.now()+Math.min(5000,cycleBudgetMs/5);
   try{
    for(let i=0;i<3;i++){
     const remaining=reelDeadline-Date.now();if(remaining<1)fail('facebook_reel_inventory_budget');
     let data;
     try{data=await call(page.id+'/video_reels',{limit:'50',...(reelAfter?{after:reelAfter}:{})},remaining);}
     catch(e){
      if(['facebook_authorization_required','facebook_rate_limited','facebook_permission_required'].includes(e.message))throw e;
      if(Date.now()>=reelDeadline)fail('facebook_reel_inventory_budget');
      if(reelAfter&&e.message==='facebook_metric_or_object_unavailable'&&!result.reelInventory.cursorReset){reelAfter=null;result.reelInventory.cursorReset=true;result.reelInventory.cursorErrorCategory=safe(e);continue;}
      throw e;
     }
     for(const video of facebookReelTargets(data.data))reelTargets.set(video.videoId,mergeTarget(video));
     const more=Boolean(data.paging?.next),next=more?cursor(data.paging?.cursors?.after):null;
     if(more&&!next)fail('facebook_reel_paging_invalid');
     reelPaginationLimited=more;reelAfter=next;result.reelInventory.pages++;
     if(!more)break;
    }
   }catch(e){
    // An unavailable inventory read must not stop already-working metrics.
    // Authentication expiry/rate limits still retain their normal backoff.
    if(['facebook_authorization_required','facebook_rate_limited'].includes(e.message))throw e;
    if(e.message==='facebook_cycle_budget')budgetLimited=true;
    result.reelInventory.errorCategory=safe(e);reelPaginationLimited=true;
   }
   result.reelInventory.discovered=reelTargets.size;result.reelInventory.more=reelPaginationLimited;
   let after=cursor(cp.discoveryAfter),paginationLimited=false;
   for(let i=0;i<3;i++){
    let data;try{data=await call(page.id+'/published_posts',{fields:'id,message,created_time,attachments.limit(100){media_type,type,title,target,subattachments.limit(100){media_type,type,title,target}}',limit:'50',...(after?{after}:{})});}catch(e){if(e.message==='facebook_cycle_budget'){budgetLimited=true;break;}throw e;}
    for(const video of facebookVideoTargets(data.data))mergeTarget(video);
    paginationLimited=Boolean(data.paging?.next);after=paginationLimited?cursor(data.paging?.cursors?.after):null;
    if(paginationLimited&&!after)fail('facebook_paging_invalid');if(!after)break;
   }
   const list=[...targets.values()].sort((a,b)=>a.videoId.localeCompare(b.videoId)),offset=list.length&&Number.isSafeInteger(cp.videoOffset)&&cp.videoOffset>=0?cp.videoOffset%list.length:0;
   const selected=Array.from({length:Math.min(list.length,MAX_VIDEOS_PER_CYCLE)},(_,i)=>({video:list[(offset+i)%list.length],finished:false}));
   const collected=[],held=[];
   const priority=e=>({facebook_permission_required:1,facebook_authorization_required:2,facebook_rate_limited:3}[e?.message]||0);
   const hold=(item,e)=>{item.finished=true;held.push({videoId:item.video.videoId,error:safe(e)});if(priority(e)>priority(stopError)||(priority(e)===3&&priority(stopError)===3&&e.retryAfterSeconds>stopError.retryAfterSeconds))stopError=e;};
   const readBatch=async(items,kind)=>{
    if(!items.length)return [];
    try{return await callBatch(items,kind);}catch(e){if(e.message==='facebook_cycle_budget'){budgetLimited=true;return null;}return items.map(()=>({error:e}));}
   };
   const acceptInsights=(item,reply,fallback=null)=>{
    if(reply.error){if(fallback&&reply.error.message==='facebook_metric_or_object_unavailable'){fallback.push(item);return;}hold(item,reply.error);return;}
    try{
     if(!Array.isArray(reply.data.data))fail('facebook_response_invalid');
     const metrics=facebookReelMetrics(reply.data);if(metrics.views===undefined)fail('facebook_views_not_returned');
     collected.push({video:item.video,metrics,observedAtUtc:new Date(clock()).toISOString()});item.finished=true;
    }catch(e){hold(item,e instanceof FacebookError?e:new FacebookError('facebook_response_invalid'));}
   };
   for(let start=0;start<selected.length;start+=MAX_BATCH_READS){
    const chunk=selected.slice(start,start+MAX_BATCH_READS);
    // A shared post is not proof of ownership. Only fresh, finite cached proof
    // or exact metadata returned before insights can admit a video to that batch.
    const unverified=chunk.filter(({video})=>{const verified=Date.parse(video.previous?.facebookOwnershipVerifiedAtUtc);return !Number.isFinite(verified)||verified>clock()||clock()-verified>86400000;});
    const metadata=await readBatch(unverified,'metadata');if(!metadata)break;
    metadata.forEach((reply,i)=>{
     const item=unverified[i],video=item.video;if(reply.error){hold(item,reply.error);return;}
     const meta=reply.data;
     if(meta.id!==video.videoId||meta.from?.id!==page.id){hold(item,new FacebookError('facebook_video_not_owned_by_selected_page'));return;}
     const title=typeof meta.title==='string'&&meta.title?meta.title:typeof meta.description==='string'&&meta.description?meta.description:video.title;
     video.title=(typeof title==='string'?title:'Facebook Reel '+video.videoId).slice(0,1000);video.publishedAtUtc=iso(meta.created_time)||video.publishedAtUtc;video.durationSeconds=typeof meta.length==='number'&&Number.isFinite(meta.length)&&meta.length>=0?meta.length:null;video.ownershipVerifiedAtUtc=new Date(clock()).toISOString();
    });
    if(stopError)break;
    const eligible=chunk.filter(item=>!item.finished),insights=await readBatch(eligible,'insights');if(!insights)break;
    const fallback=[];insights.forEach((reply,i)=>acceptInsights(eligible[i],reply,fallback));
    if(stopError)break;
    const primary=await readBatch(fallback,'primary');if(!primary)break;
    primary.forEach((reply,i)=>acceptInsights(fallback[i],reply));if(stopError)break;
   }
   // A batch can finish later siblings while an earlier fallback is unfinished.
   // Advance only the contiguous completed prefix, never the number of successes.
   while(processed<selected.length&&selected[processed].finished)processed++;
   const inventoryLimited=paginationLimited||reelPaginationLimited||budgetLimited||list.length>MAX_VIDEOS_PER_CYCLE||processed<selected.length;
   // All observations commit atomically through the existing durable CAS store.
   commitObservations=draft=>{let insertedSnapshots=0,discoveredPubs=0;
    const accountId='acct_fb_'+page.id;upsertAccount(draft,{accountId,platform:'facebook',displayName:page.name,externalAccountId:page.id,connectionStatus:'connected',sourceProvider:FACEBOOK_REEL_SOURCE,lastCheckedAtUtc:started});
    // Empty/foreign/unavailable responses must not hide the last saved history.
    if(collected.length)draft.facebookGraphPageId=page.id;
    for(const {video,metrics,observedAtUtc}of collected){
     const existing=draft.publications.find(p=>p.platform==='facebook'&&p.platformAccountId===page.id&&p.nativePublicationId===video.videoId);
     const productionId=existing?.productionId||'prod_fb_'+page.id+'_'+video.videoId;
     if(!draft.productions.some(p=>p.productionId===productionId))upsertProduction(draft,{productionId,title:video.title,assetVersion:'Unmapped',durationSeconds:video.durationSeconds});
     const pub=upsertPublication(draft,{publicationId:existing?.publicationId||'pub_fb_'+page.id+'_'+video.videoId,productionId,accountId,platform:'facebook',platformAccountId:page.id,nativePublicationId:video.videoId,publicationTitle:video.title,publicationUrl:video.publicationUrl,publishedAtUtc:video.publishedAtUtc,durationSeconds:video.durationSeconds??existing?.durationSeconds??null,dataSource:FACEBOOK_REEL_SOURCE,collectionStatus:'active',versionLabel:'Unmapped',designation:'unclassified'});
     pub.facebookOwnershipVerifiedAtUtc=video.ownershipVerifiedAtUtc||video.previous?.facebookOwnershipVerifiedAtUtc||observedAtUtc;pub.nativeMetricName='fb_reels_total_plays';
     for(const [metricName,metricValue]of Object.entries(metrics)){const inserted=appendMetricSnapshot(draft,{publicationId:pub.publicationId,observationTimestampUtc:observedAtUtc,providerReportingTimestampUtc:null,source:FACEBOOK_REEL_SOURCE,metricName,metricValue,metricScope:'facebook_specific',qualityStatus:'provider_delayed',sourceReference:'graph:'+FACEBOOK_GRAPH_VERSION+':page:'+page.id+':video:'+video.videoId+':lifetime:fb_reels_total_plays',unit:metricName.includes('seconds')?'seconds':'count'});if(inserted.inserted)insertedSnapshots++;}
     if(!existing)discoveredPubs++;
    }
    // Keep unmeasured inventory IDs across paging/budget boundaries. These are
    // registrations only: no zero views, metric provenance or ownership proof.
    // A later normal cycle must still verify the selected Page owns the video.
    const attempted=new Set([...collected.map(r=>r.video.videoId),...held.map(r=>r.videoId)]);
    for(const video of reelTargets.values()){
     if(attempted.has(video.videoId)||draft.publications.some(p=>p.platform==='facebook'&&p.platformAccountId===page.id&&p.nativePublicationId===video.videoId))continue;
     const productionId='prod_fb_'+page.id+'_'+video.videoId;
     if(!draft.productions.some(p=>p.productionId===productionId))upsertProduction(draft,{productionId,title:video.title,assetVersion:'Unmapped'});
     upsertPublication(draft,{publicationId:'pub_fb_'+page.id+'_'+video.videoId,productionId,accountId,platform:'facebook',platformAccountId:page.id,nativePublicationId:video.videoId,publicationTitle:video.title,publicationUrl:video.publicationUrl,publishedAtUtc:null,dataSource:FACEBOOK_REEL_SOURCE,collectionStatus:'active',versionLabel:'Unmapped',designation:'unclassified'});
     discoveredPubs++;
    }
    draft.checkpoints.facebook_graph={...(draft.checkpoints.facebook_graph||{}),discoveryAfter:after,reelsDiscoveryAfter:reelAfter,videoOffset:list.length?(offset+processed)%list.length:0,inventoryLimited,heldObjects:held};return {insertedSnapshots,discoveredPubs};
   };
   result.status=collected.length?(held.length||inventoryLimited?'partial':'success'):'no_observations';result.observedAtUtc=collected.at(-1)?.observedAtUtc||null;result.held=held;result.inventoryLimited=inventoryLimited;result.budgetLimited=budgetLimited;connectionStatus=null;
   // Preserve completed siblings and the cursor before applying provider backoff.
   if(stopError)throw stopError;
  }catch(e){connectionStatus=safe(e);result.status=e.status===429?'rate_limited':e.status===401?'auth_expired':'error';result.errorCategory=safe(e);result.retryAfterSeconds=e.retryAfterSeconds||null;}
  const done=new Date(clock()).toISOString();
  let checkpoint;
  try{checkpoint=await store.update(draft=>{
   const lease=draft.checkpoints.facebook_graph?.collectionLease;
   if(!validLease(lease)||lease.id!==claimId||lease.startedAtUtc!==started||lease.expiresAtUtc!==expiresAtUtc||Date.parse(lease.expiresAtUtc)<=clock())throw Object.assign(new FacebookError('facebook_collection_superseded',409),{nextEligibleUtc:new Date(clock()+300000).toISOString()});
   const counts=commitObservations?commitObservations(draft):{insertedSnapshots:0,discoveredPubs:0},attemptResult={...result,...counts};
   const old=draft.checkpoints.facebook_graph||{},failed=!['success','partial','no_observations'].includes(result.status),failures=failed?(old.failures||0)+1:0;
   const seconds=failed?Math.min(21600,Math.max(result.retryAfterSeconds||0,300*2**Math.min(failures,5))):300;
   // Normal cadence starts with the collection, while provider failures retain
   // their full delay from completion. The scheduler follows this saved due time.
   const {collectionLease,...finished}=old;
   draft.checkpoints.facebook_graph={...finished,failures,lastRunUtc:done,lastResult:attemptResult,nextEligibleUtc:new Date(Date.parse(failed?done:started)+seconds*1000).toISOString()};
   draft.collectionRuns.push({runId:'fb_'+hash(started+JSON.stringify(result)).slice(0,20),source:FACEBOOK_REEL_SOURCE,forced:force===true,executionTimestampUtc:started,completionTimestampUtc:done,requestCount:result.requestCount,transportRequestCount:result.transportRequestCount,resultStatus:result.status,errorCategory:result.errorCategory||null,insertedSnapshots:attemptResult.insertedSnapshots,nextEligibleCollectionTimeUtc:draft.checkpoints.facebook_graph.nextEligibleUtc});draft.collectionRuns=draft.collectionRuns.slice(-500);
   return {...counts,nextEligibleUtc:draft.checkpoints.facebook_graph.nextEligibleUtc};
  });}catch(e){if(e.message==='facebook_collection_superseded')return {...skipped(cp,e.message,e.nextEligibleUtc),requestCount:result.requestCount,transportRequestCount:result.transportRequestCount,insertedSnapshots:0};throw e;}
  if(checkpoint.receipt?.persisted!==true)fail('facebook_observation_write_unverified');
  Object.assign(result,checkpoint.result);
  return result;
 }
 function collect(options){if(!collecting)collecting=runCollect(options).finally(()=>{collecting=null;});return collecting;}
 const headers={'cache-control':'private, no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff'};
 const send=(res,status,data,extra={})=>{res.writeHead(status,{...headers,'content-type':'application/json; charset=utf-8',...extra});res.end(JSON.stringify(data));return true;};
 const cookie=(value,age)=>COOKIE+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+age;
 async function body(req){let text='';for await(const part of req){text+=part;if(Buffer.byteLength(text)>24000)fail('request_too_large',413);}try{return JSON.parse(text||'{}');}catch{fail('invalid_json',400);}}
 async function route(req,res,url){
  const callbackRequest=url.pathname==='/oauth/gs-performance/facebook/callback';
  if(!callbackRequest&&!url.pathname.startsWith('/api/gs-performance/facebook/'))return false;
  try{
   if(callbackRequest){
    if(req.method!=='GET')return send(res,405,{error:'method_not_allowed'});
    const cookies=Object.fromEntries(String(req.headers.cookie||'').split(';').map(s=>s.trim().split(/=(.*)/s)).filter(v=>v.length>1));let outcome;
    try{outcome=await finish({state:url.searchParams.get('state'),cookie:cookies[COOKIE],code:url.searchParams.get('code'),error:url.searchParams.get('error')});}catch(e){connectionStatus=safe(e);outcome=connectionStatus;}
    res.writeHead(303,{...headers,location:'/tools/gs-performance/?facebook='+encodeURIComponent(outcome),'set-cookie':cookie('',0)});res.end();return true;
   }
   const actor=await authenticate(req);if(actor?.kind!=='owner')return send(res,403,{error:'owner_required'});
   const path=url.pathname;
   if(path.endsWith('/status')&&req.method==='GET')return send(res,200,await status());
   if(path.endsWith('/connect')&&req.method==='POST'){const flow=await begin();return send(res,200,{url:flow.url},{'set-cookie':cookie(flow.state,600)});}
   if(path.endsWith('/app')&&req.method==='POST'){
    const b=await body(req);if(!numericId(String(b.appId||''))||!/^\w{32,128}$/.test(b.appSecret||'')||!/^[a-fA-F0-9]+$/.test(b.appSecret))fail('facebook_app_credentials_invalid',400);
    const {value,rev}=await load();if(value.selected)fail('facebook_existing_connection_must_be_retained',409);
    value.app={id:String(b.appId),secret:b.appSecret};value.pending=null;await save(value,rev);return send(res,200,{saved:true,callbackUri:callback});
   }
   if(path.endsWith('/page')&&req.method==='POST'){
    const b=await body(req),{value,rev}=await load();await bindPage(value,String(b.pageId||''));await save(value,rev);connectionStatus=null;
    await store.update(s=>{if(s.checkpoints.facebook_graph)s.checkpoints.facebook_graph.nextEligibleUtc=null;});return send(res,200,{connected:true,page:{id:value.selected.id,name:value.selected.name}});
   }
   return send(res,404,{error:'not_found'});
  }catch(e){if(e.status===503)res.setHeader?.('retry-after','30');return send(res,e.status||502,{error:safe(e)});}
 }
 return {route,status,collect,begin,finish};
}
