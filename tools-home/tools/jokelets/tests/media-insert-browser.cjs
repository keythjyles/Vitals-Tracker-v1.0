const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../../../..'),temporary=fs.mkdtempSync(path.join(os.tmpdir(),'jokelets-insert-'));
const video=path.join(temporary,'GS_INSERT_VIDEO.mp4'),sound=path.join(temporary,'GS_INSERT_SOUND.wav'),image=path.join(temporary,'GS_INSERT_IMAGE.png');
function ffmpeg(args){const result=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-y',...args],{encoding:'utf8'});if(result.status!==0)throw Error(result.stderr);}
ffmpeg(['-f','lavfi','-i','color=c=0x336699:s=96x160:r=25:d=2','-f','lavfi','-i','sine=frequency=440:duration=2','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-shortest',video]);
ffmpeg(['-f','lavfi','-i','sine=frequency=880:duration=2','-c:a','pcm_s16le',sound]);
ffmpeg(['-f','lavfi','-i','color=c=yellow:s=96x64','-frames:v','1',image]);
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.mp4':'video/mp4','.wav':'audio/wav','.png':'image/png','.jpg':'image/jpeg'};
const server=http.createServer((req,res)=>{
 const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname),file=path.resolve(root,'.'+pathname);
 if(!file.startsWith(root+path.sep)&&file!==root){res.writeHead(403);return res.end();}
 let source=file;try{if(fs.statSync(source).isDirectory())source=path.join(source,'index.html');const size=fs.statSync(source).size,range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);res.setHeader('Content-Type',types[path.extname(source)]||'application/octet-stream');res.setHeader('Accept-Ranges','bytes');if(range){const start=Number(range[1]),end=Math.min(Number(range[2])||size-1,size-1);res.writeHead(206,{'Content-Range':`bytes ${start}-${end}/${size}`,'Content-Length':end-start+1});fs.createReadStream(source,{start,end}).pipe(res);}else{res.writeHead(200,{'Content-Length':size});fs.createReadStream(source).pipe(res);}}catch{res.writeHead(404);res.end();}
});
const results={tests:[],physicalPhone:'Not exercised',cloudWrites:'None; isolated browser fixture only'};
let browser,ordinaryDraftKey,ordinaryDraftText;
async function transfer(page,pick){
 const dialog=page.locator('.gs-media-insert-dialog');await dialog.waitFor({state:'visible'});
 const popupPromise=page.waitForEvent('popup');await dialog.getByRole('button',{name:pick,exact:true}).click();const popup=await popupPromise;
 await popup.waitForURL(/mediaInsert=/);
 await popup.waitForFunction(()=>{try{const key=document.documentElement.dataset.caplockDraftKey,id=new URL(location.href).searchParams.get('mediaInsert'),draft=JSON.parse(localStorage.getItem(key)||'null');return draft?.mediaInsertOrigin?.id===id&&draft.clips?.length>0;}catch{return false;}});
 const received=await popup.evaluate(async()=>{const id=new URL(location.href).searchParams.get('mediaInsert'),draftKey=document.documentElement.dataset.caplockDraftKey;const {readMediaInsert}=await import('/tools-home/shared/media-insert.mjs?v=1');const value=await readMediaInsert(id);return {record:{...value,blob:undefined},draftKey,draft:JSON.parse(localStorage.getItem(draftKey))};});
 assert.notEqual(received.draftKey,ordinaryDraftKey);assert.equal(received.draft.mediaInsertOrigin.sha256,received.record.sha256);
 assert.equal(await page.evaluate(key=>localStorage.getItem(key),ordinaryDraftKey),ordinaryDraftText);
 await popup.close();return received.record;
}
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}`;
 const browserArgs=process.env.BROWSER_ARGUMENTS_JSON?JSON.parse(process.env.BROWSER_ARGUMENTS_JSON):['--no-sandbox','--disable-gpu','--autoplay-policy=no-user-gesture-required'];
 if(!Array.isArray(browserArgs)||browserArgs.some(arg=>typeof arg!=='string'))throw Error('BROWSER_ARGUMENTS_JSON must be an array of browser arguments.');
 browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE||process.env.CHROMIUM_PATH||undefined,args:browserArgs});
 const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto(base+'/tools-home/tools/mixer/');
 const ordinary=await context.newPage();await ordinary.goto(base+'/tools-home/tools/caplock/');await ordinary.waitForFunction(()=>!!document.documentElement.dataset.caplockDraftKey);
 ordinaryDraftKey=await ordinary.evaluate(async()=>{const key=document.documentElement.dataset.caplockDraftKey,{createProject}=await import('/tools-home/tools/caplock/core.mjs');const existing=createProject();existing.protocol.text='Existing ordinary composition must survive specialist handoffs.';localStorage.setItem(key,JSON.stringify(existing));return key;});
 await ordinary.close();ordinaryDraftText=await page.evaluate(key=>localStorage.getItem(key),ordinaryDraftKey);assert.match(ordinaryDraftText,/Existing ordinary composition/);
 await page.evaluate(()=>ProductionMixer.ready);
 await page.locator('#videoFile').setInputFiles(video);await page.waitForFunction(()=>ProductionMixer.snapshot().tracks.some(t=>t.id==='bed'));
 const scoreIndex=await page.evaluate(()=>ProductionMixer.snapshot().tracks.findIndex(t=>t.id!=='bed'));
 await page.locator('#file'+scoreIndex).setInputFiles(sound);await page.waitForFunction(()=>ProductionMixer.diagnostics().loaded.length===2);
 await page.evaluate(async()=>{const r=ProductionMixer.snapshot();r.tracks.find(t=>t.id==='bed').volume=65;const tr=r.tracks.find(t=>t.id!=='bed');Object.assign(tr,{volume:35,startSeconds:.2,offset:.1,sourceOut:1.6,fadeIn:.3,fadeOut:.2});await ProductionMixer.applyRecipe(r);ProductionMixer.seek(.8);});
 await page.locator('#compositionInsert button').click();const mixer=await transfer(page,'Sound source · GS_INSERT_SOUND.wav');
 const track=mixer.checkpoint.tracks.find(t=>t.id!=='bed');
 assert.equal(mixer.sha256,hash(sound));assert.equal(mixer.origin.toolId,'GS-TOOL-MIXER');assert.equal(mixer.origin.sourceKind,'original');assert.equal(mixer.seconds,.8);assert.equal(mixer.frame,20);assert.equal(mixer.checkpoint.videoVolume,65);assert.equal(track.volume,35);assert.equal(track.offset,.1);assert.equal(mixer.checkpoint.rendered,false);
 assert.equal(await page.locator('#vol'+scoreIndex).inputValue(),'35');assert.equal(await page.locator('#bed').inputValue(),'65');results.tests.push('Mixer actual audio File/hash, captured .8s, native mix checkpoint and unchanged levels');

 await page.goto(base+'/tools-home/tools/jokelets/');await page.waitForFunction(()=>!document.getElementById('sync').textContent.includes('Opening'));
 await page.locator('#addJoke').setInputFiles(video);await page.locator('#uploadConfirm').click();await page.locator('#assetDialog').waitFor({state:'hidden'});
 await page.locator('#search').fill('GS INSERT VIDEO');
 let card=page.locator('#cards .card').filter({has:page.getByRole('heading',{name:'GS INSERT VIDEO',exact:true})});
 await card.locator('[data-compose]').click();const assembly=await transfer(page,'Source · GS INSERT VIDEO');
 assert.equal(assembly.sha256,hash(video));assert.equal(assembly.origin.toolId,'GS-TOOL-JOKELET-ASSEMBLY');assert.equal(assembly.origin.sourceKind,'original');assert.equal(assembly.checkpoint.rendered,false);assert.equal(await page.locator('#reviewApproved').isChecked(),false);results.tests.push('Assembly selected source/hash, unrendered sequence checkpoint, approval unchanged');

 await page.goto(base+'/tools-home/tools/jokelets/factory.html');await page.locator('#files').waitFor({state:'attached'});await page.waitForFunction(()=>!document.getElementById('files').disabled);
 await page.locator('#files').setInputFiles([sound,image]);await page.locator('#confirmImport').click();await page.locator('#importDialog').waitFor({state:'hidden'});
 const before=await page.evaluate(()=>{const s=JSON.parse(localStorage.getItem('GS-jokelet-library-v1'));return JSON.stringify({factory:s.factory,selected:s.selected});});
 for(const [name,file]of [['GS_INSERT_IMAGE',image],['GS_INSERT_SOUND',sound]]){
  await page.locator('#search').fill(name);card=page.locator('#mediaCards .card').filter({has:page.getByRole('heading',{name,exact:true})});await card.locator('[data-compose]').click();const value=await transfer(page,'Source · '+name);
  assert.equal(value.sha256,hash(file));assert.equal(value.origin.toolId,'GS-TOOL-FACTORY');assert.equal(value.origin.sourceKind,'original');assert.equal(value.checkpoint.rendered,false);assert.equal(value.checkpoint.selectedAsset.name,name);results.tests.push('Factory exact '+name+' source/hash and preserved wizard selection');
 }
 const after=await page.evaluate(()=>{const s=JSON.parse(localStorage.getItem('GS-jokelet-library-v1'));return JSON.stringify({factory:s.factory,selected:s.selected});});assert.equal(after,before);
 await page.setViewportSize({width:320,height:740});const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);assert.equal(overflow,false);results.tests.push('Factory native layout remains within 320px viewport');
 assert.deepEqual(errors,[]);results.applicationErrors=errors;results.passed=results.tests.length;console.log(JSON.stringify(results,null,2));
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await browser?.close();await new Promise(resolve=>server.close(resolve));fs.rmSync(temporary,{recursive:true,force:true});});
