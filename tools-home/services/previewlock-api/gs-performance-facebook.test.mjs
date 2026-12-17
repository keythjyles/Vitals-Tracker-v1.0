import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {setImmediate as nextTurn} from 'node:timers/promises';
import {createHash,createHmac} from 'node:crypto';
import {createFacebookSource,facebookVideoTargets,facebookReelTargets,facebookReelMetrics,FACEBOOK_REEL_SOURCE,FACEBOOK_SCOPES} from './gs-performance-facebook.mjs';
import {PerformanceStore,createMemoryAdapter,emptyState,upsertPublication,appendMetricSnapshot} from './gs-performance-store.mjs';
import {scopedViewPoints,widgetSummary} from './gs-performance-accounting.mjs';
import {performanceGrid} from './gs-performance-grid.mjs';
import {createPerformanceExtra} from './gs-performance-extra.mjs';
import {createPerformanceRoute} from './gs-performance-route.mjs';
import {runCollectionCycle,createPerformanceScheduler} from './gs-performance-collectors.mjs';

const pageId='61595288664671',videoId='100001',secret='f'.repeat(32),sessionKey='isolated_facebook_connection_key_32_bytes',userToken='isolated-user-token-'+ 'u'.repeat(30),pageToken='isolated-page-token-'+ 'p'.repeat(30);
function grantAdapter(){let record=null,rev=0;return {async read(){return {record:record?structuredClone(record):null,rev:rev?String(rev):null};},async save(value,expected){assert.equal(expected,rev?String(rev):null);record=structuredClone(value);return String(++rev);},inspect(){return record;}};}
function casAdapter(){let stored=emptyState(),rev=null,writes=0;return {async read(){return {state:structuredClone(stored),rev};},async write(state,expected){if(expected!==rev)throw Object.assign(Error('CAS conflict'),{status:409});stored=structuredClone(state);rev=String(++writes);return {rev,persisted:true};},writes:()=>writes};}
function fixture(options={}){
 let ms=Date.parse('2026-12-15T20:00:00Z'),views=100,mode='',requestLatency=0,calls=[],grant=grantAdapter(),batchItem=null,batchTransport=null,directTransport=null;
 const transports=[],batches=[];
 const videoIds=options.videoIds||[videoId],reelVideoIds=options.reelVideoIds||[],knownVideos=new Set([...videoIds,...reelVideoIds]);
 const adapter=options.adapter||createMemoryAdapter(options.state||emptyState()),store=new PerformanceStore(adapter);
 const respond=async(url,init)=>{
  const u=new URL(url),path=u.pathname.replace(/^\/v27\.0\//,''),token=init.headers?.authorization;calls.push({path,method:init.method||'GET',url,token});
  if(path==='oauth/access_token'){assert.equal(init.method,'POST');assert.equal(u.searchParams.has('client_secret'),false);assert.equal(init.body.get('client_secret'),secret);return Response.json({access_token:userToken,expires_in:5184000});}
  if(path==='me/permissions')return Response.json({data:FACEBOOK_SCOPES.filter(x=>!(mode==='missing_permission'&&x==='read_insights')&&!(mode==='missing_user_content'&&x==='pages_read_user_content')).map(permission=>({permission,status:'granted'}))});
  if(path==='me/accounts')return Response.json({data:options.pages??[{id:pageId,name:'Grill Sergeant',tasks:['ANALYZE'],access_token:pageToken}]});
  if(path==='debug_token'){
   assert.equal(token,'Bearer 123456|'+secret);assert.equal(u.searchParams.get('input_token'),userToken);
   return Response.json({data:options.tokenDebug??{is_valid:true,app_id:'123456',type:'USER',user_id:'987654',scopes:FACEBOOK_SCOPES,granular_scopes:[]}});
  }
  if(path===pageId){assert.equal(token,'Bearer '+userToken);assert.equal(u.searchParams.get('fields'),'id,name,access_token');return Response.json(options.directPage??{id:pageId,name:'Grill Sergeant',access_token:pageToken});}
  if(path==='me')return Response.json({id:mode==='wrong_page'?'999999':pageId,name:'Grill Sergeant'});
  assert.equal(token,'Bearer '+pageToken);assert.equal(u.hostname,'graph.facebook.com');assert.ok(!u.searchParams.has('access_token'));
  if(mode==='rate_limited')return Response.json({error:{code:4,message:'secret provider text '+pageToken}},{status:429,headers:{'retry-after':'900'}});
  if(mode==='permission')return Response.json({error:{code:200,message:pageToken}},{status:403});
  if(path===pageId+'/insights'){
   assert.equal(u.searchParams.get('metric'),'page_media_view');assert.equal(u.searchParams.get('period'),'day');assert.equal(Number(u.searchParams.get('until'))-Number(u.searchParams.get('since')),172800);
   return Response.json(options.authorizationInsights??{data:[{id:pageId+'/insights/page_media_view/day',name:'page_media_view',period:'day',values:[{value:0,end_time:'2026-12-15T00:00:00+0000'}]}]});
  }
  if(path===pageId+'/video_reels'){
   ms+=options.reelLatencyMs||0;
   if(options.reelError)return Response.json({error:{code:options.reelError,message:'private provider text '+pageToken}},{status:options.reelError===200?403:400});
   if(u.searchParams.get('after')===options.reelExpiredCursor)return Response.json({error:{code:100,message:'cursor unavailable'}},{status:400});
   const offset=Number(u.searchParams.get('after')||0);
   if(options.reelPages)return Response.json(options.reelPages[offset/50]);
   const ids=reelVideoIds.slice(offset,offset+50),more=offset+ids.length<reelVideoIds.length;
   return Response.json({data:ids.map(id=>({id,...(options.reelNoDescription?{}:{description:'Inventory reel '+id}),updated_time:'2026-12-15T10:00:00Z'})),...(more?{paging:{next:'https://graph.facebook.com/cursor',cursors:{after:String(offset+ids.length)}}}:{})});
  }
  if(path===pageId+'/published_posts'){
   const offset=Number(u.searchParams.get('after')||0),ids=videoIds.slice(offset,offset+50),more=offset+ids.length<videoIds.length;
   return Response.json({data:ids.map(id=>({id:pageId+'_post_'+id,message:'Coach, keep going',created_time:'2026-12-14T18:00:00Z',attachments:{data:[{media_type:'video',target:{id,url:'https://www.facebook.com/reel/'+id}}]}})),...(more?{paging:{next:'https://graph.facebook.com/cursor',cursors:{after:String(offset+ids.length)}}}:{})});
  }
  if(knownVideos.has(path))return Response.json({id:path,from:{id:mode==='foreign_video'?'999999':pageId},description:'Keep going, son',created_time:'2026-12-14T18:00:00Z',length:options.durationSeconds??61});
  if(path.endsWith('/video_insights')&&knownVideos.has(path.split('/')[0])){
   if(mode==='empty')return Response.json({data:[]});
   if(mode==='optional_missing'&&u.searchParams.get('metric').includes(','))return Response.json({error:{code:100}},{status:400});
   return Response.json({data:[{name:'fb_reels_total_plays',period:'lifetime',values:[{value:views}]},{name:'post_video_view_time',period:'lifetime',values:[{value:10000}]},{name:'post_video_avg_time_watched',period:'lifetime',values:[{value:1250}]},{name:'post_video_followers',period:'lifetime',values:[{value:0}]}]});
  }
  throw Error('Unexpected test request '+path);
 };
 const request=async(url,init)=>{
  ms+=requestLatency;
  const u=new URL(url),path=u.pathname.replace(/^\/v27\.0\//,'');transports.push({path,method:init.method||'GET',signal:init.signal});
  if(path!==''){if(directTransport){const response=await directTransport({path,signal:init.signal});if(response!==undefined)return response;}return respond(url,init);}
  assert.equal(u.origin,'https://graph.facebook.com');assert.equal(u.search,'');assert.equal(init.method,'POST');assert.equal(init.redirect,'error');
  assert.equal(init.headers.authorization,'Bearer '+pageToken);assert.equal(init.body.get('access_token'),pageToken);assert.equal(init.body.get('appsecret_proof'),createHmac('sha256',secret).update(pageToken).digest('hex'));assert.equal(init.body.get('include_headers'),'true');
  const operations=JSON.parse(init.body.get('batch'));assert.ok(operations.length>0&&operations.length<=50);batches.push(operations);
  for(const op of operations){
   assert.deepEqual(Object.keys(op).sort(),['method','relative_url']);assert.equal(op.method,'GET');assert.match(op.relative_url,/^\d{5,40}(?:\/video_insights)?\?/);
   const nested=new URL(op.relative_url,'https://graph.facebook.com/v27.0/');assert.equal(nested.origin,'https://graph.facebook.com');assert.ok(!nested.searchParams.has('access_token')&&!nested.searchParams.has('appsecret_proof'));
   if(nested.pathname.endsWith('/video_insights')){assert.deepEqual([...nested.searchParams.keys()].sort(),['metric','period']);assert.equal(nested.searchParams.get('period'),'lifetime');assert.ok(['fb_reels_total_plays','fb_reels_total_plays,post_video_view_time,post_video_avg_time_watched,post_video_followers'].includes(nested.searchParams.get('metric')));}
   else{assert.deepEqual([...nested.searchParams.keys()],['fields']);assert.equal(nested.searchParams.get('fields'),'id,from,title,description,created_time,permalink_url,length');}
  }
  if(batchTransport){const response=await batchTransport({operations,signal:init.signal});if(response!==undefined)return response;}
  const replies=[];
  for(const [index,op]of operations.entries()){
   const response=await respond(new URL(op.relative_url,'https://graph.facebook.com/v27.0/'),{headers:init.headers}),reply={code:response.status,headers:[...response.headers].map(([name,value])=>({name,value})),body:await response.text()};
   replies.push(batchItem?await batchItem(reply,{op,index,url:new URL(op.relative_url,'https://graph.facebook.com/v27.0/')}):reply);
  }
  return Response.json(replies);
 };
 const make=(targetStore=store)=>createFacebookSource({store:targetStore,grantStore:grant,authenticate:req=>req.headers.authorization==='Bearer owner'?{kind:'owner'}:null,key:sessionKey,env:{GS_FACEBOOK_APP_ID:'123456',GS_FACEBOOK_APP_SECRET:secret},request,clock:()=>ms,cycleBudgetMs:options.cycleBudgetMs??45000});
 let source=make();
 return {source,store,grant,calls,transports,batches,peer:()=>make(new PerformanceStore(adapter)),setBatchItem:v=>batchItem=v,setBatchTransport:v=>batchTransport=v,setDirectTransport:v=>directTransport=v,setMode:v=>mode=v,setViews:v=>views=v,setRequestLatency:v=>requestLatency=v,setNow:v=>ms=v,advance:(n=300000)=>ms+=n,now:()=>new Date(ms).toISOString(),restart:()=>source=make(),connect:async()=>{const b=await source.begin();assert.ok(b.url.startsWith('https://www.facebook.com/v27.0/dialog/oauth?'));await source.finish({state:b.state,cookie:b.state,code:'isolated-code'});}};
}

// Drive actual scheduled callbacks, whether repeating or one-shot, without a
// real provider or elapsed wait. These assertions concern saved observations.
function timerFixture(t,f){
 const pending=new Set();
 const add=(callback,delay,repeat=0)=>{const timer={callback,at:Date.parse(f.now())+delay,repeat,unref(){}};pending.add(timer);return timer;};
 t.mock.method(globalThis,'setTimeout',(callback,delay)=>add(callback,delay));
 t.mock.method(globalThis,'setInterval',(callback,delay)=>add(callback,delay,delay));
 t.mock.method(globalThis,'clearTimeout',timer=>pending.delete(timer));
 t.mock.method(globalThis,'clearInterval',timer=>pending.delete(timer));
 const next=()=>[...pending].sort((a,b)=>a.at-b.at)[0];
 return {pending,next,async fire(){const timer=next();assert.ok(timer,'a future collection is scheduled');const at=timer.at;if(timer.repeat)timer.at+=timer.repeat;else pending.delete(timer);f.setNow(Math.max(at,Date.parse(f.now())));await timer.callback();await nextTurn();}};
}

test('nested attachment video IDs are distinct from post IDs; never merge by title or follow arbitrary links',()=>{
 const post={id:'12345_98765',message:'same title',attachments:{data:[{media_type:'album',subattachments:{data:[{media_type:'video',target:{id:'100001',url:'https://evil.invalid/steal'}},{media_type:'video',target:{id:'100002',url:'https://www.facebook.com/reel/100002?access_token=must-not-retain'}}]}}]}};
 const result=facebookVideoTargets([post,post]);assert.deepEqual(result.map(v=>v.videoId),['100001','100002']);assert.equal(result[0].publicationUrl,'https://www.facebook.com/reel/100001');assert.equal(result[1].publicationUrl,'https://www.facebook.com/reel/100002');assert.notEqual(result[0].videoId,post.id);
});
test('Reel lifetime plays preserve observed zero; no3second metric substitution or null coercion',()=>{
 for(const value of [null,'',false,[],{},-1,'1.2',1.2])assert.deepEqual(facebookReelMetrics({data:[{name:'fb_reels_total_plays',period:'lifetime',values:[{value}]}]}),{});
 assert.equal(facebookReelMetrics({data:[{name:'fb_reels_total_plays',period:'lifetime',values:[{value:0}]}]}).views,0);
 assert.deepEqual(facebookReelMetrics({data:[{name:'total_video_views',period:'lifetime',values:[{value:999}]}]}),{});
});
test('watch-time milliseconds accept finite fractions while counts remain safe integers',()=>{
 const row=(name,value)=>({name,period:'lifetime',values:[{value}]}),metrics=facebookReelMetrics({data:[row('post_video_view_time',125000.5),row('post_video_avg_time_watched','6250.5'),row('fb_reels_total_plays','100'),row('post_video_followers',0)]});
 assert.deepEqual(metrics,{watch_time_seconds:125.0005,average_watch_seconds:6.2505,views:100,attributed_follows:0});
 for(const value of [null,undefined,'',false,[],{},-1,'-1',' 1','1e3',NaN,Infinity])for(const name of ['post_video_view_time','post_video_avg_time_watched'])assert.deepEqual(facebookReelMetrics({data:[row(name,value)]}),{});
 for(const value of [1.5,'1.5',Number.MAX_SAFE_INTEGER+1,String(Number.MAX_SAFE_INTEGER+1)])for(const name of ['fb_reels_total_plays','post_video_followers'])assert.deepEqual(facebookReelMetrics({data:[row(name,value)]}),{});
 assert.deepEqual(facebookReelMetrics({data:[row('post_video_view_time',0),row('post_video_avg_time_watched','0.0')]}),{watch_time_seconds:0,average_watch_seconds:0});
});
test('OAuth state is cookie-bound, durable, one-use; credentials are encrypted and private on restart',async()=>{
 const f=fixture(),b=await f.source.begin();assert.ok(!JSON.stringify(f.grant.inspect()).includes(secret));
 await assert.rejects(f.source.finish({state:b.state,cookie:'wrong',code:'isolated-code'}),/state_invalid/);assert.equal(f.calls.length,0);
 await f.source.finish({state:b.state,cookie:b.state,code:'isolated-code'});const calls=f.calls.length;
 await assert.rejects(f.source.finish({state:b.state,cookie:b.state,code:'isolated-code'}),/state_invalid/);assert.equal(f.calls.length,calls);
 const serialized=JSON.stringify(f.grant.inspect());assert.ok(!serialized.includes(userToken)&&!serialized.includes(pageToken)&&!serialized.includes(secret));
 const status=await f.restart().status();assert.equal(status.connected,true);assert.deepEqual(status.page,{id:pageId,name:'Grill Sergeant'});assert.ok(!JSON.stringify(status).includes(pageToken));assert.ok(!(await f.store.read()).connection);
});
test('missing permission or wrong selected Page cannot be accepted by OAuth',async()=>{
 for(const [mode,message]of [['missing_permission','facebook_permission_required'],['missing_user_content','facebook_permission_required'],['wrong_page','facebook_wrong_page']]){const f=fixture();f.setMode(mode);await assert.rejects(f.connect(),new RegExp(message));assert.equal((await f.source.status()).connected,false);}
});
test('classic and New Pages Experience analytics tasks connect the exact Page and collect real fixture readings',async()=>{
 for(const task of ['ANALYZE','PROFILE_PLUS_ANALYZE']){
  const f=fixture({pages:[{id:pageId,name:'Grill Sergeant',tasks:[task],access_token:pageToken}]});await f.connect();
  const status=await f.source.status();assert.equal(status.connected,true);assert.deepEqual(status.page,{id:pageId,name:'Grill Sergeant'});
  assert.equal(status.pageDiscovery.acceptedPages,1);assert.equal(status.pageDiscovery.analysisTaskPages,1);
  assert.equal((await f.source.collect()).status,'success');assert.equal(performanceGrid(await f.store.read(),f.now()).rows[0].qty,100);
 }
});
test('Page discovery failures distinguish empty inventory, missing tasks, unrelated tasks and missing tokens without exposing credentials',async()=>{
 const page={id:pageId,name:'Grill Sergeant',tasks:['PROFILE_PLUS_ANALYZE'],access_token:pageToken};
 for(const [pages,error,counter]of [
  [[], 'facebook_no_pages_returned','returnedPages'],
  [[{...page,tasks:undefined}], 'facebook_page_tasks_missing','missingTaskPages'],
  [[{...page,tasks:['ADVERTISE','PROFILE_PLUS_FULL_CONTROL']}], 'facebook_analyze_page_required','unsupportedTaskPages'],
  [[{...page,access_token:''}], 'facebook_page_token_required','missingTokenPages'],
  [[{...page,id:'invalid'}], 'facebook_page_inventory_invalid','invalidPageIds']
 ]){
  const f=fixture({pages});await assert.rejects(f.connect(),new RegExp(error));const status=await f.source.status();
  assert.equal(status.connected,false);assert.equal(status.pageDiscovery.acceptedPages,0);assert.equal(status.pageDiscovery[counter],pages.length);
  const serialized=JSON.stringify(status.pageDiscovery);for(const sensitive of [pageToken,userToken,secret,pageId,page.name,'PROFILE_PLUS_FULL_CONTROL'])assert.ok(!serialized.includes(sensitive));
  assert.ok(Object.values(status.pageDiscovery).every(n=>Number.isSafeInteger(n)&&n>=0&&n<=10000));
  assert.ok(!JSON.stringify(f.grant.inspect()).includes(pageToken));
 }
});
test('New Pages Experience support retains Page-token identity checks and callback replay protection',async()=>{
 const f=fixture({pages:[{id:pageId,name:'Grill Sergeant',tasks:['PROFILE_PLUS_ANALYZE'],access_token:pageToken}]});f.setMode('wrong_page');
 const b=await f.source.begin();assert.ok(new URL(b.url).searchParams.get('scope').split(',').includes('pages_read_user_content'));
 await assert.rejects(f.source.finish({state:b.state,cookie:b.state,code:'isolated-code'}),/facebook_wrong_page/);const requests=f.calls.length;
 await assert.rejects(f.source.finish({state:b.state,cookie:b.state,code:'isolated-code'}),/facebook_oauth_state_invalid/);assert.equal(f.calls.length,requests);
 assert.equal((await f.source.status()).connected,false);
});
const directGrant=overrides=>({is_valid:true,app_id:'123456',type:'USER',user_id:'987654',scopes:[...FACEBOOK_SCOPES],granular_scopes:FACEBOOK_SCOPES.map(scope=>({scope,target_ids:[pageId]})),...overrides});
test('business-hidden Page connects only through explicit grant, exact identity and real provider-authorized analytics; proof is private and never becomes a Reel quantity',async()=>{
 const f=fixture({pages:[],tokenDebug:directGrant()});await f.connect();const status=await f.source.status();
 assert.equal(status.connected,true);assert.deepEqual(status.page,{id:pageId,name:'Grill Sergeant'});assert.equal(status.pageDiscovery.returnedPages,0);assert.equal(status.pageDiscovery.analysisTaskPages,0);assert.equal(status.pageDiscovery.directCandidatePages,1);assert.equal(status.pageDiscovery.directVerifiedPages,1);assert.equal(status.pageDiscovery.acceptedPages,1);
 assert.deepEqual((await f.store.read()).metricSnapshots,[],'Page authorization probe is never imported as Reel quantity');
 const serialized=JSON.stringify({status,grant:f.grant.inspect()});for(const sensitive of [secret,userToken,pageToken])assert.ok(!serialized.includes(sensitive));
 const result=await f.source.collect();assert.equal(result.status,'success');assert.equal(performanceGrid(await f.store.read(),f.now()).rows[0].qty,100);
 assert.equal((await f.restart().status()).connected,true,'verified grant persists encrypted');
 assert.ok(!f.calls.some(c=>/business|assigned_users/.test(c.path)));assert.ok(!new URL((await f.source.begin()).url).searchParams.get('scope').includes('business_management'));
});
test('direct Page proof rejects invalid app, token type, scopes and expiry before requesting any Page token',async()=>{
 for(const metadata of [directGrant({is_valid:false}),directGrant({app_id:'999999'}),directGrant({type:'PAGE'}),directGrant({user_id:'invalid'}),directGrant({scopes:FACEBOOK_SCOPES.filter(s=>s!=='read_insights')}),directGrant({expires_at:1}),directGrant({data_access_expires_at:1})]){
  const f=fixture({pages:[],tokenDebug:metadata});await assert.rejects(f.connect(),/facebook_(?:granted_page_unverified|authorization_required)/);assert.equal((await f.source.status()).connected,false);assert.ok(!f.calls.some(c=>c.path===pageId));
 }
});
test('absent, conflicting, multiple or malformed granular targets cannot guess a Page or broaden discovery',async()=>{
 for(const granular_scopes of [[],[{scope:'pages_show_list'}],[{scope:'pages_show_list',target_ids:[pageId,'999999']}],[{scope:'pages_show_list',target_ids:[pageId]},{scope:'read_insights',target_ids:['999999']}],[{scope:'pages_show_list',target_ids:[pageId]},{scope:'read_insights',target_ids:[]}],[{scope:'pages_show_list',target_ids:['https://evil.invalid']}],[{scope:'pages_show_list',target_ids:pageId}],...[-1,0,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1].map(id=>[{scope:'pages_show_list',target_ids:[id]}])]){
  const f=fixture({pages:[],tokenDebug:directGrant({granular_scopes})});await assert.rejects(f.connect(),/facebook_(?:no_pages_returned|granted_page_unverified)/);assert.equal((await f.source.status()).connected,false);assert.ok(!f.calls.some(c=>c.path===pageId||c.path==='999999'));
 }
 const f=fixture({pages:[],tokenDebug:directGrant({granular_scopes:[{scope:'pages_show_list',target_ids:[pageId]},{scope:'read_insights'}]})});await f.connect();assert.equal((await f.source.status()).connected,true,'an absent list adds no restriction but cannot supply a target itself');
});
test('lossless numeric granular IDs normalize before intersecting with the same string Page ID',async()=>{
 const granular_scopes=FACEBOOK_SCOPES.map((scope,i)=>({scope,target_ids:i%2?[pageId]:[Number(pageId)]}));
 const f=fixture({pages:[],tokenDebug:directGrant({granular_scopes})});await f.connect();assert.deepEqual((await f.source.status()).page,{id:pageId,name:'Grill Sergeant'});assert.equal(f.calls.filter(c=>c.path===pageId).length,1);
});
test('direct Page token substitution and missing tokens fail without an analytics read',async()=>{
 for(const directPage of [{id:'999999',access_token:pageToken},{id:pageId,access_token:''},{id:pageId,access_token:'short'}]){
  const f=fixture({pages:[],tokenDebug:directGrant(),directPage});await assert.rejects(f.connect(),/facebook_page_token_required/);assert.ok(!f.calls.some(c=>c.path.endsWith('/insights')));assert.equal((await f.source.status()).connected,false);
 }
 const f=fixture({pages:[],tokenDebug:directGrant()});f.setMode('wrong_page');await assert.rejects(f.connect(),/facebook_wrong_page/);assert.ok(!f.calls.some(c=>c.path.endsWith('/insights')));
});
test('empty, wrong-Page, malformed or invalid authorization analytics cannot bind; callback stays consumed',async()=>{
 const row={id:pageId+'/insights/page_media_view/day',name:'page_media_view',period:'day',values:[{value:0,end_time:'2026-12-15T00:00:00Z'}]};
 for(const authorizationInsights of [{data:[]},{data:[{...row,id:'999999/insights/page_media_view/day'}]},{data:[{...row,name:'page_impressions_unique'}]},{data:[{...row,period:'lifetime'}]},{data:[{...row,values:[]}]},{data:[{...row,values:[{value:null,end_time:'2026-12-15T00:00:00Z'}]}]},{data:[{...row,values:[{value:1,end_time:'invalid'}]}]}]){
  const f=fixture({pages:[],tokenDebug:directGrant(),authorizationInsights}),b=await f.source.begin();await assert.rejects(f.source.finish({state:b.state,cookie:b.state,code:'isolated-code'}),/facebook_analytics_proof_unverified/);const before=f.calls.length;
  await assert.rejects(f.source.finish({state:b.state,cookie:b.state,code:'isolated-code'}),/facebook_oauth_state_invalid/);assert.equal(f.calls.length,before);assert.equal((await f.source.status()).connected,false);assert.deepEqual((await f.store.read()).metricSnapshots,[]);
 }
});
test('an explicit rejected Page task cannot trigger the direct-capability fallback',async()=>{
 const f=fixture({pages:[{id:pageId,name:'Grill Sergeant',tasks:['ADVERTISE'],access_token:pageToken}],tokenDebug:directGrant()});await assert.rejects(f.connect(),/facebook_analyze_page_required/);assert.ok(!f.calls.some(c=>c.path==='debug_token'||c.path===pageId));
});
test('actual collection persists metrics; second and third consecutive readings produce correct grid and survive a source restart',async()=>{
 const f=fixture();await f.connect();let result=await f.source.collect();assert.equal(result.status,'success');assert.equal(result.insertedSnapshots,4);
 f.advance();f.setViews(150);result=await f.source.collect();f.advance();f.setViews(250);await f.source.collect();
 const s=await f.store.read(),grid=performanceGrid(s,f.now());assert.equal(grid.rows.length,1);const row=grid.rows[0];assert.equal(row.qty,250);assert.equal(row.gain,100);assert.equal(row.vpm,20);assert.equal(row.priorVpm,10);assert.equal(row.vpmDeltaPercent,100);assert.equal(row.direction,'up');assert.equal(s.metricSnapshots.filter(x=>x.metricName==='watch_time_seconds')[0].metricValue,10);assert.equal(s.metricSnapshots[0].providerReportingTimestampUtc,null);
 f.restart();assert.equal((await f.source.status()).connected,true);assert.equal((await f.store.read()).metricSnapshots.length,12);assert.equal(s.publications[0].nativePublicationId,videoId);assert.equal(s.publications[0].platformAccountId,pageId);
});
test('two independent service stores share a durable source claim before any provider work',async()=>{
 const adapter=casAdapter(),f=fixture({adapter});await f.connect();const writes=adapter.writes();let release,entered;const gate=new Promise(r=>release=r),begun=new Promise(r=>entered=r);let identities=0;
 f.setDirectTransport(async({path})=>{if(path==='me'){identities++;entered();await gate;}});
 const a=f.source.collect(),b=f.peer().collect();await begun;const loser=await Promise.race([a,b]);assert.equal(loser.status,'skipped_checkpoint');assert.equal(loser.errorCategory,'facebook_collection_in_progress');assert.equal(loser.requestCount,0);assert.equal(identities,1);
 const claimed=await f.store.read();assert.ok(claimed.checkpoints.facebook_graph.collectionLease.id);release();const results=await Promise.all([a,b]);assert.equal(results.filter(r=>r.status==='success').length,1);const saved=await f.store.read();assert.equal(saved.collectionRuns.length,1);assert.equal(saved.metricSnapshots.length,4);assert.ok(!saved.checkpoints.facebook_graph.collectionLease);assert.equal(adapter.writes()-writes,2,'claim plus atomic completion retains the existing two durable writes');
});
test('an expired collector cannot write observations or clear a newer completed claim',async()=>{
 const f=fixture({adapter:casAdapter()});await f.connect();let release,entered,block=true;const gate=new Promise(r=>release=r),begun=new Promise(r=>entered=r);
 f.setDirectTransport(async({path})=>{if(path==='me'&&block){block=false;entered();await gate;}});const old=f.source.collect();await begun;f.advance(300001);f.setViews(250);const current=await f.peer().collect();assert.equal(current.status,'success');const before=await f.store.read();release();const lost=await old;assert.equal(lost.errorCategory,'facebook_collection_superseded');assert.equal(lost.insertedSnapshots,0);assert.ok(lost.requestCount>0);assert.deepEqual(await f.store.read(),before);
});
test('an unverified persisted claim performs no provider call and is not retried while live',async()=>{
 const base=casAdapter(),adapter={read:()=>base.read(),write:async(s,r)=>{const receipt=await base.write(s,r);return s.checkpoints.facebook_graph?.collectionLease?{...receipt,persisted:false}:receipt;}};
 const f=fixture({adapter});await f.connect();const before=f.transports.length;await assert.rejects(f.source.collect(),/facebook_collection_claim_unverified/);assert.equal(f.transports.length,before);const retry=await f.peer().collect();assert.equal(retry.errorCategory,'facebook_collection_in_progress');assert.equal(f.transports.length,before);
});
test('a completion CAS retry recomputes discoveries and publishes one actual result with observations',async()=>{
 const base=casAdapter();let interfere=true;const adapter={read:()=>base.read(),write:async(s,r)=>{if(interfere&&s.metricSnapshots.length){interfere=false;const current=await base.read();upsertPublication(current.state,{publicationId:'other_metadata_writer',platform:'facebook',platformAccountId:pageId,nativePublicationId:videoId,publicationTitle:'Other metadata'});await base.write(current.state,current.rev);}return base.write(s,r);}};
 const f=fixture({adapter});await f.connect();const result=await f.source.collect(),saved=await f.store.read();assert.equal(result.status,'success');assert.equal(result.discoveredPubs,0);assert.equal(result.insertedSnapshots,4);assert.equal(saved.publications.length,1);assert.equal(saved.metricSnapshots.length,4);assert.equal(saved.checkpoints.facebook_graph.lastResult.discoveredPubs,0);assert.equal(saved.collectionRuns.length,1);assert.equal(saved.collectionRuns[0].insertedSnapshots,4);
});
test('malformed or changed claim readback never admits provider requests',async()=>{
 for(const corrupt of [l=>{l.expiresAtUtc='not-a-date';},l=>{delete l.expiresAtUtc;},l=>{l.startedAtUtc='2026-12-15T19:59:00Z';},l=>{l.id='a'.repeat(32);}]){
  const base=casAdapter(),adapter={read:()=>base.read(),write:async(s,r)=>{const changed=structuredClone(s);if(changed.checkpoints.facebook_graph?.collectionLease)corrupt(changed.checkpoints.facebook_graph.collectionLease);return base.write(changed,r);}},f=fixture({adapter});await f.connect();const before=f.transports.length;await assert.rejects(f.source.collect(),/facebook_collection_claim_unverified/);assert.equal(f.transports.length,before);assert.equal((await f.store.read()).metricSnapshots.length,0);
 }
});
test('an existing malformed lease is held instead of treated as expired',async()=>{
 const state=emptyState();state.checkpoints.facebook_graph={collectionLease:{id:'b'.repeat(32),startedAtUtc:'2026-12-15T19:59:00Z',expiresAtUtc:'not-a-date'}};const f=fixture({state});await f.connect();const before=f.transports.length;await assert.rejects(f.source.collect(),/facebook_collection_claim_invalid/);assert.equal(f.transports.length,before);assert.equal((await f.store.read()).checkpoints.facebook_graph.collectionLease.expiresAtUtc,'not-a-date');
});
test('malformed expiry during collection fences all completion fields without clearing the hold',async()=>{
 const f=fixture({adapter:casAdapter()});await f.connect();let changed=false;f.setDirectTransport(async({path})=>{if(path==='me'&&!changed){changed=true;await f.store.update(s=>{s.checkpoints.facebook_graph.collectionLease.expiresAtUtc='not-a-date';});}});const r=await f.source.collect(),saved=await f.store.read();assert.equal(r.errorCategory,'facebook_collection_superseded');assert.equal(saved.metricSnapshots.length,0);assert.equal(saved.collectionRuns.length,0);assert.equal(saved.checkpoints.facebook_graph.lastResult,undefined);assert.equal(saved.checkpoints.facebook_graph.collectionLease.expiresAtUtc,'not-a-date');assert.ok(Number.isFinite(Date.parse(r.nextEligibleUtc)));
});
test('cached owned-video polls retain duration and the real ownership check expires after24hours',async()=>{
 const f=fixture({durationSeconds:19});await f.connect();await f.source.collect();
 let state=await f.store.read();const original=state.publications[0].facebookOwnershipVerifiedAtUtc;
 for(const elapsed of [300000,23*3600000]){f.advance(elapsed);await f.source.collect();state=await f.store.read();assert.equal(state.publications[0].durationSeconds,19);assert.equal(state.publications[0].facebookOwnershipVerifiedAtUtc,original);}
 assert.equal(f.calls.filter(c=>c.path===videoId).length,1);
 f.advance(2*3600000);await f.source.collect();state=await f.store.read();assert.equal(state.publications[0].durationSeconds,19);assert.notEqual(state.publications[0].facebookOwnershipVerifiedAtUtc,original);assert.equal(f.calls.filter(c=>c.path===videoId).length,2);
});
test('actual scheduler saves consecutive five-minute readings despite500ms provider time and variable storage reads',async t=>{
 const f=fixture();await f.connect();f.setRequestLatency(100);
 const originalRead=f.store.read.bind(f.store);let reads=0;
 t.mock.method(f.store,'read',async()=>{f.advance([900,700,600,12,31,9,1][reads++]??1);return originalRead();});
 const timers=timerFixture(t,f),scheduler=createPerformanceScheduler({store:f.store,facebookSource:f.source,env:{},clock:()=>Date.parse(f.now())});t.after(()=>scheduler.stop());
 await scheduler.start();await nextTurn();assert.equal(timers.pending.size,1);const firstRun=(await originalRead()).collectionRuns.find(r=>r.source===FACEBOOK_REEL_SOURCE);
 assert.equal(Date.parse(firstRun.completionTimestampUtc)-Date.parse(firstRun.executionTimestampUtc),1800,'source read700ms, durable claim readback600ms and five provider responses100ms each; cadence still starts with collection');
 f.setViews(150);await timers.fire();f.setViews(200);await timers.fire();
 const saved=await originalRead(),runs=saved.collectionRuns.filter(r=>r.source===FACEBOOK_REEL_SOURCE),views=saved.metricSnapshots.filter(r=>r.metricName==='views');
 assert.deepEqual(views.map(r=>r.metricValue),[100,150,200]);assert.deepEqual(runs.map(r=>r.resultStatus),['success','success','success']);assert.equal(timers.pending.size,1);
 for(let i=1;i<runs.length;i++){const interval=Date.parse(runs[i].executionTimestampUtc)-Date.parse(runs[i-1].executionTimestampUtc);assert.ok(interval>=300000&&interval<301000,'consecutive collections stay about5minutes apart, not10: '+interval);}
});

test('all 104 paginated Reels refresh together twice with five-minute baselines and honest batch quota counts',async()=>{
 const ids=Array.from({length:104},(_,i)=>String(200000+i)),f=fixture({videoIds:ids});await f.connect();const start=f.transports.length;
 const first=await f.source.collect();assert.equal(first.status,'success');assert.equal(first.discoveredPubs,104);assert.equal(first.insertedSnapshots,416);assert.equal(first.requestCount,213);assert.equal(first.transportRequestCount,11);assert.equal(f.transports.length-start,11);
 assert.deepEqual(f.batches.map(b=>b.length),[50,50,50,50,4,4]);
 f.advance();f.setViews(150);const second=await f.source.collect();assert.equal(second.status,'success');assert.equal(second.insertedSnapshots,416);assert.equal(second.requestCount,109);assert.equal(second.transportRequestCount,8);
 assert.deepEqual(f.batches.slice(6).map(b=>b.length),[50,50,4],'fresh ownership proof avoids another metadata read');
 const s=await f.store.read(),grid=performanceGrid(s,f.now(),'facebook');assert.equal(grid.rows.length,104);assert.equal(grid.totals.qty,15600);assert.equal(grid.totals.gain,5200);assert.equal(grid.totals.vpm,1040);
 assert.deepEqual(s.publications.map(p=>p.nativePublicationId).sort(),ids);assert.ok(grid.rows.every(r=>r.qty===150&&r.gain===50&&r.vpm===10&&!r.stale&&Date.parse(r.observedAtUtc)-Date.parse(r.baselineAtUtc)===300000));
 const probes=f.calls.filter(c=>c.path.endsWith('/video_insights'));assert.equal(probes.length,208);assert.equal(new Set(probes.slice(104).map(c=>c.path)).size,104);
 assert.deepEqual(s.collectionRuns.map(r=>[r.requestCount,r.transportRequestCount,r.forced]),[[213,11,false],[109,8,false]]);
});

test('partial 104-Reel batches resume the first unfinished video after restart and preserve every saved sibling',async t=>{
 const ids=Array.from({length:104},(_,i)=>String(200000+i)),f=fixture({videoIds:ids,cycleBudgetMs:7000});await f.connect();f.setRequestLatency(1000);
 t.mock.method(Date,'now',()=>Date.parse(f.now()));
 const first=await f.source.collect();assert.equal(first.status,'partial');assert.equal(first.budgetLimited,true);assert.equal(first.insertedSnapshots,200);assert.equal((await f.store.read()).checkpoints.facebook_graph.videoOffset,50);
 f.advance();f.restart();const second=await f.source.collect();assert.equal(second.status,'partial');assert.equal(second.budgetLimited,true);assert.equal(second.insertedSnapshots,200);
 let s=await f.store.read();assert.deepEqual(s.publications.map(p=>p.nativePublicationId).sort(),ids.slice(0,100));assert.equal(s.checkpoints.facebook_graph.videoOffset,100);
 f.advance();f.restart();await f.source.collect();s=await f.store.read();assert.deepEqual(s.publications.map(p=>p.nativePublicationId).sort(),ids);assert.equal(s.checkpoints.facebook_graph.videoOffset,46);
 assert.equal(s.metricSnapshots.length,600);assert.equal(s.collectionRuns.length,3);
});
test('104 Reels fit the unchanged 45-second budget with one-second transport latency and no overlapping batches',async t=>{
 const f=fixture({videoIds:Array.from({length:104},(_,i)=>String(200000+i))});await f.connect();f.setRequestLatency(1000);t.mock.method(Date,'now',()=>Date.parse(f.now()));
 let active=0,maximum=0;f.setBatchTransport(async()=>{maximum=Math.max(maximum,++active);await nextTurn();active--;});
 const started=Date.parse(f.now()),result=await f.source.collect();assert.equal(result.status,'success');assert.equal(result.insertedSnapshots,416);assert.equal(result.transportRequestCount,11);assert.equal(Date.parse(f.now())-started,11000);assert.equal(maximum,1);assert.equal(result.budgetLimited,false);
});
test('metadata batches reject foreign, mismatched, missing and malformed ownership before any insights for those IDs',async()=>{
 const ids=Array.from({length:104},(_,i)=>String(200000+i)),f=fixture({videoIds:ids});await f.connect();
 f.setBatchItem((reply,{url})=>{
  if(url.pathname.endsWith('/video_insights'))return reply;
  const id=url.pathname.split('/').at(-1);
  if(id===ids[49])return {...reply,body:JSON.stringify({id,from:{id:'999999'}})};
  if(id===ids[50])return {...reply,body:JSON.stringify({id:ids[49],from:{id:pageId}})};
  if(id===ids[51])return null;
  if(id===ids[52])return {...reply,body:'malformed provider text '+pageToken};
  return reply;
 });
 const result=await f.source.collect();assert.equal(result.status,'partial');assert.equal(result.discoveredPubs,100);assert.equal(result.held.length,4);
 for(const id of ids){const metadata=f.calls.findIndex(c=>c.path===id),insights=f.calls.findIndex(c=>c.path===id+'/video_insights');if(ids.slice(49,53).includes(id))assert.equal(insights,-1);else assert.ok(metadata>=0&&insights>metadata);}
 const s=await f.store.read();assert.equal(s.metricSnapshots.length,400);assert.deepEqual(s.publications.map(p=>p.nativePublicationId).sort(),ids.filter((_,i)=>i<49||i>52));assert.ok(!JSON.stringify({s,result}).includes(pageToken));
});
test('positional null and malformed insights stay unknown while successful siblings keep their exact IDs and observed zero',async()=>{
 const ids=Array.from({length:8},(_,i)=>String(200000+i)),f=fixture({videoIds:ids});await f.connect();
 f.setBatchItem((reply,{url,index})=>{
  if(!url.pathname.endsWith('/video_insights'))return reply;
  if(index===0||index===5)return {...reply,body:JSON.stringify({data:[{name:'fb_reels_total_plays',period:'lifetime',values:[{value:index===0?17:0}]}]})};
  return [null,null,{...reply,body:'bad JSON '+pageToken},{code:500,body:JSON.stringify({error:{code:2,message:userToken}})},{...reply,body:'{"data":[]}'},null,{code:'200',body:reply.body},{...reply,body:'[]'}][index];
 });
 const result=await f.source.collect(),s=await f.store.read();assert.equal(result.status,'partial');assert.equal(result.insertedSnapshots,2);assert.equal(result.held.length,6);
 assert.deepEqual(s.publications.map(p=>p.nativePublicationId),[ids[0],ids[5]]);assert.deepEqual(s.metricSnapshots.map(v=>v.metricValue),[17,0]);assert.equal(s.checkpoints.facebook_graph.videoOffset,0);
 for(const value of [pageToken,userToken,'bad JSON'])assert.ok(!JSON.stringify({result,s,status:await f.source.status()}).includes(value));
});
test('per-item rate, auth and permission failures preserve successful siblings and keep restart/manual backoff',async()=>{
 for(const [status,code,expected,error]of [[429,4,'rate_limited','facebook_rate_limited'],[401,190,'auth_expired','facebook_authorization_required'],[403,200,'error','facebook_permission_required']]){
  const ids=['200000','200001','200002'],f=fixture({videoIds:ids});await f.connect();await f.source.collect();f.advance();f.setViews(150);
  f.setBatchItem((reply,{url})=>url.pathname==='/v27.0/'+ids[1]+'/video_insights'?{code:status,headers:[{name:'Retry-After',value:'900'}],body:JSON.stringify({error:{code,message:'untrusted '+pageToken+' '+secret}})}:reply);
  const result=await f.source.collect(),s=await f.store.read();assert.equal(result.status,expected);assert.equal(result.errorCategory,error);assert.equal(result.insertedSnapshots,8);assert.equal(s.metricSnapshots.length,20);assert.equal(s.checkpoints.facebook_graph.failures,1);
  const latest=performanceGrid(s,f.now(),'facebook').rows;assert.deepEqual(ids.map(id=>latest.find(r=>r.nativePublicationId===id)?.qty??s.metricSnapshots.filter(v=>v.publicationId.endsWith(id)&&v.metricName==='views').at(-1)?.metricValue),[150,100,150]);
  assert.equal(Date.parse(result.nextEligibleUtc)-Date.parse(f.now()),status===429?900000:600000);
  const transports=f.transports.length;f.advance(61000);f.restart();assert.equal((await f.source.collect({force:true})).status,'skipped_checkpoint');assert.equal(f.transports.length,transports);
  for(const value of [pageToken,secret,'untrusted'])assert.ok(!JSON.stringify({result,s,status:await f.source.status()}).includes(value));
 }
});
test('explicit per-item rate/auth/permission statuses survive malformed bodies and untrusted retry headers',async()=>{
 for(const [status,body,error]of [[429,'bad provider JSON '+pageToken,'facebook_rate_limited'],[401,undefined,'facebook_authorization_required'],[403,'[]','facebook_permission_required'],[429,JSON.stringify({error:{code:{toString:pageToken}}}),'facebook_rate_limited'],[200,'{"error":{"code":190}}','facebook_authorization_required']]){
  const ids=['200000','200001'],f=fixture({videoIds:ids});await f.connect();
  f.setBatchItem((reply,{url})=>url.pathname==='/v27.0/'+ids[1]+'/video_insights'?{code:status,body,headers:[{name:'retry-after',value:{toString:pageToken,valueOf:pageToken}}]}:reply);
  const result=await f.source.collect(),s=await f.store.read();assert.equal(result.errorCategory,error);assert.equal(result.insertedSnapshots,4);assert.equal(s.metricSnapshots.length,4);assert.equal(s.publications[0].nativePublicationId,ids[0]);assert.ok(s.checkpoints.facebook_graph.failures>0);assert.equal(Date.parse(result.nextEligibleUtc)-Date.parse(f.now()),600000);assert.ok(!JSON.stringify({s,result}).includes(pageToken));
 }
});
test('definite direct or batch provider errors arriving at the45-second boundary retain their complete backoff',async t=>{
 for(const transport of ['direct','batch'])for(const [status,code,error]of [[429,4,'facebook_rate_limited'],[401,190,'facebook_authorization_required'],[403,200,'facebook_permission_required']]){
  const f=fixture();await f.connect();t.mock.method(Date,'now',()=>Date.parse(f.now()));
  const response=()=>{f.advance(45000);return Response.json({error:{code,message:pageToken}},{status,headers:{'retry-after':'900'}});};
  if(transport==='batch')f.setBatchTransport(response);else f.setDirectTransport(({path})=>path===pageId+'/published_posts'?response():undefined);
  const result=await f.source.collect(),s=await f.store.read();assert.equal(result.errorCategory,error);assert.equal(result.insertedSnapshots,0);assert.equal(s.metricSnapshots.length,0);assert.equal(Date.parse(result.nextEligibleUtc)-Date.parse(f.now()),status===429?900000:600000);assert.equal(s.checkpoints.facebook_graph.failures,1);assert.notEqual(result.errorCategory,'facebook_cycle_budget');assert.ok(!JSON.stringify({s,result}).includes(pageToken));
 }
});
test('declared, streamed or failed batch bodies cannot erase explicit rate/auth/permission status',async()=>{
 for(const kind of ['declared','streamed','failed'])for(const [status,error]of [[429,'facebook_rate_limited'],[401,'facebook_authorization_required'],[403,'facebook_permission_required']]){
  const f=fixture();await f.connect();f.setBatchTransport(()=>{
   const headers={'retry-after':'900',...(kind==='declared'?{'content-length':'1048577'}:{})};
   const body=kind==='failed'?new ReadableStream({start(controller){controller.error(Error('private body failure '+pageToken));}}):kind==='streamed'?'x'.repeat(1048577):'{}';
   return new Response(body,{status,headers});
  });
  const result=await f.source.collect(),s=await f.store.read();assert.equal(result.errorCategory,error);assert.equal(result.insertedSnapshots,0);assert.equal(s.metricSnapshots.length,0);assert.equal(Date.parse(result.nextEligibleUtc)-Date.parse(f.now()),status===429?900000:600000);assert.ok(!JSON.stringify({s,result}).includes(pageToken));
 }
});
test('malformed metadata identities and captions cannot discard successful earlier batches or enter insights unchecked',async()=>{
 const ids=Array.from({length:104},(_,i)=>String(200000+i)),f=fixture({videoIds:ids});await f.connect();
 f.setBatchItem((reply,{url})=>{
  if(url.pathname.endsWith('/video_insights'))return reply;
  const id=url.pathname.split('/').at(-1),data=JSON.parse(reply.body);
  if(id===ids[50])data.id={toString:null};
  if(id===ids[51])data.from.id={toString:pageToken};
  if(id===ids[52]){data.title={toString:null};data.description={toString:pageToken};}
  return {...reply,body:JSON.stringify(data)};
 });
 const result=await f.source.collect(),s=await f.store.read();assert.equal(result.status,'partial');assert.equal(result.insertedSnapshots,408);assert.equal(s.publications.length,102);assert.equal(result.held.length,2);
 for(const id of ids.slice(50,52))assert.ok(!f.calls.some(c=>c.path===id+'/video_insights'));
 assert.ok(ids.slice(0,50).every(id=>s.publications.some(p=>p.nativePublicationId===id)));assert.equal(s.publications.find(p=>p.nativePublicationId===ids[52]).publicationTitle,'Coach, keep going');assert.ok(!JSON.stringify({s,result}).includes(pageToken));
});
test('a metadata rate limit stops before insights or another batch and saves the first unfinished offset',async()=>{
 const ids=Array.from({length:104},(_,i)=>String(200000+i)),f=fixture({videoIds:ids});await f.connect();
 f.setBatchItem((reply,{index})=>index===0?{code:429,body:JSON.stringify({error:{code:4,message:pageToken}})}:reply);
 const result=await f.source.collect(),s=await f.store.read();assert.equal(result.status,'rate_limited');assert.equal(result.insertedSnapshots,0);assert.equal(f.batches.length,1);assert.equal(s.checkpoints.facebook_graph.videoOffset,1);assert.equal(f.calls.filter(c=>c.path.endsWith('/video_insights')).length,0);
});
test('only code100 items use the fixed primary-metric fallback, with positional results preserved',async()=>{
 const ids=['200000','200001','200002','200003'],f=fixture({videoIds:ids});await f.connect();
 f.setBatchItem((reply,{url})=>url.pathname.endsWith('/video_insights')&&url.searchParams.get('metric').includes(',')&&[ids[1],ids[3]].some(id=>url.pathname.includes('/'+id+'/'))?{code:400,body:'{"error":{"code":100}}'}:reply);
 const result=await f.source.collect();assert.equal(result.status,'success');assert.equal(result.insertedSnapshots,16);assert.equal(result.requestCount,13);assert.equal(result.transportRequestCount,6);
 const fallback=f.batches.at(-1);assert.deepEqual(fallback.map(op=>op.relative_url.split('/')[0]),[ids[1],ids[3]]);assert.ok(fallback.every(op=>new URL(op.relative_url,'https://graph.facebook.com/').searchParams.get('metric')==='fb_reels_total_plays'));
});
test('a budget ending before fallback cannot advance past its unfinished earlier item or lose later successful siblings',async t=>{
 const ids=Array.from({length:50},(_,i)=>String(200000+i)),f=fixture({videoIds:ids,cycleBudgetMs:5000});await f.connect();f.setRequestLatency(1000);t.mock.method(Date,'now',()=>Date.parse(f.now()));
 f.setBatchItem((reply,{url})=>url.pathname==='/v27.0/'+ids[1]+'/video_insights'?{code:400,body:'{"error":{"code":100}}'}:reply);
 const first=await f.source.collect(),s=await f.store.read();assert.equal(first.status,'partial');assert.equal(first.budgetLimited,true);assert.equal(first.insertedSnapshots,196);assert.equal(s.checkpoints.facebook_graph.videoOffset,1);assert.equal(s.publications.length,49);
 f.advance();f.setBatchItem(null);f.restart();const second=await f.source.collect();assert.equal(second.status,'success');assert.equal(second.insertedSnapshots,200);const saved=await f.store.read();assert.equal(saved.publications.length,50);assert.equal(saved.metricSnapshots.length,396);assert.equal(f.batches.at(-1)[0].relative_url.split('/')[0],ids[1]);
});
test('malformed envelopes and either declared or streamed bodies over1MiB retain history without raw provider text',async()=>{
 for(const [response,error]of [[()=>Response.json([]),'facebook_response_invalid'],[()=>Response.json({data:[]}),'facebook_response_invalid'],[()=>new Response('not JSON '+pageToken),'facebook_response_invalid'],[()=>new Response('{}',{headers:{'content-length':'1048577'}}),'facebook_response_too_large'],[()=>new Response('x'.repeat(1048577)),'facebook_response_too_large']]){
  const f=fixture();await f.connect();await f.source.collect();f.advance();f.setViews(150);f.setBatchTransport(response);
  const result=await f.source.collect(),s=await f.store.read();assert.equal(result.status,'no_observations');assert.equal(result.insertedSnapshots,0);assert.equal(result.held[0].error,error);assert.equal(s.metricSnapshots.length,4);assert.equal(performanceGrid(s,f.now(),'facebook').rows[0].qty,100);assert.ok(!JSON.stringify({result,s}).includes(pageToken));
 }
});
test('batch transport aborts use the15-second or remaining-cycle bound and redact thrown provider details',async t=>{
 const captured=[],timeouts=AbortSignal.timeout.bind(AbortSignal);
 t.mock.method(AbortSignal,'timeout',delay=>{captured.push(delay);return timeouts(delay);});
 for(const budget of [45000,1200]){
  const f=fixture({cycleBudgetMs:budget});await f.connect();captured.length=0;
  f.setBatchTransport(async({signal})=>{assert.ok(signal instanceof AbortSignal);throw Error('provider timeout '+pageToken);});
  const result=await f.source.collect();assert.equal(result.status,'no_observations');assert.equal(result.held[0].error,'facebook_network_unavailable');assert.equal(result.insertedSnapshots,0);assert.ok(captured.every(delay=>delay>0&&delay<=Math.min(budget,15000)));assert.equal(captured.length,4);assert.ok(!JSON.stringify({result,state:await f.store.read()}).includes(pageToken));
 }
});
test('a 301-row saved catalog uses the300 selection ceiling, honestly marks the limit and rotates across restart',async()=>{
 const ids=Array.from({length:301},(_,i)=>String(200000+i)),state=emptyState();
 for(const id of ids){const pub=upsertPublication(state,{publicationId:'saved_'+id,platform:'facebook',platformAccountId:pageId,nativePublicationId:id,publicationTitle:'Saved '+id});pub.facebookOwnershipVerifiedAtUtc='2026-12-15T19:59:00Z';}
 const f=fixture({state,videoIds:ids});await f.connect();const first=await f.source.collect(),saved=await f.store.read();assert.equal(first.status,'partial');assert.equal(first.inventoryLimited,true);assert.equal(first.insertedSnapshots,1200);assert.equal(saved.publications.length,301);assert.equal(saved.checkpoints.facebook_graph.videoOffset,300);assert.equal(saved.checkpoints.facebook_graph.discoveryAfter,'150');assert.equal(f.calls.filter(c=>ids.includes(c.path)).length,0);
 f.advance();f.restart();const second=await f.source.collect(),s=await f.store.read();assert.equal(second.status,'partial');assert.equal(second.insertedSnapshots,1200);assert.equal(s.publications.length,301);assert.equal(s.metricSnapshots.length,2400);assert.equal(s.checkpoints.facebook_graph.videoOffset,299);assert.equal(s.metricSnapshots.filter(x=>x.metricName==='views'&&x.publicationId==='saved_'+ids[300]).length,1);assert.match(second.coverage,/completeness is not established/);
});
test('invalid or future cached ownership never bypasses a fresh metadata check',async()=>{
 for(const proof of ['not-a-date','2027-12-15T19:59:00Z']){
  const f=fixture();await f.connect();await f.source.collect();await f.store.update(s=>{s.publications[0].facebookOwnershipVerifiedAtUtc=proof;});f.advance();f.setMode('foreign_video');const requests=f.calls.filter(c=>c.path.endsWith('/video_insights')).length;
  const result=await f.source.collect();assert.equal(result.status,'no_observations');assert.equal(result.held[0].error,'facebook_video_not_owned_by_selected_page');assert.equal(f.calls.filter(c=>c.path.endsWith('/video_insights')).length,requests);assert.equal((await f.store.read()).metricSnapshots.length,4);
 }
});
test('only a boolean true can force collection and every durable run records the actual mode',async()=>{
 const f=fixture();await f.connect();await f.source.collect();f.advance(61000);const requests=f.transports.length;
 for(const force of [false,'true','false',1,{}])assert.equal((await f.source.collect({force})).status,'skipped_checkpoint');assert.equal(f.transports.length,requests);
 assert.equal((await f.source.collect({force:true})).forced,true);assert.deepEqual((await f.store.read()).collectionRuns.map(r=>r.forced),[false,true]);
});
test('negative or very large saved rotation offsets normalize before selecting any video',async()=>{
 const ids=['200000','200001','200002'],f=fixture({videoIds:ids});await f.connect();await f.source.collect();
 for(const [saved,expected]of [[-1,0],[Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER%ids.length]]){
  await f.store.update(s=>{s.checkpoints.facebook_graph.videoOffset=saved;});f.advance();f.restart();const result=await f.source.collect();assert.equal(result.status,'success');assert.equal((await f.store.read()).checkpoints.facebook_graph.videoOffset,expected);assert.equal(f.batches.at(-1)[0].relative_url.split('/')[0],ids[expected]);
 }
});
test('adaptive scheduler retains provider backoff, manual minimum and pause/stop/start single-flight guards',async t=>{
 const f=fixture();await f.connect();f.setRequestLatency(100);
 const timers=timerFixture(t,f),scheduler=createPerformanceScheduler({store:f.store,facebookSource:f.source,env:{},clock:()=>Date.parse(f.now())});t.after(()=>scheduler.stop());
 const initial=scheduler.start();assert.equal(scheduler.start(),undefined);await scheduler.tick();await initial;await nextTurn();assert.equal(timers.pending.size,1);
 let before=f.calls.length;assert.equal((await f.source.collect({force:true})).status,'skipped_checkpoint');assert.equal(f.calls.length,before);
 f.setMode('rate_limited');await timers.fire();const retry=Date.parse((await f.store.read()).checkpoints.facebook_graph.nextEligibleUtc);before=f.calls.length;
 f.advance(61000);assert.equal((await f.source.collect({force:true})).status,'skipped_checkpoint');assert.equal(f.calls.length,before);
 while(timers.next().at<retry){await timers.fire();assert.equal(f.calls.length,before,'backoff ticks cannot call Facebook early');}
 f.setMode('');f.setViews(175);await timers.fire();assert.ok(f.calls.length>before);assert.equal((await f.store.read()).metricSnapshots.filter(r=>r.metricName==='views').at(-1).metricValue,175);
 await f.store.update(s=>{s.settings.autoCollect=false;});before=f.calls.length;await timers.fire();assert.equal(f.calls.length,before);assert.equal(timers.pending.size,1);
 scheduler.stop();assert.equal(timers.pending.size,0);await scheduler.start();assert.equal(f.calls.length,before);assert.equal(timers.pending.size,1);
 await f.store.update(s=>{s.settings.autoCollect=true;});f.setViews(225);await timers.fire();assert.equal((await f.store.read()).metricSnapshots.filter(r=>r.metricName==='views').at(-1).metricValue,225);
});
test('stopping during an active scheduler cycle does not rearm its timer',async t=>{
 const f=fixture();await f.connect();const timers=timerFixture(t,f),read=f.store.read.bind(f.store);let release;
 const gate=new Promise(resolve=>{release=resolve;});let first=true;
 t.mock.method(f.store,'read',async()=>{if(first){first=false;await gate;}return read();});
 const scheduler=createPerformanceScheduler({store:f.store,facebookSource:f.source,env:{},clock:()=>Date.parse(f.now())});t.after(()=>scheduler.stop());
 const running=scheduler.start();scheduler.stop();release();await running;await nextTurn();assert.equal(timers.pending.size,0);assert.equal(f.calls.filter(c=>c.path===videoId+'/video_insights').length,1);
});
test('manual and scheduled calls share a single provider collection; successful manual refresh observes minimum1minute and errors retain backoff',async()=>{
 const f=fixture();await f.connect();const a=f.source.collect(),b=f.source.collect({force:true});assert.equal(a,b);await a;
 assert.equal((await f.store.read()).collectionRuns.at(-1).forced,false);
 const requests=f.calls.length;assert.equal((await f.source.collect({force:true})).status,'skipped_checkpoint');assert.equal(f.calls.length,requests);
 f.advance(61000);f.setViews(120);assert.equal((await f.source.collect({force:true})).status,'success');
 assert.equal((await f.store.read()).collectionRuns.at(-1).forced,true);
 f.advance();f.setMode('rate_limited');const error=await f.source.collect();assert.equal(error.status,'rate_limited');assert.ok(!JSON.stringify(error).includes(pageToken));const after=f.calls.length;
 f.advance(60000);assert.equal((await f.source.collect({force:true})).status,'skipped_checkpoint');assert.equal(f.calls.length,after);assert.equal(performanceGrid(await f.store.read(),f.now()).rows[0].qty,120);
});

test('optional evidence rejection cannot prevent consecutive durable Facebook collections',async t=>{
 const f=fixture();await f.connect();let imports=0;const errors=[];
 t.mock.method(console,'error',(...args)=>errors.push(args.join(' ')));
 const timers=timerFixture(t,f),scheduler=createPerformanceScheduler({store:f.store,facebookSource:f.source,evidence:{async readInbox(){imports++;throw Error('isolated import outage');}},env:{},clock:()=>Date.parse(f.now())});t.after(()=>scheduler.stop());
 await scheduler.start();await nextTurn();f.setViews(150);await timers.fire();f.setViews(200);await timers.fire();
 const s=await f.store.read();assert.deepEqual(s.metricSnapshots.filter(x=>x.metricName==='views').map(x=>x.metricValue),[100,150,200]);
 assert.equal(imports,3);assert.equal(timers.pending.size,1);assert.equal(errors.length,3);assert.ok(errors.every(x=>x==='GS Performance optional evidence import unavailable'));
});

test('a pending optional evidence import has one flight and cannot hold the Facebook timer',async t=>{
 const f=fixture();await f.connect();let imports=0,release;const gate=new Promise(resolve=>{release=resolve;});
 const timers=timerFixture(t,f),scheduler=createPerformanceScheduler({store:f.store,facebookSource:f.source,evidence:{async readInbox(){imports++;return gate;}},env:{},clock:()=>Date.parse(f.now())});t.after(()=>{release([]);scheduler.stop();});
 let ready=false;const initial=scheduler.start().then(()=>{ready=true;});await nextTurn();
 if(!ready){release([]);await initial;assert.fail('optional import held the foreground scheduler');}
 f.setViews(150);await timers.fire();f.setViews(200);await timers.fire();
 const s=await f.store.read();assert.deepEqual(s.metricSnapshots.filter(x=>x.metricName==='views').map(x=>x.metricValue),[100,150,200]);assert.equal(imports,1);assert.equal(timers.pending.size,1);
 release([]);await nextTurn();await nextTurn();
});

test('a pending legacy provider cannot hold Facebook cadence or start overlapping optional cycles',async t=>{
 const f=fixture();await f.connect();let checks=0,release;const gate=new Promise(resolve=>{release=resolve;});
 const timers=timerFixture(t,f),scheduler=createPerformanceScheduler({store:f.store,facebookSource:f.source,youtubeAccess:{async status(){checks++;await gate;return {credentialStored:false};}},env:{},clock:()=>Date.parse(f.now())});t.after(()=>{release();scheduler.stop();});
 let ready=false;const initial=scheduler.start().then(()=>{ready=true;});await nextTurn();
 if(!ready){release();await initial;assert.fail('legacy provider held the foreground scheduler');}
 f.setViews(150);await timers.fire();f.setViews(200);await timers.fire();
 const s=await f.store.read();assert.deepEqual(s.metricSnapshots.filter(x=>x.metricName==='views').map(x=>x.metricValue),[100,150,200]);assert.equal(checks,1);assert.equal(timers.pending.size,1);
 release();await nextTurn();await nextTurn();
});
test('missing metrics and foreign shared video remain unknown and never insert fake zeroes',async()=>{
 for(const mode of ['empty','foreign_video']){const state=emptyState();upsertPublication(state,{publicationId:'saved',platform:'facebook',platformAccountId:'prior',nativePublicationId:'unmapped',publicationTitle:'Last saved video'});appendMetricSnapshot(state,{publicationId:'saved',source:'screenshot_ocr',metricName:'views',metricValue:402575,metricScope:'facebook_specific',observationTimestampUtc:'2026-12-15T19:00:00Z'});const f=fixture({state});await f.connect();f.setMode(mode);const result=await f.source.collect();assert.equal(result.status,'no_observations');assert.equal((await f.store.read()).metricSnapshots.length,1);assert.equal(result.insertedSnapshots,0);assert.equal(performanceGrid(await f.store.read(),f.now()).rows[0].qty,402575);}
 const f=fixture();await f.connect();f.setMode('optional_missing');assert.equal((await f.source.collect()).status,'success');assert.equal(performanceGrid(await f.store.read(),f.now()).rows[0].qty,100);
});
test('bounded cycle retains saved history and returns without a multi-minute refresh',async()=>{const f=fixture({cycleBudgetMs:0});await f.connect();const start=Date.now(),r=await f.source.collect();assert.equal(r.errorCategory,'facebook_cycle_budget');assert.ok(Date.now()-start<1000);assert.equal(r.insertedSnapshots,0);});
test('source change keeps history and uses native Reel definition; placeholder rows cannot double-count verified native publications',()=>{
 const s=emptyState();upsertPublication(s,{publicationId:'native',platform:'facebook',platformAccountId:pageId,nativePublicationId:videoId,publicationTitle:'Same title'});upsertPublication(s,{publicationId:'historical',platform:'facebook',platformAccountId:pageId,nativePublicationId:'fb_confession_placeholder',publicationTitle:'Same title'});
 for(const id of ['native','historical'])appendMetricSnapshot(s,{publicationId:id,source:'screenshot_ocr',metricName:'views',metricValue:9000,metricScope:'platform_native',observationTimestampUtc:'2026-12-15T19:00:00Z'});
 appendMetricSnapshot(s,{publicationId:'native',source:FACEBOOK_REEL_SOURCE,metricName:'views',metricValue:100,metricScope:'facebook_specific',observationTimestampUtc:'2026-12-15T20:00:00Z'});s.facebookGraphPageId=pageId;
 const points=scopedViewPoints(s.publications[0],s,'2026-12-15T20:00:00Z');assert.equal(points.points.length,1);assert.equal(points.points[0].metricValue,100);assert.equal(performanceGrid(s,'2026-12-15T20:00:00Z').rows.length,1);assert.equal(widgetSummary(s,'2026-12-15T20:00:00Z').totalCatalogViews,100);assert.equal(s.metricSnapshots.length,3);
});
test('grid preserves combined and unknown rows while all and platform-filtered totals use disjoint accounting',()=>{
 const state=emptyState(),at='2026-12-15T20:10:00Z';
 for(const [id,platform,scope,values]of [['fb','facebook','facebook_specific',[100,115]],['ig','instagram','instagram_specific',[15,20]],['combined','instagram','cross_post_combined',[120,150]],['unverified','instagram','unverified',[900,999]],['unknown','instagram',null,[]]]){
  upsertPublication(state,{publicationId:id,platform,platformAccountId:'fixture',nativePublicationId:id,publicationTitle:id,crosspostGroupId:'same-pair'});
  values.forEach((metricValue,i)=>appendMetricSnapshot(state,{publicationId:id,source:'fixture_'+id,metricName:'views',metricValue,metricScope:scope,observationTimestampUtc:new Date(Date.parse(at)-(1-i)*300000).toISOString()}));
 }
 const original=JSON.stringify(state),all=performanceGrid(state,at),fb=performanceGrid(state,at,'facebook'),ig=performanceGrid(state,at,'instagram');
 assert.equal(all.rows.length,5);assert.equal(all.totals.qty,135);assert.equal(all.totals.gain,20);assert.equal(all.totals.vpm,4);assert.equal(all.totals.growthPercent,100*20/115);assert.equal(all.totals.excludedCount,3);
 assert.equal(fb.totals.qty,115);assert.equal(ig.totals.qty,20);assert.equal(ig.totals.gain,5);assert.equal(ig.totals.vpm,1);assert.equal(ig.rows.length,4);
 for(const grid of [all,fb,ig])assert.equal(grid.totals.qty,widgetSummary(state,at,{platform:grid===fb?'facebook':grid===ig?'instagram':''}).totalCatalogViews);
 assert.equal(all.rows.find(r=>r.publicationId==='combined').qty,150);assert.equal(all.rows.find(r=>r.publicationId==='combined').excludedFromTotals,true);assert.equal(all.rows.find(r=>r.publicationId==='combined').totalsExclusionReason,'combined_meta_requires_disjoint_mapping');
 assert.equal(all.rows.find(r=>r.publicationId==='unknown').qty,null);assert.equal(all.rows.find(r=>r.publicationId==='unknown').totalsExclusionReason,'no_observation');assert.equal(all.rows.find(r=>r.publicationId==='ig').excludedFromTotals,false);assert.equal(JSON.stringify(state),original,'history is unchanged');
 const combinedOnly=performanceGrid({...state,publications:state.publications.filter(p=>p.publicationId==='combined')},at,'instagram');assert.equal(combinedOnly.rows[0].qty,150);assert.equal(combinedOnly.totals.qty,null);assert.equal(combinedOnly.totals.gain,null);assert.equal(combinedOnly.totals.vpm,null);
});
test('grid zero velocity, NEW, deceleration, negative corrections and mixed intervals retain their exact meanings',()=>{
 const state=emptyState();for(const [id,values]of [['new',[10,10,20]],['stopped',[0,10,10]],['correction',[10,20,15]]]){upsertPublication(state,{publicationId:id,platform:'facebook',platformAccountId:pageId,nativePublicationId:id,publicationTitle:id});values.forEach((metricValue,i)=>appendMetricSnapshot(state,{publicationId:id,source:'test',metricName:'views',metricValue,metricScope:'facebook_specific',observationTimestampUtc:new Date(Date.parse('2026-12-15T20:00:00Z')+i*300000).toISOString()}));}
 const grid=performanceGrid(state,'2026-12-15T20:10:00Z'),row=id=>grid.rows.find(x=>x.publicationId===id);assert.equal(row('new').deltaLabel,'↑ NEW');assert.equal(row('stopped').vpmDeltaPercent,-100);assert.equal(row('stopped').direction,'down');assert.equal(row('correction').deltaLabel,'REV');assert.equal(row('correction').direction,'neutral');assert.equal(grid.totals.qty,45);
});
test('real HTTP app connection endpoints enforce owner and native refresh requires an explicit scoped pairing',async()=>{
 const f=fixture();await f.connect();const env={GS_COMMAND_SESSION_KEY:sessionKey};
 const authenticate=req=>req.headers.authorization==='Bearer owner'?{kind:'owner'}:null;
 const extra=createPerformanceExtra({store:f.store,authenticate,evidence:{},facebookSource:f.source,env,now:f.now});
 const route=createPerformanceRoute({store:f.store,authenticate,facebookSource:f.source,env,now:f.now});
 const server=http.createServer(async(req,res)=>{const url=new URL(req.url,'http://localhost');if(await f.source.route(req,res,url))return;if(await extra(req,res,url))return;if(await route(req,res,url))return;res.writeHead(404).end();});await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 const post=async(path,body,token='owner')=>fetch(base+path,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)});
 try{
  assert.equal((await fetch(base+'/api/gs-performance/facebook/status')).status,403);
  const verifier='v'.repeat(43),challenge=createHash('sha256').update(verifier).digest('base64url');
  async function paired(refresh){const pair=await(await post('/api/gs-performance/widget/pair',{challenge,state:'s'.repeat(24),refresh})).json();return(await(await post('/api/gs-performance/widget/exchange',{code:pair.code,verifier},'')).json()).token;}
  const reader=await paired(false);assert.equal((await post('/api/gs-performance/widget/refresh',{},reader)).status,403);
  const refresh=await paired(true);assert.equal((await post('/api/gs-performance/widget/refresh',{},refresh)).status,200);const snapshot=await(await fetch(base+'/api/gs-performance/widget',{headers:{authorization:'Bearer '+refresh}})).json();assert.equal(snapshot.grid.rows[0].qty,100);
  assert.equal((await post('/api/gs-performance/settings',{autoCollect:false},refresh)).status,403);assert.equal((await fetch(base+'/api/gs-performance/facebook/status',{headers:{authorization:'Bearer '+refresh}})).status,403);
 }finally{await new Promise(r=>server.close(r));}
});

