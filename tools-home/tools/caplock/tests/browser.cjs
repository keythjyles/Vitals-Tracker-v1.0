const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');const fs=require('node:fs/promises');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required'],...(process.env.LIVE_URL&&process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY}}:{})});
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,ignoreHTTPSErrors:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());const cleanBase=process.env.LIVE_URL||'http://127.0.0.1:8766/tools-home/tools/caplock/';const legacyURL=new URL(cleanBase);legacyURL.searchParams.set('legacy','1');const base=legacyURL.href;await require('./layer-zero-browser.cjs')(browser,cleanBase);await require('./timeline-tail-browser.cjs')(browser,cleanBase);await page.goto(base);
 await require('./color-pass-browser.cjs')(browser,cleanBase);
 await require('./mixed-insert-browser.cjs')(browser,cleanBase);
 await require('./cloud-insert-browser.cjs')(browser,cleanBase);
 assert.equal(await page.locator('#playerDock').isVisible(),true);assert.equal(await page.locator('#nativeTools').isVisible(),false);assert.equal(await page.locator('#scriptPage').isVisible(),false);assert.equal(await page.locator('#segment').isDisabled(),true);assert.equal(await page.locator('#showNative').isDisabled(),true);
 // Restore legacy text-caption data without activating it or losing its history.
 const {createProject,phrase}=await import('../core.mjs');const legacy=createProject();legacy.nativeCaptions=true;legacy.protocol={text:'GLOBAL FIRE LOOK',approved:true};legacy.captions=[phrase('Make this look bold.'),phrase('Then reveal the rest.',{useProtocol:false,direction:'Independent watercolor'})];
 await page.locator('#projectFile').setInputFiles({name:'legacy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(legacy))});await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project restored'));
 assert.equal(await page.locator('.caption').count(),0);assert.equal(await page.locator('#showNative').isChecked(),false);assert.equal(await page.locator('#dockGrip').isVisible(),true);
 await page.locator('#videoFile').setInputFiles('/tmp/caplock-fixtures/source25.mp4');await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Source loaded'));assert.equal(await page.locator('#dockGrip').isVisible(),true);
 // Create a real alpha WebM in the browser; decoding must leave transparent corners.
 const bytes=await page.evaluate(async()=>{const c=document.createElement('canvas');c.width=180;c.height=100;const ctx=c.getContext('2d');const stream=c.captureStream(25);const rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp9'});const chunks=[];rec.ondataavailable=e=>chunks.push(e.data);const done=new Promise(r=>rec.onstop=r);rec.start();for(let i=0;i<30;i++){ctx.clearRect(0,0,180,100);ctx.fillStyle='#ff0000';ctx.fillRect(50,25,80,50);await new Promise(r=>setTimeout(r,40));}rec.stop();await done;stream.getTracks().forEach(t=>t.stop());return [...new Uint8Array(await new Blob(chunks).arrayBuffer())];});
 await page.locator('#overlayFile').setInputFiles({name:'alpha-test.webm',mimeType:'video/webm',buffer:Buffer.from(bytes)});await page.waitForFunction(()=>document.querySelectorAll('.media-layer').length===1);await page.locator('.media-layer video').waitFor();
 await page.locator('#clipTimeline .item-open').first().click();assert.equal(await page.locator('#video').evaluate(v=>v.paused),true);assert.equal(await page.locator('#clipProperties').evaluate(e=>e.open),true);assert.equal(await page.locator('#clipRotation').isDisabled(),true);await page.locator('#rotateMode').click();await page.locator('#clipTimeline .item-open').first().click();await page.locator('#clipRotation').fill('23');await page.locator('#applyClip').click();assert.match(await page.locator('.media-layer').getAttribute('style'),/rotate\(23deg\)/);await page.locator('#viewMode').click();assert.equal(await page.locator('#clipRotation').isDisabled(),true);await page.locator('#square').click();assert.match(await page.locator('.media-layer').getAttribute('style'),/rotate\(0deg\)/);
 await page.waitForFunction(()=>document.querySelector('.media-layer video').readyState>=2);const alpha=await page.locator('.media-layer video').evaluate(v=>{const c=document.createElement('canvas');c.width=180;c.height=100;const x=c.getContext('2d');x.drawImage(v,0,0);return {corner:x.getImageData(2,2,1,1).data[3],center:x.getImageData(80,50,1,1).data[3]}});assert.equal(alpha.corner,0);assert.equal(alpha.center,255);
 await page.locator('#clipX').fill('40');await page.locator('#clipWidth').fill('65');await page.locator('#applyClip').click();await page.locator('#closeClipProperties').click();await page.locator('#layerUndo').click();assert.equal(await page.locator('#clipX').inputValue(),'50');await page.locator('#layerRedo').click();assert.equal(await page.locator('#clipX').inputValue(),'40');
 await page.locator('#railMove').click();await page.locator('.media-layer').scrollIntoViewIfNeeded();const box=await page.locator('.media-layer').boundingBox();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width/2+20,box.y+box.height/2+5);await page.mouse.up();assert.notEqual(await page.locator('#clipX').inputValue(),'40');assert.equal(await page.locator('#clipRotation').inputValue(),'0');await page.locator('#layerUndo').click();assert.equal(await page.locator('#clipX').inputValue(),'40');
 await page.locator('#play').click();await page.waitForTimeout(160);assert.equal(await page.locator('#video').evaluate(v=>v.paused),false);await page.locator('#play').click();assert.equal(await page.locator('#video').evaluate(v=>v.paused),true);assert.equal(await page.locator('.media-layer video').evaluate(v=>v.paused),true);await page.locator('#play').click();assert.equal(await page.locator('#video').evaluate(v=>v.paused),false);await page.locator('#play').click();await page.locator('#next').click();await page.locator('#prev').click();
 await page.locator('#toStart').click();assert.equal(await page.locator('#video').evaluate(v=>v.paused),true);assert.equal(await page.locator('#clock').textContent(),'F0 · 0:00.000 · 25 fps');const matrixBox=await page.locator('#itemMatrix').boundingBox();await page.locator('#itemMatrix').click({position:{x:matrixBox.width/2,y:matrixBox.height/2}});assert.equal(await page.locator('#video').evaluate(v=>v.paused),true);assert.equal(await page.locator('#video').evaluate(v=>v.currentTime),0);await page.locator('[data-for=seek] input').fill('30');await page.getByRole('button',{name:'Go to frame',exact:true}).click();assert.ok(await page.locator('#video').evaluate(v=>v.currentTime)>1);await page.locator('#toItemStart').click();assert.equal(await page.locator('#clock').textContent(),'F0 · 0:00.000 · 25 fps');const layout=await page.evaluate(()=>{const a=document.querySelector('#viewport').getBoundingClientRect(),b=document.querySelector('.rail').getBoundingClientRect(),s=document.querySelector('#scene').getBoundingClientRect();return {right:b.left>=a.right,ratio:s.width/s.height,overflow:document.documentElement.scrollWidth>innerWidth}});assert.ok(layout.right);assert.ok(Math.abs(layout.ratio-9/16)<.005);assert.equal(layout.overflow,false);
 // Scripted control events and restored nativeCaptions:true cannot unlock built-in rendering.
 await page.evaluate(()=>{const input=document.querySelector('#showNative');input.checked=true;input.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#segment').dispatchEvent(new MouseEvent('click',{bubbles:true}));document.querySelector('#backScript').dispatchEvent(new MouseEvent('click',{bubbles:true}));});
 assert.equal(await page.locator('.caption').count(),0);assert.equal(await page.locator('#nativeTools').isVisible(),false);assert.equal(await page.locator('#scriptPage').isVisible(),false);assert.equal(await page.locator('#railImport').isEnabled(),true);
 await page.locator('summary').filter({hasText:'Save, recover'}).click();const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);const p=JSON.parse(await fs.readFile(await download.path(),'utf8'));assert.equal(p.clips.length,1);assert.equal(p.clips[0].rotation,0);assert.equal(p.clips[0].x,40);assert.equal(p.protocol.approved,true);assert.equal(p.captions[1].useProtocol,false);assert.equal(p.nativeCaptions,true);assert.equal(p.captions.length,2);assert.equal(p.captions[0].text,legacy.captions[0].text);
 await page.locator('#projectFile').setInputFiles({name:'layers.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(p))});await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project restored'));assert.match(await page.locator('#clipTimeline').textContent(),/reconnect media/);assert.equal(await page.locator('#clipX').inputValue(),'40');await page.locator('#clipTimeline .item-open').first().click();assert.equal(await page.locator('#clipX').inputValue(),'40');await page.locator('#closeClipProperties').click();
 await page.locator('#overlayFile').setInputFiles({name:'alpha-test.webm',mimeType:'video/webm',buffer:Buffer.from(bytes)});await page.waitForFunction(()=>document.querySelectorAll('.media-layer').length===1);assert.equal(await page.locator('#clipTimeline .item-open').count(),1);assert.equal(await page.locator('#clipX').inputValue(),'40');
 await page.locator('#clipTimeline .item-open').first().click();await page.locator('#removeClip').click();assert.equal(await page.locator('#clipTimeline .item-open').count(),0);await page.locator('#layerUndo').click();assert.equal(await page.locator('#clipTimeline .item-open').count(),1);assert.equal(await page.locator('.media-layer').isVisible(),true);
 await page.locator('#videoFile').setInputFiles('/tmp/caplock-fixtures/source25.mp4');await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Source loaded'));await page.locator('#play').click();assert.equal(await page.locator('#video').evaluate(v=>v.paused),false);await page.locator('#overlayFile').setInputFiles({name:'second-layer.webm',mimeType:'video/webm',buffer:Buffer.from(bytes)});await page.waitForFunction(()=>document.querySelectorAll('#clipTimeline .item-open').length===2);assert.equal(await page.locator('#video').evaluate(v=>v.paused),true);assert.equal(await page.locator('#itemCount').textContent(),'2');await page.locator('#clipTimeline .item-open').nth(1).click();assert.equal(await page.locator('#clipName').inputValue(),'second-layer.webm');await page.locator('#closeClipProperties').click();await page.getByRole('button',{name:'Remove second-layer.webm',exact:true}).click();assert.equal(await page.locator('#clipTimeline .item-open').count(),1);
 assert.equal(await page.locator('#nativeTools').isVisible(),false);assert.equal(await page.locator('#segment').isDisabled(),true);
 await page.screenshot({path:'/tmp/caplock-fixtures/r2-transcript.png',fullPage:true});assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,errors,layout,alpha,compositorFirst:true,compactRows:true,propertiesSheet:true,pausedStartAndSeek:true,builtInCaptioningLocked:true,legacyTextPreserved:true,rotationOptIn:true,squareReset:true,clipRecovery:true,playPauseResume:true},null,2));
 const aspectPage=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});const aspectErrors=[];aspectPage.on('pageerror',e=>aspectErrors.push(e.message));
 await aspectPage.addInitScript(()=>localStorage.setItem('gs_previewlock_key','disposable-ci-fixture-only'));
 const entries=[{'.tag':'file',name:'source25.mp4',path_display:'/ci/source25.mp4'},{'.tag':'file',name:'alpha-test.webm',path_display:'/ci/alpha-test.webm'}];
 await aspectPage.route('https://gs-previewlock-api.onrender.com/**',async route=>{const u=new URL(route.request().url());const headers={'access-control-allow-origin':'*','access-control-allow-headers':'authorization'};if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});const body=u.pathname==='/api/assets'?{entries}:{url:new URL('/ci-media/'+u.searchParams.get('path').split('/').pop(),base).href};await route.fulfill({status:200,headers,contentType:'application/json',body:JSON.stringify(body)});});
 await aspectPage.route('**/ci-media/**',async route=>{const alpha=route.request().url().endsWith('.webm'),body=alpha?Buffer.from(bytes):await fs.readFile('/tmp/caplock-fixtures/source25.mp4'),range=route.request().headers().range,match=/bytes=(\d+)-(\d*)/.exec(range||'');if(match){const start=Number(match[1]),end=match[2]?Math.min(Number(match[2]),body.length-1):body.length-1;return route.fulfill({status:206,headers:{'accept-ranges':'bytes','content-range':`bytes ${start}-${end}/${body.length}`},contentType:alpha?'video/webm':'video/mp4',body:body.subarray(start,end+1)});}await route.fulfill({status:200,headers:{'accept-ranges':'bytes'},contentType:alpha?'video/webm':'video/mp4',body});});
 await aspectPage.goto(base.split('?')[0].replace('/caplock/','/aspectlock/')+'?base=source25.mp4&overlay=alpha-test.webm&start=0.4&key=alpha');await aspectPage.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Connected.'));
 assert.equal(await aspectPage.locator('#addedCount').textContent(),'1');assert.equal(await aspectPage.locator('#addedName').textContent(),'alpha-test.webm');assert.equal(await aspectPage.locator('#bv').evaluate(v=>v.paused),true);assert.equal(await aspectPage.locator('#ov').evaluate(v=>v.paused),true);
 await aspectPage.locator('#jumpAdded').click();await aspectPage.locator('#editAdded').click();console.log('Aspect item seek',await aspectPage.locator('#bv').evaluate(v=>({time:v.currentTime,duration:v.duration,ready:v.readyState,seeking:v.seeking,start:document.querySelector('#startInfo').textContent})));assert.equal(await aspectPage.locator('#itemProperties').evaluate(e=>e.open),true);await aspectPage.waitForFunction(()=>{const v=document.querySelector('#bv');return !v.seeking&&Math.abs(v.currentTime-.4)<.001;});await aspectPage.locator('#x').focus();await aspectPage.keyboard.press('ArrowRight');await aspectPage.locator('#closeItemProperties').click();
 await aspectPage.locator('#play').click();await aspectPage.locator('#bedZero').click();assert.equal(await aspectPage.locator('#bv').evaluate(v=>v.paused),true);assert.equal(await aspectPage.locator('#ov').evaluate(v=>v.paused),true);assert.equal(await aspectPage.locator('#bv').evaluate(v=>v.currentTime),0);await aspectPage.locator('#jumpAdded').click();await aspectPage.waitForFunction(()=>{const v=document.querySelector('#bv');return !v.seeking&&Math.abs(v.currentTime-.4)<.001;});
 for(const viewport of [{width:390,height:844},{width:360,height:640},{width:720,height:390}]){await aspectPage.setViewportSize(viewport);const geometry=await aspectPage.locator('#stageNav').evaluate(n=>({h:n.clientHeight,s:n.scrollHeight,count:n.querySelectorAll('button:not([hidden])').length,inside:[...n.querySelectorAll('button:not([hidden])')].every(b=>b.getBoundingClientRect().bottom<=n.getBoundingClientRect().bottom+.1)}));assert.equal(geometry.h,geometry.s);assert.equal(geometry.count,10);assert.equal(geometry.inside,true);}
 await aspectPage.setViewportSize({width:360,height:760});
 await aspectPage.locator('.gs-source-grip').tap();
 await aspectPage.locator('#pickBase').tap();
 const picker=aspectPage.locator('#assetDialog');
 assert.equal(await picker.locator('input[type=search],.assetThumb,.assetPreview').count(),0);
 assert.equal(await picker.locator('.assetName').count(),2);
 assert.ok(await picker.locator('.assetCard').evaluateAll(rows=>rows.every(row=>row.offsetHeight<=52)));
 const cloudRow=name=>picker.locator('.assetCard').filter({hasText:name});
 await cloudRow('source25.mp4').getByRole('button',{name:'Preview',exact:true}).tap();
 await cloudRow('source25.mp4').locator('video.assetPreview').waitFor();
 await cloudRow('alpha-test.webm').getByRole('button',{name:'Preview',exact:true}).tap();
 await cloudRow('alpha-test.webm').locator('video.assetPreview').waitFor();
 assert.equal(await picker.locator('video.assetPreview').count(),1);
 await cloudRow('alpha-test.webm').getByRole('button',{name:'Hide preview',exact:true}).tap();
 assert.equal(await picker.locator('video.assetPreview').count(),0);
 await picker.locator('#closeLibrary').tap();
 assert.equal(await aspectPage.locator('.gs-video-reference .gs-scribe-button').isVisible(),false);
 const scribe=aspectPage.locator('#editorScribe');
 await scribe.locator(':scope > summary').tap();
 const actions=scribe.locator('.gs-scribe-primary > button');
 assert.deepEqual(await actions.allTextContents(),['Clear','Copy','Mark frame']);
 await actions.last().waitFor();
 const localAspect=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 localAspect.on('pageerror',e=>aspectErrors.push(e.message));
 await localAspect.goto(base.split('?')[0].replace('/caplock/','/aspectlock/')+'?source=device&key=blue');
 const pickLocal=async (button,file)=>{
  await button.click();
  const chooser=localAspect.waitForEvent('filechooser');
  await localAspect.getByRole('button',{name:'Choose from device'}).click();
  await (await chooser).setFiles(file);
 };
 await pickLocal(localAspect.getByRole('button',{name:'Choose bed',exact:true}),'/tmp/caplock-fixtures/source25.mp4');
 await localAspect.waitForFunction(()=>document.querySelector('#baseChosen').textContent==='source25.mp4');
 const stepForward=localAspect.locator('#forwardFrame'),stepBack=localAspect.locator('#backFrame');
 const waitForBedFrame=frame=>localAspect.locator('#position[data-frame="'+frame+'"]').waitFor();
 await stepForward.click();
 await stepForward.click();
 await waitForBedFrame(2);
 await stepForward.dblclick({delay:45});
 await waitForBedFrame(27);
 const backBox=await stepBack.boundingBox();
 const tapBack=()=>localAspect.touchscreen.tap(backBox.x+backBox.width/2,backBox.y+backBox.height/2);
 await tapBack();
 await tapBack();
 await waitForBedFrame(2);
 const ply=localAspect.locator('#play');
 const fit=await localAspect.evaluate(()=>{
  const monitor=document.querySelector('#stage').getBoundingClientRect();
  const output=document.querySelector('#stageScene').getBoundingClientRect();
  return {margin:monitor.height-output.height,ratio:output.width/output.height};
 });
 assert.ok(fit.margin<=12&&Math.abs(fit.ratio-9/16)<.002,'the portrait uses the available monitor height');
 await localAspect.locator('#goFrame').fill('25');
 await localAspect.locator('#jumpFrame').tap();
 await localAspect.evaluate(()=>{
  Object.defineProperty(document.getElementById('bv'),'readyState',{value:HTMLMediaElement.HAVE_METADATA,configurable:true});
 });
 await ply.tap();
 await localAspect.evaluate(()=>delete document.getElementById('bv').readyState);
 await localAspect.waitForFunction(()=>document.getElementById('bv').currentTime>1.14);
 await ply.tap();
 await localAspect.locator('#bedZero').click();
 // Hold the animation's load completion until playback has resumed.
 await localAspect.evaluate(()=>{
  document.addEventListener('loadeddata', function hold(event) {
   if(event.target.id!=='ov')return;
   event.stopImmediatePropagation();
   document.removeEventListener('loadeddata',hold,true);
   window.finishOverlayLoad=()=>event.target.dispatchEvent(new Event('loadeddata'));
  },true);
 });
 await localAspect.locator('.gs-source-grip').click();
 await pickLocal(localAspect.locator('#pickOverlay'),{name:'local-overlay.webm',mimeType:'video/webm',buffer:Buffer.from(bytes)});
 await localAspect.waitForFunction(()=>window.finishOverlayLoad);
 await ply.tap();
 await localAspect.waitForFunction(()=>document.getElementById('bv').currentTime>.15);
 await localAspect.evaluate(()=>window.finishOverlayLoad());
 await localAspect.waitForFunction(()=>document.querySelector('#addedName').textContent==='local-overlay.webm');
 await localAspect.waitForFunction(()=>{
  const bed=document.getElementById('bv');
  return !bed.paused&&bed.currentTime>.3;
 });
 assert.equal(await localAspect.locator('#bedIn').inputValue(),'0','placement keeps the frame selected before loading');
 await ply.tap();
 assert.equal(await localAspect.locator('#keyMode').inputValue(),'blue');
 await localAspect.waitForFunction(()=>[...document.querySelectorAll('#bv,#ov')].every(video=>video.paused&&!video.seeking&&video.readyState>=2));
 assert.deepEqual(await localAspect.locator('#bv,#ov').evaluateAll(videos=>videos.map(video=>video.currentSrc.startsWith('blob:')&&video.paused&&video.readyState>=2)),[true,true]);
 await require('../../aspectlock/insert-browser.cjs')(localAspect,'source25.mp4','/tmp/caplock-fixtures/blue-caption.mp4','blue-caption.mp4');
 await localAspect.close();
 assert.deepEqual(aspectErrors,[]);console.log(JSON.stringify({aspectLock:{devicePicker:true,addedRow:true,propertiesSheet:true,pausedNavigation:true,threeViewportRailChecks:true,errors:aspectErrors}}));
 await require('./local-pass-browser.cjs')(browser,base);await require('./background-browser.cjs')(browser,base);await require('./screen-background-browser.cjs')(browser,base);await require('./local-entry-browser.cjs')(browser,base,bytes);await require('./placement-browser.cjs')(browser,base,bytes);await require('./project-picker-browser.cjs')(browser,base,bytes);await require('./focus-browser.cjs')(browser,base,bytes);await require('./toolbox-browser.cjs')(browser,cleanBase);await require('./framing-browser.cjs')(browser,cleanBase);await require('./source-audio-browser.cjs')(browser,cleanBase);
 await require('./directory-browser.cjs')(browser,cleanBase);
 await require('../../aspectlock/background-browser.cjs')(browser,cleanBase);
 await require('../../aspectlock/frame-seek-browser.cjs')(browser,cleanBase);
 await require('../../aspectlock/first-pts-browser.cjs')(browser,cleanBase);
 await require('../../aspectlock/media-insert-browser.cjs')(browser,cleanBase);
 await browser.close();

})().catch(e=>{console.error(e);process.exit(1)});




