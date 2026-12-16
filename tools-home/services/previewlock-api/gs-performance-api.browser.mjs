// Actual browser acceptance of the full app, using isolated synthetic fixtures.
import http from 'node:http';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {PerformanceStore,createMemoryAdapter,emptyState,upsertPublication,appendMetricSnapshot} from './gs-performance-store.mjs';
import {createPerformanceRoute} from './gs-performance-route.mjs';
import {createPerformanceExtra} from './gs-performance-extra.mjs';
import {FACEBOOK_REEL_SOURCE} from './gs-performance-facebook.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const output=process.env.GS_PERF_BROWSER_OUTPUT||'/tmp/gs-performance-api-browser';await mkdir(output,{recursive:true});
let ms=Date.parse('2026-12-15T20:34:00Z'),connected=true,collects=0;
const now=()=>new Date(ms).toISOString(),state=emptyState();
for(const [id,platform,values]of [['fb1','facebook',[98000,99000,100000]],['fb2','facebook',[98000,99000,100000]],['fb3','facebook',[200000,200947,202575]],['ig1','instagram',[1100,1200,1300]]]){
 upsertPublication(state,{publicationId:id,productionId:id,platform,platformAccountId:'fixture',nativePublicationId:id,publicationTitle:'FIXTURE ONLY · '+id});
 values.forEach((metricValue,i)=>appendMetricSnapshot(state,{publicationId:id,source:platform==='facebook'?FACEBOOK_REEL_SOURCE:'instagram_fixture',metricName:'views',metricValue,metricScope:platform==='facebook'?'facebook_specific':'platform_native',observationTimestampUtc:new Date(ms-(2-i)*300000).toISOString()}));
}
upsertPublication(state,{publicationId:'ig_combined',platform:'instagram',platformAccountId:'fixture',nativePublicationId:'combined_fixture',publicationTitle:'FIXTURE ONLY · Combined Meta'});
[790000,795000,800000].forEach((metricValue,i)=>appendMetricSnapshot(state,{publicationId:'ig_combined',source:'combined_fixture',metricName:'views',metricValue,metricScope:'cross_post_combined',observationTimestampUtc:new Date(ms-(2-i)*300000).toISOString()}));
const store=new PerformanceStore(createMemoryAdapter(state)),authenticate=()=>connected?{kind:'owner'}:null;
const facebookSource={status:async()=>({connected:true,configured:true,page:{id:'123456',name:'Isolated fixture Page'}}),collect:async()=>{collects++;ms+=300000;await store.update(s=>appendMetricSnapshot(s,{publicationId:'fb1',source:FACEBOOK_REEL_SOURCE,metricName:'views',metricValue:101000,metricScope:'facebook_specific',observationTimestampUtc:now()}));return {source:FACEBOOK_REEL_SOURCE,status:'success',observedAtUtc:now(),insertedSnapshots:1};}};
const route=createPerformanceRoute({store,authenticate,facebookSource,now}),extra=createPerformanceExtra({store,authenticate,facebookSource,env:{GS_COMMAND_SESSION_KEY:'isolated-browser-key-not-a-production-credential'}});
const server=http.createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost');if(url.pathname==='/api/gs-command/session'){res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({connected}));return;}if(url.pathname==='/api/gs-performance/facebook/status'){res.writeHead(connected?200:401,{'content-type':'application/json'}).end(JSON.stringify(await facebookSource.status()));return;}if(await extra(req,res,url))return;if(await route(req,res,url))return;res.writeHead(404).end();}catch(e){res.writeHead(500).end(JSON.stringify({error:e.message}));}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']}),checks=[],errors=[];
try{
 const context=await browser.newContext({permissions:['clipboard-read','clipboard-write'],serviceWorkers:'block'}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 for(const width of [320,360,390,430,1440]){
  await page.setViewportSize({width,height:932});await page.goto(base+'/tools/gs-performance/');await page.locator('tr.facebook').first().waitFor();
  await page.locator('[data-filter="facebook"]').click();
  assert.deepEqual(await page.locator('.performance-table thead th button').allTextContents(),['Title','Qty','Gain','Growth %','VPM','VPM Δ%']);
  assert.match(await page.locator('tfoot').innerText(),/402,575/);assert.match(await page.locator('tfoot').innerText(),/\+3,628/);
  const layout=await page.evaluate(()=>({page:document.documentElement.scrollWidth,width:innerWidth,cells:[...document.querySelectorAll('.performance-table td:not(:first-child),.performance-table tfoot th,.performance-table thead th button')].map(e=>({text:e.textContent,scroll:e.scrollWidth,width:e.clientWidth}))}));
  assert.ok(layout.page<=layout.width+1,JSON.stringify(layout));assert.deepEqual(layout.cells.filter(c=>c.scroll>c.width+1),[],JSON.stringify({width,cells:layout.cells}));
  const clippedHeaders=await page.locator('.performance-table thead th button').evaluateAll(buttons=>buttons.map(button=>{const range=document.createRange();range.selectNodeContents(button);const text=range.getBoundingClientRect(),box=button.getBoundingClientRect(),style=getComputedStyle(button),left=box.left+parseFloat(style.borderLeftWidth)+parseFloat(style.paddingLeft),right=box.right-parseFloat(style.borderRightWidth)-parseFloat(style.paddingRight);return {label:button.textContent,textLeft:text.left,textRight:text.right,left,right};}).filter(header=>header.textLeft<header.left-.1||header.textRight>header.right+.1));assert.deepEqual(clippedHeaders,[],'Every full header, including its percent sign, fits its actual text bounds at'+width);
  const clippedPrefixes=await page.locator('.performance-table tbody td:first-child button').evaluateAll(buttons=>buttons.filter(button=>{const range=document.createRange();range.setStart(button.firstChild,0);range.setEnd(button.firstChild,1);return range.getBoundingClientRect().left<button.getBoundingClientRect().left-1;}).map(button=>button.textContent));assert.deepEqual(clippedPrefixes,[],'Title prefixes must remain visible at'+width);
  await page.screenshot({path:output+'/full-app-'+width+'.png',fullPage:false});checks.push('all six full headers and full402575/+3628 numbers fit at'+width);
 }
 await page.setViewportSize({width:360,height:932});
 await page.locator('[data-copy]').click();const text=await page.evaluate(()=>navigator.clipboard.readText());assert.match(text,/402,575/);assert.match(text,/\+3,628/);assert.match(text,/Title\tQty\tGain\tGrowth %\tVPM\tVPM Δ%/);assert.match(text,/CT/);checks.push('actual clipboard has selected rows, total and measured time');
 await page.locator('[data-filter=""]').click();assert.equal(await page.locator('.performance-table tbody tr').count(),5);assert.match(await page.locator('tfoot').innerText(),/403,875/);assert.match(await page.locator('.performance-table tbody').innerText(),/800,000/);assert.match(await page.locator('.grid-footnote').last().innerText(),/Combined Meta counts are excluded from TOTAL/);
 await page.locator('[data-filter="instagram"]').click();assert.equal(await page.locator('.performance-table tbody tr').count(),2);assert.match(await page.locator('tfoot').innerText(),/1,300/);
 await page.locator('[data-copy]').click();const igText=await page.evaluate(()=>navigator.clipboard.readText());assert.match(igText,/800,000/);assert.match(igText,/TOTAL · 2\t1,300\t\+100\t/);assert.match(igText,/Combined Meta counts are excluded from TOTAL/);
 await page.evaluate(()=>Object.defineProperty(navigator,'share',{configurable:true,value:async payload=>{window.fixtureShared=payload;}}));await page.locator('[data-share]').click();await page.waitForFunction(()=>window.fixtureShared);assert.match(await page.evaluate(()=>window.fixtureShared.text),/TOTAL · 2\t1,300\t\+100\t/);checks.push('combined Meta row remains visible while All/IG totals and Copy/Share exclude its overlapping counts');
 await page.locator('[data-filter="facebook"]').click();await page.locator('[data-sort="qty"]').click();assert.match(await page.locator('.performance-table tbody tr').first().innerText(),/202,575/);
 await page.locator('[data-divider="0"]').focus();await page.keyboard.press('ArrowLeft');assert.ok(await page.evaluate(()=>JSON.parse(localStorage.getItem('gs-performance-columns-v3'))[0]<26));checks.push('sort and persisted keyboard column widths');
 await page.locator('#refresh-btn').click();await page.waitForFunction(()=>document.querySelector('tfoot')?.textContent.includes('403,575'));assert.equal(collects,1);assert.match(await page.locator('.grid-freshness').innerText(),/2:39:00/);checks.push('Refresh actually collects and updates measured quantity/time');
 // Reload with unreachable data endpoints but a verified signed-in owner retains the cache.
 await page.route('**/api/gs-performance/grid',r=>r.abort());await page.reload();await page.locator('.performance-table tbody tr').first().waitFor();assert.match(await page.locator('tfoot').innerText(),/404,875/);checks.push('saved readings render when data network is unavailable');
 connected=false;await page.unroute('**/api/gs-performance/grid');await page.reload();await page.waitForFunction(()=>document.querySelector('#auth-bar')&&!document.querySelector('#auth-bar').hidden);assert.equal(await page.evaluate(()=>localStorage.getItem('gs-performance-grid-v3')),null);assert.equal(await page.locator('.performance-table tbody tr.facebook').count(),0);checks.push('expired owner session clears private cache');
 assert.deepEqual(errors,[]);const receipt={schema:'GS-Performance-API-Browser-Acceptance-3',atUtc:new Date().toISOString(),checks,errors,productionDataChanged:false};await writeFile(output+'/receipt.json',JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
}finally{await browser.close();await new Promise(r=>server.close(r));}
