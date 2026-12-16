import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createHash} from 'node:crypto';
import {createFacebookSource,facebookVideoTargets,facebookReelMetrics,FACEBOOK_REEL_SOURCE,FACEBOOK_SCOPES} from './gs-performance-facebook.mjs';
import {PerformanceStore,createMemoryAdapter,emptyState,upsertPublication,appendMetricSnapshot} from './gs-performance-store.mjs';
import {scopedViewPoints,widgetSummary} from './gs-performance-accounting.mjs';
import {performanceGrid} from './gs-performance-grid.mjs';
import {createPerformanceExtra} from './gs-performance-extra.mjs';
import {createPerformanceRoute} from './gs-performance-route.mjs';
import {runCollectionCycle,createPerformanceScheduler} from './gs-performance-collectors.mjs';

const pageId='61595288664671',videoId='100001',secret='f'.repeat(32),sessionKey='isolated_facebook_connection_key_32_bytes',userToken='isolated-user-token-'+ 'u'.repeat(30),pageToken='isolated-page-token-'+ 'p'.repeat(30);
function grantAdapter(){let record=null,rev=0;return {async read(){return {record:record?structuredClone(record):null,rev:rev?String(rev):null};},async save(value,expected){assert.equal(expected,rev?String(rev):null);record=structuredClone(value);return String(++rev);},inspect(){return record;}};}
function fixture(options={}){
 let ms=Date.parse('2026-12-15T20:00:00Z'),views=100,mode='',calls=[],grant=grantAdapter();
 const store=new PerformanceStore(createMemoryAdapter(options.state||emptyState()));
 const request=async(url,init)=>{
  const u=new URL(url),path=u.pathname.replace(/^\/v27\.0\//,''),token=init.headers?.authorization;calls.push({path,method:init.method||'GET',url,token});
  if(path==='oauth/access_token'){assert.equal(init.method,'POST');assert.equal(u.searchParams.has('client_secret'),false);assert.equal(init.body.get('client_secret'),secret);return Response.json({access_token:userToken,expires_in:5184000});}
  if(path==='me/permissions')return Response.json({data:FACEBOOK_SCOPES.filter(x=>!(mode==='missing_permission'&&x==='read_insights')).map(permission=>({permission,status:'granted'}))});
  if(path==='me/accounts')return Response.json({data:[{id:pageId,name:'Grill Sergeant',tasks:['ANALYZE'],access_token:pageToken}]});
  if(path==='me')return Response.json({id:mode==='wrong_page'?'999999':pageId,name:'Grill Sergeant'});
  assert.equal(token,'Bearer '+pageToken);assert.equal(u.hostname,'graph.facebook.com');assert.ok(!u.searchParams.has('access_token'));
  if(mode==='rate_limited')return Response.json({error:{code:4,message:'secret provider text '+pageToken}},{status:429,headers:{'retry-after':'900'}});
  if(mode==='permission')return Response.json({error:{code:200,message:pageToken}},{status:403});
  if(path===pageId+'/published_posts')return Response.json({data:[{id:pageId+'_post',message:'Coach, keep going',created_time:'2026-12-14T18:00:00Z',attachments:{data:[{media_type:'video',target:{id:videoId,url:'https://www.facebook.com/reel/'+videoId}}]}}]});
  if(path===videoId)return Response.json({id:videoId,from:{id:mode==='foreign_video'?'999999':pageId},description:'Keep going, son',created_time:'2026-12-14T18:00:00Z',length:61});
  if(path===videoId+'/video_insights'){
   if(mode==='empty')return Response.json({data:[]});
   if(mode==='optional_missing'&&u.searchParams.get('metric').includes(','))return Response.json({error:{code:100}},{status:400});
   return Response.json({data:[{name:'fb_reels_total_plays',period:'lifetime',values:[{value:views}]},{name:'post_video_view_time',period:'lifetime',values:[{value:10000}]},{name:'post_video_avg_time_watched',period:'lifetime',values:[{value:1250}]},{name:'post_video_followers',period:'lifetime',values:[{value:0}]}]});
  }
  throw Error('Unexpected test request '+path);
 };
 const make=()=>createFacebookSource({store,grantStore:grant,authenticate:req=>req.headers.authorization==='Bearer owner'?{kind:'owner'}:null,key:sessionKey,env:{GS_FACEBOOK_APP_ID:'123456',GS_FACEBOOK_APP_SECRET:secret},request,clock:()=>ms,cycleBudgetMs:options.cycleBudgetMs??45000});
 let source=make();
 return {source,store,grant,calls,setMode:v=>mode=v,setViews:v=>views=v,advance:(n=300000)=>ms+=n,now:()=>new Date(ms).toISOString(),restart:()=>source=make(),connect:async()=>{const b=await source.begin();assert.ok(b.url.startsWith('https://www.facebook.com/v27.0/dialog/oauth?'));await source.finish({state:b.state,cookie:b.state,code:'isolated-code'});}};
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
test('OAuth state is cookie-bound, durable, one-use; credentials are encrypted and private on restart',async()=>{
 const f=fixture(),b=await f.source.begin();assert.ok(!JSON.stringify(f.grant.inspect()).includes(secret));
 await assert.rejects(f.source.finish({state:b.state,cookie:'wrong',code:'isolated-code'}),/state_invalid/);assert.equal(f.calls.length,0);
 await f.source.finish({state:b.state,cookie:b.state,code:'isolated-code'});const calls=f.calls.length;
 await assert.rejects(f.source.finish({state:b.state,cookie:b.state,code:'isolated-code'}),/state_invalid/);assert.equal(f.calls.length,calls);
 const serialized=JSON.stringify(f.grant.inspect());assert.ok(!serialized.includes(userToken)&&!serialized.includes(pageToken)&&!serialized.includes(secret));
 const status=await f.restart().status();assert.equal(status.connected,true);assert.deepEqual(status.page,{id:pageId,name:'Grill Sergeant'});assert.ok(!JSON.stringify(status).includes(pageToken));assert.ok(!(await f.store.read()).connection);
});
test('missing permission or wrong selected Page cannot be accepted by OAuth',async()=>{
 for(const [mode,message]of [['missing_permission','facebook_permission_required'],['wrong_page','facebook_wrong_page']]){const f=fixture();f.setMode(mode);await assert.rejects(f.connect(),new RegExp(message));assert.equal((await f.source.status()).connected,false);}
});
test('actual collection persists metrics; second and third consecutive readings produce correct grid and survive a source restart',async()=>{
 const f=fixture();await f.connect();let result=await f.source.collect();assert.equal(result.status,'success');assert.equal(result.insertedSnapshots,4);
 f.advance();f.setViews(150);result=await f.source.collect();f.advance();f.setViews(250);await f.source.collect();
 const s=await f.store.read(),grid=performanceGrid(s,f.now());assert.equal(grid.rows.length,1);const row=grid.rows[0];assert.equal(row.qty,250);assert.equal(row.gain,100);assert.equal(row.vpm,20);assert.equal(row.priorVpm,10);assert.equal(row.vpmDeltaPercent,100);assert.equal(row.direction,'up');assert.equal(s.metricSnapshots.filter(x=>x.metricName==='watch_time_seconds')[0].metricValue,10);assert.equal(s.metricSnapshots[0].providerReportingTimestampUtc,null);
 f.restart();assert.equal((await f.source.status()).connected,true);assert.equal((await f.store.read()).metricSnapshots.length,12);assert.equal(s.publications[0].nativePublicationId,videoId);assert.equal(s.publications[0].platformAccountId,pageId);
});
test('manual and scheduled calls share a single provider collection; successful manual refresh observes minimum1minute and errors retain backoff',async()=>{
 const f=fixture();await f.connect();const a=f.source.collect(),b=f.source.collect({force:true});assert.equal(a,b);await a;
 const requests=f.calls.length;assert.equal((await f.source.collect({force:true})).status,'skipped_checkpoint');assert.equal(f.calls.length,requests);
 f.advance(61000);f.setViews(120);assert.equal((await f.source.collect({force:true})).status,'success');
 f.advance();f.setMode('rate_limited');const error=await f.source.collect();assert.equal(error.status,'rate_limited');assert.ok(!JSON.stringify(error).includes(pageToken));const after=f.calls.length;
 f.advance(60000);assert.equal((await f.source.collect({force:true})).status,'skipped_checkpoint');assert.equal(f.calls.length,after);assert.equal(performanceGrid(await f.store.read(),f.now()).rows[0].qty,120);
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