test('flat Reel inventory validates native IDs without treating edit time as publication time',()=>{
 const items=facebookReelTargets([{id:'2060364017987114',description:'Before I drop dead, son',updated_time:'2026-12-15T10:00:00Z'},{id:'935514319550964'},{id:'2060364017987114',description:'Updated title'},{id:'https://evil.invalid'},{id:Number.MAX_SAFE_INTEGER+1}]);
 assert.equal(items.length,2);assert.equal(items[0].title,'Updated title');assert.equal(items[0].publishedAtUtc,null);assert.equal(items[1].publicationUrl,'https://www.facebook.com/reel/935514319550964');assert.throws(()=>facebookReelTargets({}),/facebook_reel_inventory_invalid/);
});

test('Reels absent from Page posts are discovered and measured from the native Reel inventory',async()=>{
 const ids=['2060364017987114','935514319550964'],f=fixture({videoIds:[],reelVideoIds:ids});await f.connect();const result=await f.source.collect(),state=await f.store.read();
 assert.equal(result.status,'success');assert.equal(result.reelInventory.discovered,2);assert.deepEqual(state.publications.map(p=>p.nativePublicationId).sort(),ids.sort());assert.ok(state.publications.every(p=>p.facebookOwnershipVerifiedAtUtc));assert.deepEqual(performanceGrid(state,f.now()).rows.map(r=>r.qty),[100,100],'Only actual mocked provider metrics become quantities, not the native tile labels');assert.equal(result.discoveredPubs,2);
});

