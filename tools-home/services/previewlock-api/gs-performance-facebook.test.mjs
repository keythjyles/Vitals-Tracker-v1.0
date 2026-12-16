import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {setImmediate as nextTurn} from 'node:timers/promises';
import {createHash} from 'node:crypto';
import {createFacebookSource,facebookVideoTargets,facebookReelTargets,facebookReelMetrics,FACEBOOK_REEL_SOURCE,FACEBOOK_SCOPES} from './gs-performance-facebook.mjs';
import {PerformanceStore,createMemoryAdapter,emptyState,upsertPublication,appendMetricSnapshot} from './gs-performance-store.mjs';
import {scopedViewPoints,widgetSummary} from './gs-performance-accounting.mjs';
import {performanceGrid} from './gs-performance-grid.mjs';
import {createPerformanceExtra} from './gs-performance-extra.mjs';
import {createPerformanceRoute} from './gs-performance-route.mjs';
import {runCollectionCycle,createPerformanceScheduler} from './gs-performance-collectors.mjs';

const pageId='61595288664671',videoId='100001',secret='f'.repeat(32),sessionKey='isolated_facebook_connection_key_32_bytes',userToken='isolated-user-token-'+ 'u'.repeat(30),pageToken='isolated-page-token-'+ 'p'.repeat(30);
function grantAdapter(){let record=null,rev=0;return {async read(){return {record:record?structuredClone(record):null,rev:rev?String(rev):null};},async save(value,expected){assert.equal(expected,rev?String(rev):null);record=structuredClone(value);return String(++rev);},inspect(){return record;}};}
function fixture(options={}){
 let ms=Date.parse('2026-12-15T20:00:00Z'),views=100,mode='',requestLatency=0,calls=[],grant=grantAdapter();
 const videoIds=options.videoIds||[videoId],reelVideoIds=options.reelVideoIds||[],knownVideos=new Set([...videoIds,...reelVideoIds]);
 const store=new PerformanceStore(createMemoryAdapter(options.state||emptyState()));
 const request=async(url,init)=>{
  ms+=requestLatency;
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
 const make=()=>createFacebookSource({store,grantStore:grant,authenticate:req=>req.headers.authorization==='Bearer owner'?{kind:'owner'}:null,key:sessionKey,env:{GS_FACEBOOK_APP_ID:'123456',GS_FACEBOOK_APP_SECRET:secret},request,clock:()=>ms,cycleBudgetMs:options.cycleBudgetMs??45000});
 let source=make();
 return {source,store,grant,calls,setMode:v=>mode=v,setViews:v=>views=v,setRequestLatency:v=>requestLatency=v,setNow:v=>ms=v,advance:(n=300000)=>ms+=n,now:()=>new Date(ms).toISOString(),restart:()=>source=make(),connect:async()=>{const b=await source.begin();assert.ok(b.url.startsWith('https://www.facebook.com/v27.0/dialog/oauth?'));await source.finish({state:b.state,cookie:b.state,code:'isolated-code'});}};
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
 assert.equal(Date.parse(firstRun.completionTimestampUtc)-Date.parse(firstRun.executionTimestampUtc),1100,'first source read600ms plus five provider responses100ms each, including Reel inventory');
 f.setViews(150);await timers.fire();f.setViews(200);await timers.fire();
 const saved=await originalRead(),runs=saved.collectionRuns.filter(r=>r.source===FACEBOOK_REEL_SOURCE),views=saved.metricSnapshots.filter(r=>r.metricName==='views');
 assert.deepEqual(views.map(r=>r.metricValue),[100,150,200]);assert.deepEqual(runs.map(r=>r.resultStatus),['success','success','success']);assert.equal(timers.pending.size,1);
 for(let i=1;i<runs.length;i++){const interval=Date.parse(runs[i].executionTimestampUtc)-Date.parse(runs[i-1].executionTimestampUtc);assert.ok(interval>=300000&&interval<301000,'consecutive collections stay about5minutes apart, not10: '+interval);}
});

