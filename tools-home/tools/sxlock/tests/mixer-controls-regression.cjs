// Independent native regression: real source media, live PCM and downloaded mixed files.
// Generate make_fixtures.py first. Uses the same local fixture harness as song-section-regression.cjs.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const repo=path.resolve(__dirname,'../../../..'),data=path.resolve(process.env.DATA_DIR||'/tmp/sx-mixer-controls');
fs.mkdirSync(data,{recursive:true});
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const near=(actual,expected,tolerance=.003)=>assert(Math.abs(actual-expected)<tolerance,`${actual} != ${expected} (±${tolerance})`);
const sr=48000;
// Public, reproducible ten-second source, distinct from the original video's soundtrack.
const song=path.join(data,'mixer-controls-source.wav'),header=Buffer.alloc(44),pcm=Buffer.alloc(10*sr*2);
for(let i=0;i<10*sr;i++)pcm.writeInt16LE(Math.round(.12*Math.sin(i/sr*2*Math.PI*733)*32767),i*2);
header.write('RIFF');header.writeUInt32LE(pcm.length+36,4);header.write('WAVEfmt ',8);header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(1,22);header.writeUInt32LE(sr,24);header.writeUInt32LE(sr*2,28);header.writeUInt16LE(2,32);header.writeUInt16LE(16,34);header.write('data',36);header.writeUInt32LE(pcm.length,40);fs.writeFileSync(song,Buffer.concat([header,pcm]));

async function harness(){
 const server=http.createServer((q,s)=>{
  let file=path.resolve(repo,'.'+decodeURIComponent(new URL(q.url,'http://test').pathname));
  if(!file.startsWith(repo+path.sep)){s.writeHead(403).end();return;}
  try{
   if(fs.statSync(file).isDirectory())file=path.join(file,'index.html');const stat=fs.statSync(file);let start=0,end=stat.size-1;
   if(q.headers.range){const m=q.headers.range.match(/bytes=(\d+)-(\d*)/);start=Number(m[1]);if(m[2])end=Number(m[2]);s.statusCode=206;s.setHeader('Content-Range',`bytes ${start}-${end}/${stat.size}`);}
   s.setHeader('Content-Type',/\.m?js$/.test(file)?'text/javascript':file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':file.endsWith('.json')?'application/json':file.endsWith('.mp4')?'video/mp4':'application/octet-stream');
   s.setHeader('Content-Length',end-start+1);s.setHeader('Accept-Ranges','bytes');fs.createReadStream(file,{start,end}).pipe(s);
  }catch{s.writeHead(404).end();}
 }).listen(0,'127.0.0.1');await new Promise(resolve=>server.on('listening',resolve));
 let browser;
 try{browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required',...JSON.parse(process.env.BROWSER_ARGUMENTS_JSON||'[]')]});}
 catch(error){server.close();throw error;}
 const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true});page.setDefaultTimeout(20000);const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 // Observe the real Web Audio graph without changing any route or gain.
 await page.addInitScript(()=>{window.__mixerEdges=[];const connect=AudioNode.prototype.connect;AudioNode.prototype.connect=function(target,...args){window.__mixerEdges.push({source:this,target});return connect.call(this,target,...args);};});
 await page.route('https://api.github.com/repos/**',r=>r.fulfill({contentType:'application/json',body:'[]'}));
 const base='http://127.0.0.1:'+server.address().port;
 return {page,browser,server,base,errors,close:async()=>{await browser.close();server.close();}};
}