test('the same native Reel in both inventories is measured and counted once',async()=>{
 const f=fixture({reelVideoIds:[videoId]});await f.connect();const result=await f.source.collect(),state=await f.store.read();assert.equal(state.publications.length,1);assert.equal(result.discoveredPubs,1);assert.equal(f.calls.filter(c=>c.path===videoId+'/video_insights').length,1);assert.equal(performanceGrid(state,f.now()).totals.qty,100);
});

test('combined104 post videos plus3 Reel-only IDs refresh on consecutive five-minute passes without duplicates',async()=>{
 const posts=Array.from({length:104},(_,i)=>String(200000+i)),reels=['2060364017987114','935514319550964','2615928868832965'],f=fixture({videoIds:posts,reelVideoIds:[...reels,posts[0]]});await f.connect();
 const first=await f.source.collect();assert.equal(first.status,'success');assert.equal(first.discoveredPubs,107);assert.equal(first.insertedSnapshots,428);assert.equal(first.requestCount,219);assert.equal(first.transportRequestCount,11);
 f.advance();f.setViews(175);f.restart();const second=await f.source.collect(),s=await f.store.read(),grid=performanceGrid(s,f.now(),'facebook');assert.equal(second.status,'success');assert.equal(second.insertedSnapshots,428);assert.equal(second.requestCount,112);assert.equal(second.transportRequestCount,8);assert.equal(grid.rows.length,107);assert.equal(grid.totals.qty,18725);assert.ok(grid.rows.every(row=>row.qty===175&&row.gain===75&&row.vpm===15));assert.equal(new Set(s.publications.map(p=>p.nativePublicationId)).size,107);assert.ok(s.publications.every(p=>p.facebookOwnershipVerifiedAtUtc));
});