test('a 51-Reel paginated catalog is refreshed together with matching five-minute baselines',async()=>{
 const ids=Array.from({length:51},(_,i)=>String(200000+i)),f=fixture({videoIds:ids});await f.connect();
 const first=await f.source.collect();assert.equal(first.status,'success');assert.equal(first.discoveredPubs,51);assert.equal(first.insertedSnapshots,204);
 f.advance();f.setViews(150);const second=await f.source.collect();assert.equal(second.status,'success');assert.equal(second.insertedSnapshots,204);
 const s=await f.store.read(),grid=performanceGrid(s,f.now(),'facebook');assert.equal(grid.rows.length,51);assert.equal(grid.totals.qty,7650);assert.equal(grid.totals.gain,2550);assert.equal(grid.totals.vpm,510);
 assert.deepEqual(s.publications.map(p=>p.nativePublicationId).sort(),ids);assert.ok(grid.rows.every(r=>r.qty===150&&r.gain===50&&r.vpm===10&&!r.stale&&Date.parse(r.observedAtUtc)-Date.parse(r.baselineAtUtc)===300000));
 const probes=f.calls.filter(c=>c.path.endsWith('/video_insights'));assert.equal(probes.length,102);assert.equal(new Set(probes.slice(51).map(c=>c.path)).size,51);
});

test('a partial 51-Reel pass resumes its saved cursor after restart when the real time budget expires',async t=>{
 const ids=Array.from({length:51},(_,i)=>String(200000+i)),f=fixture({videoIds:ids,cycleBudgetMs:6000});await f.connect();f.setRequestLatency(1000);
 t.mock.method(Date,'now',()=>Date.parse(f.now()));
 const first=await f.source.collect();assert.equal(first.status,'partial');assert.equal(first.budgetLimited,true);assert.equal(first.insertedSnapshots,4);assert.equal((await f.store.read()).checkpoints.facebook_graph.videoOffset,1);
 f.advance();f.restart();const second=await f.source.collect();assert.equal(second.status,'partial');assert.equal(second.budgetLimited,true);assert.equal(second.insertedSnapshots,4);
 const s=await f.store.read();assert.deepEqual(s.publications.map(p=>p.nativePublicationId).sort(),ids.slice(0,2));assert.equal(s.checkpoints.facebook_graph.videoOffset,2);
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

test('unmeasured Reel IDs survive inventory pagination and the100-video collection boundary',async()=>{
 const ids=Array.from({length:160},(_,i)=>String(600000+i)),f=fixture({videoIds:[],reelVideoIds:ids});await f.connect();const first=await f.source.collect(),a=await f.store.read();
 assert.equal(first.reelInventory.pages,3);assert.equal(first.reelInventory.more,true);assert.equal(a.checkpoints.facebook_graph.reelsDiscoveryAfter,'150');assert.equal(a.publications.length,150);assert.equal(a.publications.filter(p=>!p.facebookOwnershipVerifiedAtUtc).length,50);assert.equal(a.metricSnapshots.filter(x=>x.metricName==='views').length,100);
 for(const p of a.publications.filter(p=>!p.facebookOwnershipVerifiedAtUtc))assert.ok(!a.metricSnapshots.some(s=>s.publicationId===p.publicationId),'Registration must not fabricate zero views');
 f.advance();const second=await f.source.collect(),b=await f.store.read();assert.equal(second.reelInventory.discovered,10);assert.equal(b.checkpoints.facebook_graph.reelsDiscoveryAfter,null);assert.equal(b.publications.length,160);assert.ok(b.publications.every(p=>p.facebookOwnershipVerifiedAtUtc));assert.equal(new Set(b.metricSnapshots.filter(s=>s.metricName==='views').map(s=>s.publicationId)).size,160);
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
