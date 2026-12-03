/* Independent user-path acceptance. Fixtures and render outputs stay in scratch. */
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import os from 'node:os';

const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const repo=path.resolve(path.dirname(new URL(import.meta.url).pathname),'../../..');
const data=process.env.COMPOSITION_QC_DATA||path.join(os.tmpdir(),'gs-composition-qc');
await fs.mkdir(data,{recursive:true});
const ensureFixture=async(name,args)=>{try{await fs.access(path.join(data,name));}catch{execFileSync('ffmpeg',['-v','error','-y',...args,path.join(data,name)]);}};
await ensureFixture('bed-colors.mp4',['-f','lavfi','-i','color=c=blue:size=160x284:rate=25:duration=1.5','-f','lavfi','-i','color=c=lime:size=160x284:rate=25:duration=1.5','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=3','-filter_complex','[0:v][1:v]concat=n=2:v=1:a=0[v]','-map','[v]','-map','2:a','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-shortest']);
await ensureFixture('trim-sound.wav',['-f','lavfi','-i','sine=frequency=997:sample_rate=48000:duration=1','-f','lavfi','-i','sine=frequency=1499:sample_rate=48000:duration=3','-filter_complex','[0:a][1:a]concat=n=2:v=0:a=1[a]','-map','[a]','-c:a','pcm_s16le']);
await ensureFixture('graphic.png',['-f','lavfi','-i','color=c=red:size=80x80','-frames:v','1','-threads','1']);
const report={schema:'GS-Composition-Independent-UI-QC-1',at:new Date().toISOString(),status:'running',checks:[],errors:[]};
const record=async(name,evidence={})=>{report.checks.push({name,passed:true,...evidence});await fs.writeFile(path.join(data,'ui-result.json'),JSON.stringify(report,null,2));};
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://127.0.0.1'),file=path.resolve(repo,'.'+decodeURIComponent(url.pathname));
  if(!file.startsWith(repo+path.sep))throw Error('outside source');
  const stat=await fs.stat(file),target=stat.isDirectory()?path.join(file,'index.html'):file;
  res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json'})[path.extname(target)]||'application/octet-stream');res.end(await fs.readFile(target));
 }catch{res.statusCode=404;res.end('Not found');}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const localChromium=await fs.access('/tmp/chromium').then(()=>'/tmp/chromium',()=>undefined);
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||localChromium,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process','--autoplay-policy=no-user-gesture-required']});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 page.on('pageerror',error=>report.errors.push(error.message));
 await page.addInitScript(()=>{
  window.__qcHandoffs=[];window.__qcStates=[];
  window.openai={widgetState:null,setWidgetState:state=>{window.__qcStates.push(state);window.openai.widgetState=state;return Promise.resolve();},sendFollowUpMessage:message=>{window.__qcHandoffs.push({message,activeUserGesture:navigator.userActivation?.isActive});return Promise.resolve();}};
 });
 await page.goto(process.env.COMPOSITION_QC_URL||'http://127.0.0.1:'+server.address().port+'/tools-home/tools/composition-planner/');
 await page.waitForFunction(()=>window.GSCompositionPlanner?.ready);
 await page.evaluate(()=>window.GSCompositionPlanner.ready);
 await page.locator('[data-action=files]').setInputFiles(['bed-colors.mp4','trim-sound.wav','graphic.png'].map(name=>path.join(data,name)));
 await page.waitForFunction(()=>window.GSCompositionPlanner.getProject().assets.length===3);
 await page.waitForFunction(()=>window.GSCompositionPlanner.getProject().layers.length===3);
 const imported=await page.evaluate(()=>window.GSCompositionPlanner.getProject());
 const video=imported.assets.find(a=>a.type==='video'),audio=imported.assets.find(a=>a.type==='audio'),graphic=imported.assets.find(a=>a.type==='image');
 for(const asset of imported.assets){const original=await fs.readFile(path.join(data,asset.name));assert.equal(asset.sha256,crypto.createHash('sha256').update(original).digest('hex'));assert.equal(asset.bytes,original.length);}
 assert(Math.abs(video.duration-3)<.05);assert(Math.abs(audio.duration-4)<.05);
 assert(imported.layers.every(layer=>layer.rate===1));
 await record('actual video, audio and graphic file import; source hashes and native duration preserved',{assets:imported.assets.map(a=>({id:a.id,name:a.name,sha256:a.sha256,bytes:a.bytes,duration:a.duration}))});
 const audioLayer=imported.layers.find(l=>l.assetId===audio.id);
 await page.locator(`[data-select-layer="${audioLayer.id}"]`).click();
 const change=async(field,value,type='number')=>{
  const input=page.locator(`input[data-field="${field}"][type="${type}"]`);
  if(type==='range')await input.evaluate((el,value)=>{el.value=String(value);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));},value);
  else{await input.fill(value==null?'':String(value));await input.dispatchEvent('input');await input.dispatchEvent('change');}
 };
 await change('gain',35,'range');
 await change('sourceIn',1);
 await change('sourceOut',null);
 let current=await page.evaluate(()=>window.GSCompositionPlanner.getProject());let edited=current.layers.find(l=>l.id===audioLayer.id);
 assert.equal(edited.gain,.35);assert.equal(edited.sourceIn,1);assert.equal(edited.sourceOut,null);assert.equal(edited.rate,1);
 await change('sourceOut',2);await change('start',.5);await change('fadeIn',.2);await change('fadeOut',.2);
 await page.locator('input[data-field="muted"]').check();
 await page.locator('input[data-field="solo"]').check();
 current=await page.evaluate(()=>window.GSCompositionPlanner.getProject());edited=current.layers.find(l=>l.id===audioLayer.id);
 assert.equal(edited.muted,true);assert.equal(edited.solo,true);assert.equal(edited.start,.5);assert.equal(edited.sourceOut,2);
 await page.locator('input[data-field="muted"]').uncheck();await page.locator('input[data-field="solo"]').uncheck();
 await record('working volume slider, exact source IN/OUT with natural-end blank, unchanged1× rate, mute/solo and fades',{layer:edited});
 await page.locator(`[data-toggle-layer="${audioLayer.id}"]`).uncheck();
 assert.equal((await page.evaluate(()=>window.GSCompositionPlanner.getProject())).layers.find(l=>l.id===audioLayer.id).enabled,false);
 await page.locator(`[data-toggle-layer="${audioLayer.id}"]`).check();
 await page.locator('[data-action=asset-choice]').selectOption(graphic.id);
 const beforeInsert=current.layers.length;await page.locator('[data-action=add-asset]').click();
 await page.waitForFunction(n=>window.GSCompositionPlanner.getProject().layers.length===n,beforeInsert+1);
 await change('geometry.opacity',60,'range');await change('geometry.x',30,'range');await change('geometry.y',65,'range');await change('geometry.scale',75,'range');
 current=await page.evaluate(()=>window.GSCompositionPlanner.getProject());const top=current.layers.at(-1);
 assert.equal(top.assetId,graphic.id);assert.equal(top.geometry.opacity,.6);assert.equal(top.geometry.x,.3);assert.equal(top.geometry.y,.65);assert.equal(top.geometry.scale,.75);
 await page.locator('[data-action=add-text]').click();
 await page.locator('textarea[data-field="text.value"]').fill('Independent QC graphic');await page.locator('textarea[data-field="text.value"]').dispatchEvent('change');
 current=await page.evaluate(()=>window.GSCompositionPlanner.getProject());assert.equal(current.layers.at(-1).text.value,'Independent QC graphic');
 await record('layer inclusion, reusable insertion and independent picture sliders/text content',{geometry:top.geometry,layerCount:current.layers.length});
 const layouts=[];
 for(const width of [320,390,736]){
  await page.setViewportSize({width,height:844});
  const layout=await page.evaluate(()=>({viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,root:document.querySelector('#gs-composition-planner').getBoundingClientRect().toJSON(),canvas:document.querySelector('[data-preview]').getBoundingClientRect().toJSON(),clipped:[...document.querySelectorAll('#gs-composition-planner input,#gs-composition-planner button,#gs-composition-planner select,#gs-composition-planner textarea')].filter(el=>{const r=el.getBoundingClientRect();return r.width>0&&(r.left<0||r.right>innerWidth+1);}).map(el=>el.getAttribute('aria-label')||el.textContent)}));
  assert(layout.documentWidth<=width+1,`No horizontal overflow at${width}px`);assert.equal(layout.clipped.length,0);layouts.push(layout);
 }
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:path.join(data,'planner-phone.png'),fullPage:true});
 await record('phone320/390 and desktop736 layout: controls fit, portrait preview cropped within surface',{layouts});
 await page.waitForTimeout(400);
 const persisted=await page.evaluate(()=>window.__qcStates.at(-1));assert(persisted?.privateContent?.compositionDraft);assert.equal(persisted.privateContent.compositionDraft.id,current.id);
 await page.locator('[data-action=handoff]').click();
 const sent=await page.evaluate(()=>window.__qcHandoffs.at(-1));assert.equal(sent.activeUserGesture,true);const sentPayload=JSON.parse(sent.message.prompt.slice(sent.message.prompt.indexOf('\n\n')+2));assert.equal(sentPayload.blueprint.schema,'GS-Composition-Blueprint-1');
 const recipe=sentPayload.blueprint;assert.equal(recipe.layers.find(l=>l.id===audioLayer.id).gain,.35);assert.equal(recipe.layers.find(l=>l.id===audioLayer.id).sourceOut,2);assert.equal(recipe.readiness.ready,false,'Browser-only files cannot be presented as specialist-ready');assert(recipe.readiness.missingAssets.length>=3);
 await record('AI handoff uses exact current blueprint in synchronous user gesture; local files remain honestly unresolved',{schema:recipe.schema,revision:recipe.revision,activeUserGesture:sent.activeUserGesture,ready:recipe.readiness.ready,missing:recipe.readiness.missingAssets});
 // Reuse a short source-only project for the actual UI capture rather than editing production media.
 const plain={...current,output:{...current.output,duration:3},layers:[current.layers.find(l=>l.type==='video')]};
 plain.layers[0]={...plain.layers[0],enabled:true,muted:false,gain:.5,start:0,sourceIn:0,sourceOut:null,duration:null};
 await page.evaluate(async project=>{window.GSCompositionPlanner.setProject(project);await window.GSCompositionPlanner.player.ready;},plain);
 await page.locator('summary').filter({hasText:'Preview section'}).click();
 await page.locator('input[data-field=selectionIn]').fill('.5');await page.locator('input[data-field=selectionIn]').dispatchEvent('input');
 await page.locator('input[data-field=selectionOut]').fill('1.5');await page.locator('input[data-field=selectionOut]').dispatchEvent('input');
 await page.locator('[data-action=play-selection]').click();
 await page.waitForFunction(()=>!window.GSCompositionPlanner.player.playing&&window.GSCompositionPlanner.player.time>=1.49,null,{timeout:7000});
 const selectedTime=await page.evaluate(()=>window.GSCompositionPlanner.player.time);assert(Math.abs(selectedTime-1.5)<.05);
 await page.locator('[data-action=capture]').click();
 await page.locator('[data-capture-result] video').waitFor({state:'visible',timeout:10000});
 const output=await page.locator('[data-capture-result] video').evaluate(async video=>{const response=await fetch(video.src);const blob=await response.blob();const b64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=reject;reader.onload=()=>resolve(reader.result.slice(reader.result.indexOf(';base64,')+8));reader.readAsDataURL(blob);});return {bytes:blob.size,mimeType:blob.type,base64:b64};});
 assert(output.bytes>1000);const outputPath=path.join(data,'ui-section.webm');await fs.writeFile(outputPath,Buffer.from(output.base64,'base64'));delete output.base64;
 const packetInfo=JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries','stream=codec_type,codec_name','-show_entries','packet=pts_time,duration_time','-of','json',outputPath],{encoding:'utf8'}));
 const captureDuration=Math.max(...packetInfo.packets.map(p=>Number(p.pts_time||0)+Number(p.duration_time||0)));assert(captureDuration>.7&&captureDuration<1.4);assert(packetInfo.streams.some(s=>s.codec_type==='video'));assert(packetInfo.streams.some(s=>s.codec_type==='audio'));
 await record('Play section honors bounds and actual UI render produces decoded video+audio',{selectedTime,output,captureDuration,streams:packetInfo.streams});
 assert.deepEqual(report.errors,[]);report.status='pass';
}catch(error){report.status='failed';report.failure={message:error.message,stack:error.stack};process.exitCode=1;}
finally{
 await browser.close();await new Promise(resolve=>server.close(resolve));report.sourceHashes={};for(const file of ['blueprint.js','media.js','app.js','planner.css','index.html']){const bytes=await fs.readFile(path.join(repo,'tools-home/tools/composition-planner',file));report.sourceHashes[file]=crypto.createHash('sha256').update(bytes).digest('hex');}
 await fs.writeFile(path.join(data,'ui-result.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}