test('inventory-only ID rows retain the known caption, publication date and cached ownership',async()=>{
 const f=fixture({videoIds:[],reelVideoIds:[videoId],reelPages:[{data:[{id:videoId}]}],durationSeconds:19});await f.connect();await f.source.collect();const before=(await f.store.read()).publications[0];
 f.advance();f.setViews(150);const result=await f.source.collect(),after=(await f.store.read()).publications[0];assert.equal(result.status,'success');assert.equal(after.publicationTitle,before.publicationTitle);assert.equal(after.publicationTitle,'Keep going, son');assert.equal(after.publishedAtUtc,before.publishedAtUtc);assert.equal(after.publishedAtUtc,'2026-12-14T18:00:00.000Z');assert.equal(after.durationSeconds,19);assert.equal(after.facebookOwnershipVerifiedAtUtc,before.facebookOwnershipVerifiedAtUtc);assert.equal(f.calls.filter(c=>c.path===videoId).length,1);
});

test('unmeasured Reel IDs survive inventory pagination, a partial batch budget and source restart',async t=>{
 const ids=Array.from({length:160},(_,i)=>String(600000+i)),f=fixture({videoIds:[],reelVideoIds:ids,cycleBudgetMs:7000});await f.connect();f.setRequestLatency(1000);t.mock.method(Date,'now',()=>Date.parse(f.now()));const first=await f.source.collect(),a=await f.store.read();
 assert.equal(first.reelInventory.pages,2);assert.equal(first.reelInventory.more,true);assert.equal(a.checkpoints.facebook_graph.reelsDiscoveryAfter,'100');assert.equal(a.publications.length,100);assert.equal(a.publications.filter(p=>!p.facebookOwnershipVerifiedAtUtc).length,50);assert.equal(a.metricSnapshots.filter(x=>x.metricName==='views').length,50);assert.equal(first.budgetLimited,true);assert.equal(a.checkpoints.facebook_graph.videoOffset,50);
 for(const p of a.publications.filter(p=>!p.facebookOwnershipVerifiedAtUtc))assert.ok(!a.metricSnapshots.some(s=>s.publicationId===p.publicationId),'Registration must not fabricate zero views');
 f.advance();f.setRequestLatency(0);f.restart();const second=await f.source.collect(),b=await f.store.read();assert.equal(second.reelInventory.discovered,60);assert.equal(b.checkpoints.facebook_graph.reelsDiscoveryAfter,null);assert.equal(b.publications.length,160);assert.ok(b.publications.every(p=>p.facebookOwnershipVerifiedAtUtc));assert.equal(new Set(b.metricSnapshots.filter(s=>s.metricName==='views').map(s=>s.publicationId)).size,160);
});

