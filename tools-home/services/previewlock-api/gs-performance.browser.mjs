// Actual Chromium integration acceptance; isolated fixture, never a production source.
import http from 'node:http';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {PerformanceStore,createMemoryAdapter,emptyState,upsertPublication,appendMetricSnapshot} from './gs-performance-store.mjs';
import {computeResonanceProfile} from './gs-performance-math.mjs';
import {createPerformanceRoute} from './gs-performance-route.mjs';
import {createPerformanceExtra} from './gs-performance-extra.mjs';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
const output=process.env.GS_PERF_BROWSER_OUTPUT||'/tmp/gs-performance-browser';await mkdir(output,{recursive:true});
const now=new Date().toISOString(),s=emptyState();
for(const [id,platform,views] of [['acceptance_ig','instagram',83584],['acceptance_tt','tiktok',100],['acceptance_yt','youtube',200]]){
  upsertPublication(s,{publicationId:id,platform,platformAccountId:'fixture',nativePublicationId:id,publicationTitle:'ACCEPTANCE FIXTURE — '+platform,productionId:'acceptance_a',versionLabel:'Cut A',designation:'primary'});
  for(const [ago,val] of [[600000,views-207],[0,views]])appendMetricSnapshot(s,{publicationId:id,metricName:'views',metricValue:val,metricScope:'platform_native',source:'acceptance_fixture',observationTimestampUtc:new Date(Date.parse(now)-ago).toISOString()});
}
s.resonanceProfiles.push({publicationId:'acceptance_ig',...computeResonanceProfile({bins:[{startSec:42,endSec:43,retentionPct:21.26,likeShare:.047,likeCount:.047*169},{startSec:57,endSec:58,retentionPct:14.57,likeShare:.038,likeCount:.038*169}],totalLikes:169,totalViews:1584,sampleSize:1584,durationSeconds:61,cohortCompatible:true,cohortStatus:'acceptance_fixture_only'})});
const store=new PerformanceStore(createMemoryAdapter(s)),authenticate=()=>({kind:'owner'});
const route=createPerformanceRoute({store,authenticate}),extra=createPerformanceExtra({store,authenticate,evidence:{save:async(hash,bytes)=>({sha256:hash,bytes:bytes.length,path:'acceptance-fixture-only'})},env:{GS_COMMAND_SESSION_KEY:'acceptance-fixture-only'}});
const server=http.createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost');if(url.pathname==='/api/gs-command/session'){res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({connected:true}));return;}if(await extra(req,res,url))return;if(await route(req,res,url))return;res.writeHead(404).end();}catch(e){res.writeHead(500).end(JSON.stringify({error:e.message}));}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});const errors=[],checks=[];
try{
  const page=await browser.newPage();page.on('pageerror',e=>errors.push(e.message));
  for(const width of [320,390,430,1440]){
    await page.setViewportSize({width,height:900});await page.goto(base+'/tools/gs-performance/');await page.locator('.performance-table').waitFor();await page.locator('details.legacy-overview > summary').click();await page.getByText('Today in Central Time',{exact:true}).waitFor();
    const size=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:innerWidth}));assert.ok(size.scroll<=size.width+1,JSON.stringify({width,...size}));checks.push('dashboard width '+width);
    await page.screenshot({path:output+'/dashboard-'+width+'.png',fullPage:false});
  }
  for(const tab of ['detail','compare','catalog','sources']){await page.locator('button[data-tab="'+tab+'"]').click();await page.waitForTimeout(100);checks.push('runtime tab '+tab);}
  await page.setViewportSize({width:430,height:932});await page.locator('button[data-tab="resonance"]').click();await page.getByText('Retention · Likes distribution · Ovation · Fan Score',{exact:true}).waitFor();
  assert.equal(await page.locator('.graph-legend').count(),1);for(const value of ['0','3','7','11']){await page.locator('#res-smoothing').selectOption(value);await page.waitForTimeout(100);assert.equal(await page.locator('#res-smoothing').inputValue(),value);}checks.push('four lines + raw/3/7/11 smoothing');
  assert.ok((await page.locator('#tab-resonance').innerText()).includes('Conditional response is a modelled estimate.'));
  const comparisonLabels=await page.locator('svg[aria-label^="Production comparison:"] text').allTextContents();
  assert.ok(comparisonLabels.includes('42s'));assert.ok(comparisonLabels.includes('57s'));assert.ok(comparisonLabels.some(x=>/^[0-9.]+×$/.test(x)));assert.ok(!comparisonLabels.includes('0s'));checks.push('modelled cohort label + sparse absolute-time comparison scales');
  await page.screenshot({path:output+'/resonance-430.png',fullPage:false});
  await page.locator('button[data-tab="manual"]').click();await page.locator('#shot-file').waitFor();
  if(process.env.GS_PERF_TEST_OCR!=='0'){
    const fixture=await browser.newPage({viewport:{width:1000,height:700}});await fixture.setContent('<html><body style="font:48px Arial;background:white;color:black;padding:50px"><h1 style="font-size:38px">ACCEPTANCE FIXTURE</h1><p>Views 83,584</p><p>Likes 169</p><p>Comments 15</p><p>Shares 42</p></body></html>');await fixture.screenshot({path:output+'/ocr-fixture.png'});await fixture.close();
    await page.locator('#shot-file').setInputFiles(output+'/ocr-fixture.png');await page.locator('#shot-pub').selectOption('acceptance_ig');await page.locator('#shot-scope').selectOption('platform_native');await page.locator('#shot-read').click();
    await page.waitForFunction(()=>/Screenshot saved|Already saved|unavailable|failed|error/i.test(document.querySelector('#shot-status').textContent),{timeout:120000});
    const status=await page.locator('#shot-status').textContent();assert.match(status,/Screenshot saved/);
    const current=await store.read();assert.equal(current.screenshots[0].extracted.metrics.views,83584);assert.equal(current.screenshots[0].extracted.metrics.likes,169);checks.push('actual browser OCR + image ingestion exact83584/169');
    await page.locator('#shot-read').click();await page.waitForFunction(()=>/Already saved/.test(document.querySelector('#shot-status').textContent),{timeout:120000});assert.equal((await store.read()).screenshots.length,1);checks.push('same screenshot deduplicated');
  }
  assert.deepEqual(errors,[]);const receipt={schema:'GS-Performance-Browser-Acceptance-2',checks,errors,source:'isolated acceptance fixture; no production metrics changed',atUtc:new Date().toISOString()};await writeFile(output+'/receipt.json',JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
}finally{await browser.close();await new Promise(r=>server.close(r));}