(async()=>{
 const h=await harness(),{page}=h,checks=[];
 const hashes=Object.fromEntries(['tools-home/tools/sxlock/index.html','tools-home/tools/sxlock/sxlock.js','tools-home/tools/sxlock/mix-cues.mjs','tools-home/tools/sxlock/visual-placement.mjs','tools-home/tools/sxlock/insertion-editor.css','tools-home/shared/clip-audio.mjs','tools-home/tools/mixer/index.html'].map(file=>[file,crypto.createHash('sha256').update(fs.readFileSync(path.join(repo,file))).digest('hex')]));
 const log=(name,details={})=>{checks.push({name,...details});console.log('PASS '+name);};
 const control=id=>page.locator('#'+id);
 const input=async(id,value,event='change')=>{await control(id).evaluate((el,{value,event})=>{el.value=String(value);el.dispatchEvent(new Event(event,{bubbles:true}));},{value,event});};
 const pause=async()=>{if(await control('video').evaluate(v=>!v.paused))await control('mixerPlay').click();await page.waitForFunction(()=>document.getElementById('video').paused);};
 const seek=async time=>{await pause();await control('video').evaluate((v,time)=>{v.currentTime=time;},time);await page.waitForFunction(time=>{const v=document.getElementById('video');return !v.seeking&&Math.abs(v.currentTime-time)<.002;},time);};
 const start=async time=>{await seek(time);await control('mixerPlay').click();await page.waitForFunction(()=>!document.getElementById('video').paused);};
 async function observeGraph(){await page.evaluate(async()=>{
  const ac=await SxLock.audioContext(),edge=__mixerEdges.find(e=>e.source.mediaElement?.id==='video');
  if(!edge)throw Error('Original video is not connected to Web Audio');
  const master=__mixerEdges.find(e=>e.target===ac.destination)?.source;
  if(!master)throw Error('No real mix output');
  window.__mixerAC=ac;window.__mixerRaw=ac.createAnalyser();window.__mixerMixed=ac.createAnalyser();
  __mixerRaw.fftSize=__mixerMixed.fftSize=4096;edge.source.connect(__mixerRaw);master.connect(__mixerMixed);
 });}
 async function measure(){return page.evaluate(async()=>{
  const begin=__mixerAC.currentTime;await new Promise(resolve=>{function tick(){if(__mixerAC.currentTime-begin>=.13)resolve();else setTimeout(tick,15);}tick();});
  const rms=node=>{const samples=new Float32Array(node.fftSize);node.getFloatTimeDomainData(samples);return Math.sqrt(samples.reduce((sum,v)=>sum+v*v,0)/samples.length);};
  const raw=rms(__mixerRaw),mixed=rms(__mixerMixed);return {time:SxLock.currentTime(),raw,mixed,ratio:raw?mixed/raw:0};
 });}
 async function reopen(state,name){
  const file=path.join(data,name);fs.writeFileSync(file,JSON.stringify(state));await control('loadProject').setInputFiles([]);await control('loadProject').setInputFiles(file);
  await page.waitForFunction(()=>document.getElementById('status').textContent.includes('restored')&&document.getElementById('video').readyState>=2&&!document.getElementById('play').disabled);
  await control('mixerSection').evaluate(el=>el.open=true);
 }
 async function save(button,name){
  await control('exportSection').evaluate(el=>el.open=true);await control(button).click();
  await page.waitForFunction(()=>!SxLock.diagnostics().exportBusy&&!document.getElementById('result').hidden,null,{timeout:120000});
  const ready=page.waitForEvent('download');await control('download').click();await(await ready).saveAs(path.join(data,name));assert(fs.statSync(path.join(data,name)).size>1000);return path.join(data,name);
 }
 try{
  await page.goto(h.base+'/tools-home/tools/sxlock/');await page.waitForFunction(()=>window.SxLock);await page.evaluate(()=>SxLock.ready);
  await control('videoFile').setInputFiles(path.join(data,'fixture_audio_offset.mp4'));
  await page.waitForFunction(()=>document.getElementById('video').readyState>=2&&!document.getElementById('play').disabled&&Math.abs(SxLock.duration()-6.08)<.002);
  await control('mixerSection').evaluate(el=>el.open=true);await observeGraph();
  const original=await page.evaluate(()=>SxLock.snapshot(true));
  const legacy={...original,videoVolume:20,mixer:{effects:30,voice:60},mixCues:[{id:'legacy-bed-effects',start:3,transition:0,bed:80,effects:100}]};
  await reopen(legacy,'mixer-legacy.json');const migrated=await page.evaluate(()=>SxLock.snapshot(true));
  assert.deepEqual(migrated.mixer.cueBase,{bed:.2,effects:.3});assert.equal(migrated.videoVolume,100);assert.equal(migrated.mixer.effects,100);assert.equal(migrated.mixer.voice,60);assert.deepEqual(migrated.mixCues,legacy.mixCues);
  const legacyLevels=[];
  for(const [time,level]of [[1.5,.2],[3.5,.8]]){await start(time);const actual=await measure();assert(actual.raw>.01,'Fixture unexpectedly silent');near(actual.ratio,level,.025);legacyLevels.push(actual);await pause();}
  log('Legacy portable project migrates once and preserves actual pre/post-cue bed PCM',{legacyLevels});
  await reopen(migrated,'mixer-migrated.json');const twice=await page.evaluate(()=>SxLock.snapshot());assert.equal(twice.videoVolume,100);assert.deepEqual(twice.mixer.cueBase,{bed:.2,effects:.3});
  await start(3.1);const masterLevels=[];
  for(const [slider,expected]of [[100,.8],[50,.4],[0,0]]){await input('bed',slider,'input');const value=await measure();near(value.ratio,expected,.025);masterLevels.push({slider,...value});}
  await pause();log('Real master slider attenuates existing cue while playback continues, including mute',{masterLevels});

  // Restore a new-model composition: default cue baseline1, bed silent, added sound with one50% cue.
  const fresh={...original,videoVolume:0,mixer:{effects:100,voice:100,cueBase:{bed:1,effects:1},visualCues:true},mixCues:[{id:'added-half',start:3,transition:0,effects:50}]};
  await reopen(fresh,'mixer-fresh.json');await control('audioFiles').setInputFiles(song);
  await page.waitForFunction(()=>[...SxLock.sounds.values()].some(s=>s.name==='mixer-controls-source.wav'));
  const soundId=await page.evaluate(()=>[...SxLock.sounds.values()].find(s=>s.name==='mixer-controls-source.wav').id);
  await page.evaluate(id=>SxLock.openSheet(id),soundId);await control('sheetEditor').waitFor({state:'visible'});
  assert.match(await control('effectVideoDuration').textContent(),/6\.080 s/);assert.match(await control('effectSourceDuration').textContent(),/10\.000 s/);
  await input('effectStart',1);await control('effectFitVideoEnd').click();near(Number(await control('effectDuration').inputValue()),5.08);near(Number(await control('effectSourceEnd').inputValue()),5.08);near(Number(await control('effectRate').inputValue()),1);
  assert.match(await control('effectEndHint').textContent(),/6\.080 s/);
  const layout=[];
  for(const width of [320,390,430]){
   await page.setViewportSize({width,height:844});await page.locator('.gs-precision[data-for="effectVolume"]').scrollIntoViewIfNeeded();
   const geometry=await page.evaluate(()=>{const items=[document.querySelector('.gs-precision[data-for="effectVolume"]'),document.getElementById('effectVolumePlay')];return {overflow:document.getElementById('effectSheet').scrollWidth-document.getElementById('effectSheet').clientWidth,rects:items.map(el=>{const r=el.getBoundingClientRect();return {id:el.id||el.dataset.for,x:r.x,y:r.y,width:r.width,height:r.height};})};});
   assert(geometry.overflow<=1,'Insertion panel horizontal overflow at'+width);
   for(const rect of geometry.rects){assert(rect.x>=-1&&rect.x+rect.width<=width+1,'Volume/play outside phone width');assert(rect.y>=0&&rect.y+rect.height<=844,'Volume/play requires another scroll');}
   await control('effectVolumePlay').click();await page.waitForFunction(()=>SxLock.diagnostics().auditions===1);assert.equal(await control('effectVolumePlay').getAttribute('aria-pressed'),'true');await control('effectVolumePlay').click();await page.waitForFunction(()=>SxLock.diagnostics().auditions===0);
   layout.push({width,...geometry});await page.screenshot({path:path.join(data,'mixer-insertion-'+width+'.png')});
  }
  log('Known video/source/end seconds, exact same-speed trim and nearby selection playback on phone widths',{layout});
  await input('effectStart',0);await input('effectOffset',0);await control('effectSourceNaturalEnd').click();await input('effectDuration',6.08);await input('effectVolume',100,'input');await control('applyEffect').click();await control('effectSheet').waitFor({state:'hidden'});

  // A real video insertion must follow the same Added master as an imported sound.
  await seek(0);await control('openToolbox').click();await control('toolboxFiles').setInputFiles(path.join(data,'fixture_landscape.mp4'));
  await page.getByRole('button',{name:'Overlay fixture_landscape.mp4',exact:true}).click();
  await page.getByRole('button',{name:'Edit insertion fixture_landscape.mp4',exact:true}).first().click();
  await control('visualAudio').evaluate(el=>el.open=true);await input('visualVolume',100);
  assert.match(await control('visualDurationHint').textContent(),/6\.080 s/);await control('visualClose').click();await control('toolboxSheet').evaluate(el=>{if(el.open)el.close();});
  await control('mixerSection').evaluate(el=>el.open=true);
  const addedLevels=[];
  // Both sine sources have constant amplitude; sampling across unrelated phase windows is stable.
  await start(3.2);
  await page.waitForFunction(()=>{const v=document.querySelector('.sx-visual-item video');return v&&v.readyState>=2&&!v.paused&&!v.seeking&&Math.abs(v.currentTime-SxLock.currentTime())<.2;});
  for(const slider of [100,50,0]){await input('effectsBus',slider,'input');const value=await measure();addedLevels.push({slider,...value});}
  await pause();assert(addedLevels[0].mixed>.025,'Added sources were not actually audible');near(addedLevels[1].mixed/addedLevels[0].mixed,.5,.035);assert(addedLevels[2].mixed<.00001,'Added master0 leaked sound');
  log('Inserted-video sound and imported music share actual Added master across a cue',{addedLevels});

  const mixerLayout=[];
  for(const width of [320,390,430]){
   await page.setViewportSize({width,height:844});await page.locator('.gs-precision[data-for="effectsBus"]').scrollIntoViewIfNeeded();
   const box=await control('mixerPlay').boundingBox();assert(box.x>=0&&box.x+box.width<=width+1&&box.y>=0&&box.y+box.height<=844,'Mixer Play is not reachable beside levels at'+width);
   await control('mixerPlay').click();await page.waitForFunction(()=>!document.getElementById('video').paused);await control('mixerPlay').click();await page.waitForFunction(()=>document.getElementById('video').paused);
   mixerLayout.push({width,box});await page.screenshot({path:path.join(data,'mixer-levels-'+width+'.png')});
  }
  log('Mixer playback is visible and clickable while adjusting levels on320/390/430px',{mixerLayout});

  // Actual export handlers: compare independently decoded PCM from the same composition.
  const exported=[];
  for(const level of [100,50,0]){await input('effectsBus',level,'input');exported.push(await save('exportWav','mixer-added-'+level+'.wav'));}
  await input('effectsBus',50,'input');const mp4=await save('exportVideo','mixer-added-half.mp4');
  const decode=file=>{const bytes=execFileSync('ffmpeg',['-v','error','-i',file,'-map','0:a:0','-af','pan=mono|c0=c0','-ar',String(sr),'-f','f32le','-'],{maxBuffer:16*1024*1024});return new Float32Array(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));};
  const rms=(samples,a,b)=>{const slice=samples.subarray(Math.round(a*sr),Math.round(b*sr));assert(slice.length>0);return Math.sqrt(slice.reduce((sum,v)=>sum+v*v,0)/slice.length);};
  const decoded=exported.map(decode),videoPCM=decode(mp4),measurements=[];
  for(const [from,to]of [[1.3,1.8],[3.3,3.8],[5.3,5.8]]){const full=rms(decoded[0],from,to),half=rms(decoded[1],from,to),silent=rms(decoded[2],from,to),video=rms(videoPCM,from,to);assert(full>.02);near(half/full,.5,.015);assert(silent<.000001,'WAV master mute leaked');near(video/half,1,.08);measurements.push({from,to,full,half,silent,video});}
  const info=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',mp4],{encoding:'utf8'}));const picture=info.streams.find(s=>s.codec_type==='video');assert.equal(Number(picture.nb_frames),152);near(Number(picture.duration),6.08);
  const portable=await page.evaluate(()=>SxLock.snapshot(true));assert.equal(portable.mixer.effects,50);assert.deepEqual(portable.mixer.cueBase,{bed:1,effects:1});
  // Older overlays bypassed the Effects cues. Preserve that audible mix on migration.
  const legacyVisual={...portable,videoVolume:0,mixer:{effects:20,voice:100}};
  await reopen(legacyVisual,'mixer-legacy-visual.json');const legacyVisualState=await page.evaluate(()=>SxLock.snapshot());
  assert.equal(legacyVisualState.mixer.visualCues,false);assert.deepEqual(legacyVisualState.mixer.cueBase,{bed:0,effects:.2});assert.equal(legacyVisualState.mixer.effects,100);
  const legacyPCM=decode(await save('exportWav','mixer-legacy-visual.wav'));
  const amplitude=(samples,a,b,frequency)=>{const from=Math.round(a*sr),to=Math.round(b*sr);let real=0,imaginary=0;for(let i=from;i<to;i++){const phase=i/sr*frequency*2*Math.PI;real+=samples[i]*Math.cos(phase);imaginary+=samples[i]*Math.sin(phase);}return 2*Math.hypot(real,imaginary)/(to-from);};
  const legacyVisualLevels=[1.3,3.3].map(a=>({at:a,overlay:amplitude(legacyPCM,a,a+.5,480),music:amplitude(legacyPCM,a,a+.5,733)}));
  assert(legacyVisualLevels[0].overlay>.09,'Legacy overlay was attenuated by old Effects base');near(legacyVisualLevels[1].overlay/legacyVisualLevels[0].overlay,1,.04);near(legacyVisualLevels[1].music/legacyVisualLevels[0].music,2.5,.08);
  await input('effectsBus',0,'input');await start(3.1);const legacyMute=await measure();assert(legacyMute.mixed<.00001,'Legacy visual route bypassed new master mute');await pause();
  log('Legacy enabled-video audio keeps its old mix while the new master can mute every added source',{legacyVisualLevels,legacyMute});
  await reopen(portable,'mixer-portable.json');assert.equal(await control('effectsBus').inputValue(),'50');assert.deepEqual(await page.evaluate(()=>SxLock.snapshot().mixCues),fresh.mixCues);
  await page.waitForFunction(()=>document.getElementById('recoveryStatus').textContent.startsWith('Saved locally'));await page.reload();await page.waitForFunction(()=>window.SxLock);await page.evaluate(()=>SxLock.ready);assert.equal((await page.evaluate(()=>SxLock.snapshot())).mixer.effects,50);assert.deepEqual((await page.evaluate(()=>SxLock.snapshot())).mixer.cueBase,{bed:1,effects:1});
  log('Native WAV/MP4 use master levels before/after cues; portable and local reopen preserve levels',{measurements});

  // The existing dedicated Mixer uses the same source/mix helpers and now renders.
  await page.goto(h.base+'/tools-home/tools/mixer/');await page.waitForFunction(()=>window.ProductionMixer);await page.evaluate(()=>ProductionMixer.ready);
  await control('videoFile').setInputFiles(path.join(data,'fixture_audio_offset.mp4'));
  await page.waitForFunction(()=>ProductionMixer.snapshot().tracks.some(t=>t.id==='bed'));
  const trackIndex=await page.evaluate(()=>ProductionMixer.snapshot().tracks.findIndex(t=>t.id!=='bed'));
  await control('file'+trackIndex).setInputFiles(song);
  await page.waitForFunction(i=>document.getElementById('limit'+i).textContent.includes('6.080 s')&&document.getElementById('limit'+i).textContent.includes('10.000 s'),trackIndex);
  await control('start'+trackIndex).evaluate(el=>el.closest('details').open=true);
  await input('start'+trackIndex,1,'change');await input('offset'+trackIndex,2,'change');await control('fit'+trackIndex).click();
  const settings=await page.evaluate(()=>toolsHubState()),track=settings.tracks[trackIndex];near(track.sourceOut-track.offset,5.08);near(track.rate,1);assert.equal(settings.version,'3.0');assert.equal(settings.automaticDucking.enabled,false);
  await input('bed',40,'input');near((await page.evaluate(()=>toolsHubState())).tracks.find(t=>t.id==='bed').volume,40,.0001);
  await input('bed',0,'input');near((await page.evaluate(()=>toolsHubState())).tracks.find(t=>t.id==='bed').volume,0,.0001);
  for(const width of [320,390,430]){await page.setViewportSize({width,height:844});await control('vol'+trackIndex).scrollIntoViewIfNeeded();const a=await control('vol'+trackIndex).boundingBox(),play=control('vol'+trackIndex).locator('xpath=ancestor::div[contains(@class,"level-row")]').locator('[data-mix-play]'),b=await play.boundingBox();assert(a.x>=0&&a.x+a.width<=width+1&&b.x>=0&&b.x+b.width<=width+1);assert(Math.abs(b.y-a.y)<130,'Track play is far from volume');await play.click();await page.waitForFunction(()=>ProductionMixer.diagnostics().playing);await play.click();await page.waitForFunction(()=>!ProductionMixer.diagnostics().playing);}
  assert.match(await control('clock').textContent(),/6\.080 s/);
  log('Dedicated Mixer exposes exact lengths, same-speed end trim, nearby playback and source-bound manual masters');
  assert.deepEqual(h.errors,[]);const result={status:'PASS',hashes,checks,errors:h.errors,limits:['Synthetic public media and Chromium phone viewports only; no physical-phone or subjective listening claim.','No owner source, saved browser project, account or provider media is read or changed.','Unrelated online library discovery is stubbed empty.','Older R50 clients ignore R51 mixer cueBase/visualCues metadata. Reopening an R51-saved project in R50 can alter its sound; retain the pre-upgrade project for rollback.']};fs.writeFileSync(path.join(data,'mixer-controls-review.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
 }catch(error){fs.writeFileSync(path.join(data,'mixer-controls-failure.json'),JSON.stringify({error:error.stack,checks,errors:h.errors},null,2));await page.screenshot({path:path.join(data,'mixer-controls-failure.png')}).catch(()=>{});throw error;}
 finally{await h.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