test('unsupported or ungranted Reel inventory keeps existing native Page-post metrics working',async()=>{
 for(const error of [100,200]){const f=fixture({reelError:error});await f.connect();const result=await f.source.collect();assert.equal(result.status,'partial');assert.ok(result.reelInventory.errorCategory);assert.equal(result.inventoryLimited,true);assert.equal(performanceGrid(await f.store.read(),f.now()).totals.qty,100);assert.equal((await f.source.status()).connected,true);assert.ok(!JSON.stringify(result).includes(pageToken));}
});

test('Reel inventory cannot bypass Page ownership verification',async()=>{
 const f=fixture({videoIds:[],reelVideoIds:[videoId]});await f.connect();f.setMode('foreign_video');const result=await f.source.collect(),state=await f.store.read();assert.equal(result.held[0].error,'facebook_video_not_owned_by_selected_page');assert.equal(state.publications.length,0);assert.equal(state.metricSnapshots.length,0);
});

test('empty Reel pages continue by safe cursors and malformed cursors preserve working metrics',async()=>{
 const f=fixture({videoIds:[],reelVideoIds:[videoId],reelPages:[{data:[],paging:{next:'https://evil.invalid/never-follow',cursors:{after:'50'}}},{data:[{id:videoId}]}]});await f.connect();const result=await f.source.collect();assert.equal(result.status,'success');assert.equal(result.reelInventory.pages,2);assert.equal(performanceGrid(await f.store.read(),f.now()).totals.qty,100);assert.ok(f.calls.every(c=>new URL(c.url).hostname==='graph.facebook.com'));
 const g=fixture({reelPages:[{data:[],paging:{next:'https://evil.invalid/no-cursor'}}]});await g.connect();const bad=await g.source.collect();assert.equal(bad.status,'partial');assert.equal(bad.reelInventory.errorCategory,'facebook_reel_paging_invalid');assert.equal(performanceGrid(await g.store.read(),g.now()).totals.qty,100);
});

