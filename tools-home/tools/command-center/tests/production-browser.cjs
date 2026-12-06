const assert = require('node:assert/strict');
const http = require('node:http');
const {pathToFileURL} = require('node:url');
const {resolve} = require('node:path');
const {Readable} = require('node:stream');
(async () => {
 const root=resolve(__dirname,'../../../..');
 const load=name=>import(pathToFileURL(resolve(root,'tools-home/services/previewlock-api/'+name)));
 const {createCommandAuth}=await load('gs-command-auth.mjs');
 const {applyEvent,emptyLedger,handleCommand,CommandError}=await load('gs-command.mjs');
 const {createGithubBoardBridge}=await load('gs-command-github.mjs');
 const owner={kind:'owner'},auth=createCommandAuth({env:{}});
 const producer={kind:'worker',role:'04',workerType:'chat',sessionId:'GS-A4-20261206T173000000Z-REVIEW01',scopes:['command.read','command.write']};
 const reviewer={...producer,role:'05',sessionId:'GS-A5-20261206T173000000Z-REVIEW01'};
 let state=emptyLedger(),connected=false,revision='r0',sequence=0,dropNextStart=false,dropped=0;
 for(const actor of [producer,reviewer])state=applyEvent(state,{id:'register-'+actor.sessionId,type:'register',sessionId:actor.sessionId,role:actor.role,workerType:actor.workerType,sessionRef:'review-fixture-'+actor.role,label:'Existing fixture '+actor.role},actor);
 for(const actor of [producer,reviewer])state=applyEvent(state,{id:'assign-fixture-role-'+actor.role,type:'assign',task:'GS-00'+actor.role.at(-1),ownerId:actor.sessionId,reason:'Synthetic existing owner'},owner);
 const beforeOwners=JSON.stringify(state.tasks);
 const posts=[];
 const store={async read(){return {ledger:structuredClone(state),rev:revision}},async save(next,rev){if(rev!==revision)throw new CommandError(409,'reload_required');state=structuredClone(next);revision='r'+ ++sequence;return revision;}};
 const bridge=createGithubBoardBridge(null,{store,getInstructions:async()=>'Synthetic review fixture'});
 const server=http.createServer(async(req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1');
  if(u.pathname==='/api/gs-command/session'){res.setHeader('content-type','application/json');return res.end(JSON.stringify({connected,signInAvailable:true}));}
  if(req.method==='POST'&&u.pathname==='/api/gs-command'){
   const original=req,chunks=[];for await(const c of req)chunks.push(c);const buffer=Buffer.concat(chunks);posts.push(JSON.parse(buffer));req=Readable.from([buffer]);req.method=original.method;req.url=original.url;req.headers=original.headers;
  }
  if(await bridge(req,res,u))return;
  if(await handleCommand(req,res,u,null,{authenticate:()=>connected?owner:null,store}))return;
  if(await auth.route(req,res,u))return;
  res.writeHead(404);res.end();
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
  const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
  await page.route('**/api/gs-command',async route=>{if(dropNextStart&&route.request().method()==='POST'&&route.request().postDataJSON()?.event?.type==='production_start'){dropNextStart=false;const response=await route.fetch();assert.equal(response.status(),200);dropped++;await route.abort('failed');}else await route.continue()});
  const url='http://127.0.0.1:'+server.address().port+'/command/';
  const count=()=>Object.keys(state.production?.batches||{}).length;
  const all=()=>Object.values(state.production?.batches||{});
  await page.goto(url);await page.getByText('Sign in with your Grill Sergeant Google account.',{exact:true}).waitFor();
  assert.equal(await page.locator('#production-start').isDisabled(),true);assert.equal(count(),0);
  connected=true;await page.locator('#refresh').click();await page.locator('#refresh:not([disabled])').waitFor();await page.locator('#production-start:enabled').waitFor();
  await page.getByText('Batch focus',{exact:true}).click();
  await page.locator('#production-brief').fill('<img src=x onerror=alert(1)> Father and son');
  // A stale CAS must retain one intent through a refresh/retry.
  revision='external-cas-write';await page.locator('#production-start').click();
  await page.getByText('Batch save is unverified. Refresh, then retry this same batch; its identity is retained.',{exact:true}).waitFor();
  assert.equal(count(),0);
  const failed=posts.at(-1).event;
  await page.locator('#refresh').click();await page.locator('#refresh:not([disabled])').waitFor();await page.locator('#production-start:enabled').waitFor();
  await page.locator('#production-start').evaluate(el=>{el.click();el.click()});
  await page.getByText('Five jobs saved and read back. The existing workers continue from this checkpoint.',{exact:true}).waitFor();
  assert.equal(count(),1);assert.equal(all()[0].units.length,5);assert.deepEqual(posts.at(-1).event,failed);
  assert.equal(JSON.stringify(state.tasks),beforeOwners);assert.equal(await page.locator('#production-batches img').count(),0);
  await page.reload();await page.locator('#production-start:enabled').waitFor();assert.equal(await page.locator('.production-unit').count(),5);
  for(const width of [320,360,390]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'horizontal overflow at '+width)}
  // Lost acknowledgement must retry the same saved job and event within this page.
  dropNextStart=true;await page.locator('#production-start').click();
  await page.getByText('Batch save is unverified. Refresh, then retry this same batch; its identity is retained.',{exact:true}).waitFor();
  assert.equal(count(),2);assert.equal(dropped,1);const lost=posts.at(-1).event;
  await page.locator('#production-start').click();
  await page.getByText('Five jobs saved and read back. The existing workers continue from this checkpoint.',{exact:true}).waitFor();
  assert.equal(count(),2);assert.deepEqual(posts.at(-1).event,lost);
  // A reload is a normal recovery path; preserve the uncertain intent rather than creating a third replacement job.
  dropNextStart=true;await page.locator('#production-start').click();
  await page.getByText('Batch save is unverified. Refresh, then retry this same batch; its identity is retained.',{exact:true}).waitFor();
  assert.equal(count(),3);const reloadLost=posts.at(-1).event;
  await page.reload();await page.locator('#production-start:enabled').waitFor();
  assert.equal(count(),3,'uncertain start was duplicated after reload');assert.deepEqual(posts.at(-1).event,reloadLost);
  assert.equal(await page.locator('#production-start').textContent(),'Produce 5');
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('gs-production-pending')),null);
  connected=false;await page.locator('#refresh').click();await page.locator('#public-board').waitFor({state:'visible'});
  assert.equal(await page.locator('#production-start').isDisabled(),true);assert.equal(await page.locator('.production-unit').count(),15);
  assert.deepEqual(errors,[]);assert.equal(JSON.stringify(state.tasks),beforeOwners);
  console.log('PASS: authenticated Produce5, exact five units, stale-CAS and lost-ack retry across refresh/reload, duplicate-click suppression, public read-only progress, 320/360/390px and inert text; synthetic storage/provider fixture only.');
 }finally{await browser?.close();await new Promise(ok=>server.close(ok));}
})().catch(error=>{console.error(error);process.exitCode=1});
