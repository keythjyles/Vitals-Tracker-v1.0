const assert=require('node:assert/strict'),http=require('node:http'),{readFile}=require('node:fs/promises'),{resolve}=require('node:path');
(async()=>{
 const root=resolve(__dirname,'..'),errors=[],posts=[];
 let connectionReady=true;
 let state={version:1,enabled:false,configured:true,model:'gemini-3.5-flash-lite',month:'2026-12',spentUsd:0,reservedUsd:0,monthlyLimitUsd:5,pausedRecipients:['timmy'],canary:null};
 const server=http.createServer(async(req,res)=>{
  const path=req.url.split('?')[0];res.setHeader('content-type',path.endsWith('.mjs')?'text/javascript':'text/html');
  if(path==='/api/gs-comms/household-replies/preflight')return res.end(JSON.stringify({ready:connectionReady,providerStatus:connectionReady?200:403,model:state.model}));
  if(path==='/api/gs-comms/household-replies'){
   res.setHeader('content-type','application/json');
   if(req.method==='POST'){
    let raw='';for await(const part of req)raw+=part;const input=JSON.parse(raw);posts.push(input);
    assert.equal(req.headers['x-gs-command'],'1');
    if(input.action==='canary'){state.canary={status:'PASS',text:'Ready to listen. <img src=x onerror=alert(1)> - KeythChat'};state.spentUsd=0.00008;}
    else if(input.action==='configure'){if(input.enabled&&!state.canary){res.statusCode=409;return res.end(JSON.stringify({error:'household_reply_canary_required'}));}assert.equal(input.expectedVersion,state.version);state.enabled=input.enabled;state.version++;}
    else if(input.action==='resumeRecipient'){assert.equal(input.participantRequestedResume,true);state.pausedRecipients=[];state.version++;}
   }return res.end(JSON.stringify(state));
  }
  if(path==='/command/messages/'){
   let html=await readFile(resolve(root,'communications.html'),'utf8');html=html.replace('<script type="module" src="./app.mjs"></script>','').replace('<script type="module" src="./mail.mjs"></script>','').replace('<main id="workspace" hidden>','<main id="workspace">');return res.end(html);
  }
  const files={'/command/messages/replies.mjs':'household-replies.mjs','/command/messages/style.css':'communications.css','/command/messages/replies-guide.html':'household-replies-guide.html'};
  if(files[path])return res.end(await readFile(resolve(root,files[path])));res.statusCode=404;res.end();
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));let browser;
 try{
  const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
  const page=await browser.newPage({viewport:{width:390,height:844}});page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/command/messages/');await page.locator('#household-replies summary').click();
  await page.locator('#household-state').getByText(/Hosted SMS replies paused/).waitFor();
  for(const width of [320,390]){await page.setViewportSize({width,height:844});await page.evaluate(()=>{document.documentElement.style.fontSize='140%';});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
  await page.getByRole('button',{name:'Refresh status',exact:true}).click();assert.equal(posts.length,0);
  await page.getByRole('button',{name:'Check connection',exact:true}).click();await page.getByText(/This check generated no reply/).waitFor();assert.equal(posts.length,0);
  await page.getByRole('button',{name:'Enable hosted replies',exact:true}).click();await page.getByText(/household reply canary required/).waitFor();assert.equal(state.enabled,false);posts.length=0;
  connectionReady=false;await page.getByRole('button',{name:'Check connection',exact:true}).click();await page.getByText(/provider 403/).waitFor();connectionReady=true;
  await page.getByRole('button',{name:'Test reply without sending',exact:true}).click();await page.getByText(/Connection test passed/).waitFor();assert.equal(posts[0].action,'canary');assert.equal(await page.locator('#household-canary img').count(),0);assert.match(await page.locator('#household-budget').innerText(),/\$0\.00008/);
  await page.getByRole('button',{name:'Enable hosted replies',exact:true}).click();await page.getByRole('button',{name:'Pause hosted replies',exact:true}).waitFor();assert.equal(posts[1].enabled,true);assert.match(await page.locator('#household-paused').innerText(),/timmy/);
  await page.locator('#household-resume-consent').check();await page.getByRole('button',{name:'Resume this participant',exact:true}).click();await page.getByText('No participant pause is recorded.',{exact:true}).waitFor();assert.equal(posts[2].action,'resumeRecipient');
  await page.getByRole('button',{name:'Pause hosted replies',exact:true}).click();await page.getByRole('button',{name:'Enable hosted replies',exact:true}).waitFor();assert.equal(posts[3].enabled,false);
  await page.getByRole('link',{name:'Detailed instructions and recovery',exact:true}).click();await page.getByRole('heading',{name:'KeythChat hosted SMS replies',exact:true}).waitFor();assert.match(await page.locator('body').innerText(),/Unknown SMS submission/);assert.deepEqual(errors,[]);
  console.log('Household reply controls PASS: connection vs generation, budget readback, enable/pause, durable participant resume, inert model text, 320/390px at140%text, linked detailed recovery; synthetic backend only.');
 }finally{if(browser)await browser.close();await new Promise(ok=>server.close(ok));}
})().catch(e=>{console.error(e);process.exitCode=1;});