test('inventory polling preserves verified dates and titles while ownership metadata is cached',async()=>{
 const f=fixture({videoIds:[],reelVideoIds:[videoId],reelNoDescription:true});await f.connect();await f.source.collect();const before=(await f.store.read()).publications[0];assert.ok(before.publishedAtUtc);f.advance();await f.source.collect();const after=(await f.store.read()).publications[0];assert.equal(after.publishedAtUtc,before.publishedAtUtc);assert.equal(after.publicationTitle,before.publicationTitle);assert.equal(after.durationSeconds,before.durationSeconds);assert.equal(f.calls.filter(c=>c.path===videoId).length,1);
});

test('slow Reel discovery cannot consume the working metrics time budget',async t=>{
 const ids=Array.from({length:160},(_,i)=>String(700000+i)),f=fixture({reelVideoIds:ids,reelLatencyMs:14800});await f.connect();t.mock.method(Date,'now',()=>Date.parse(f.now()));const result=await f.source.collect(),state=await f.store.read();assert.equal(result.status,'partial');assert.equal(result.reelInventory.errorCategory,'facebook_reel_inventory_budget');assert.equal(f.calls.filter(c=>c.path===pageId+'/video_reels').length,1);assert.ok(f.calls.some(c=>c.path===videoId+'/video_insights'),'Known metrics still get collected after slow new discovery');assert.ok(state.metricSnapshots.some(s=>s.metricName==='views'&&s.publicationId.endsWith('_'+videoId)));
});

test('an expired saved Reel cursor gets one bounded restart without disturbing post discovery',async()=>{
 const f=fixture({reelVideoIds:[videoId],reelExpiredCursor:'expired_cursor'});await f.connect();await f.store.update(s=>{s.checkpoints.facebook_graph={reelsDiscoveryAfter:'expired_cursor'};});const result=await f.source.collect(),state=await f.store.read();assert.equal(result.status,'success');assert.equal(result.reelInventory.cursorReset,true);assert.equal(result.reelInventory.cursorErrorCategory,'facebook_metric_or_object_unavailable');assert.deepEqual(f.calls.filter(c=>c.path===pageId+'/video_reels').map(c=>new URL(c.url).searchParams.get('after')),['expired_cursor',null]);assert.equal(state.checkpoints.facebook_graph.reelsDiscoveryAfter,null);assert.equal(performanceGrid(state,f.now()).totals.qty,100);
});

test('Reel discovery transport abort uses its remaining sub-budget and leaves time for known metrics',async t=>{
 const timeout=AbortSignal.timeout.bind(AbortSignal),delays=[];t.mock.method(AbortSignal,'timeout',delay=>{delays.push(delay);return timeout(delay);});
 for(const budget of [45000,1200]){
  const f=fixture({cycleBudgetMs:budget});await f.connect();t.mock.method(Date,'now',()=>Date.parse(f.now()));delays.length=0;let inventoryAbortMs;
  f.setDirectTransport(({path,signal})=>{
   if(path!==pageId+'/video_reels')return;
   assert.ok(signal instanceof AbortSignal);inventoryAbortMs=delays.at(-1);f.advance(inventoryAbortMs);throw Error('private inventory timeout '+pageToken);
  });
  const started=Date.parse(f.now()),result=await f.source.collect(),s=await f.store.read();assert.equal(inventoryAbortMs,Math.min(5000,budget/5));assert.equal(Date.parse(f.now())-started,inventoryAbortMs);assert.equal(result.status,'partial');assert.equal(result.reelInventory.errorCategory,'facebook_reel_inventory_budget');assert.equal(result.budgetLimited,false);assert.equal(f.transports.filter(c=>c.path===pageId+'/video_reels').length,1);assert.equal(performanceGrid(s,f.now()).totals.qty,100);assert.ok(!JSON.stringify({s,result}).includes(pageToken));
 }
});

test('repeated expired Reel cursors get only one reset and at most three attempts per cycle or restart',async()=>{
 const f=fixture({reelVideoIds:['600001'],reelExpiredCursor:'expired_cursor',reelPages:[{data:[{id:'600001'}],paging:{next:'https://evil.invalid/never-follow',cursors:{after:'expired_cursor'}}}]});await f.connect();await f.store.update(s=>{s.checkpoints.facebook_graph={reelsDiscoveryAfter:'expired_cursor'};});
 for(let run=0;run<2;run++){
  const before=f.calls.length,result=await f.source.collect(),s=await f.store.read();assert.equal(result.status,'partial');assert.equal(result.reelInventory.cursorReset,true);assert.equal(result.reelInventory.errorCategory,'facebook_metric_or_object_unavailable');assert.deepEqual(f.calls.slice(before).filter(c=>c.path===pageId+'/video_reels').map(c=>new URL(c.url).searchParams.get('after')),['expired_cursor',null,'expired_cursor']);assert.equal(s.publications.length,2);assert.equal(s.metricSnapshots.length,(run+1)*8);assert.ok(f.calls.every(c=>new URL(c.url).hostname==='graph.facebook.com'));f.advance();f.restart();
 }
});

test('an explicit optional inventory403 at its5-second deadline retains the true diagnostic and working metrics',async t=>{
 const f=fixture();await f.connect();t.mock.method(Date,'now',()=>Date.parse(f.now()));
 f.setDirectTransport(({path})=>{if(path===pageId+'/video_reels'){f.advance(5000);return Response.json({error:{code:200,message:pageToken}},{status:403});}});
 const result=await f.source.collect(),s=await f.store.read();assert.equal(result.status,'partial');assert.equal(result.reelInventory.errorCategory,'facebook_permission_required');assert.equal(result.budgetLimited,false);assert.equal(s.checkpoints.facebook_graph.failures,0);assert.equal(performanceGrid(s,f.now()).totals.qty,100);assert.equal((await f.source.status()).connected,true);assert.ok(!JSON.stringify({s,result}).includes(pageToken));
});
