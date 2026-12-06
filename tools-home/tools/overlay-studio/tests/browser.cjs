/* Real browser output acceptance. Requires Playwright, WebCodecs Chromium, ffmpeg with libvpx-vp9. */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');const path=require('node:path');
const {execFileSync}=require('node:child_process');
const base=process.env.OVERLAY_TEST_BASE||'http://127.0.0.1:8768';
const out=process.env.OVERLAY_TEST_OUT||'/tmp/gs-overlay-studio-r2';
(async()=>{
 await fs.mkdir(out,{recursive:true});
 const browser=await chromium.launch({headless:true,...(process.env.REVIEW_CHROMIUM?{executablePath:process.env.REVIEW_CHROMIUM}:{}),args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
 const page=await browser.newPage({viewport:{width:1440,height:1000},acceptDownloads:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const url=base+'/tools-home/tools/overlay-studio/';
 try{
  await page.goto(url);await page.waitForSelector('body[data-ready="true"]');await page.locator('#expandAll').click();
  await page.locator('#btnPlayPause').click();
  await page.locator('#timelineScrubber').evaluate(el=>{el.value=0;el.dispatchEvent(new Event('input',{bubbles:true}));});
  const pixels=await page.locator('#overlayCanvas').evaluate(c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let opaque=0,clear=0;for(let i=3;i<d.length;i+=4){if(d[i]===255)opaque++;if(d[i]===0)clear++;}return {opaque,clear};});
  assert.ok(pixels.opaque>1000,'frame one contains the heading');assert.ok(pixels.clear>1000000,'frame one background is transparent');
  await page.locator('#overlayCanvas').screenshot({path:path.join(out,'frame-one.png')});
  const endAlpha=await page.locator('#timelineScrubber').evaluate(el=>{el.value=el.max;el.dispatchEvent(new Event('input',{bubbles:true}));const c=document.getElementById('overlayCanvas'),d=c.getContext('2d').getImageData(0,0,1080,1920).data;let sum=0;for(let i=3;i<d.length;i+=4)sum+=d[i];return sum;});assert.equal(endAlpha,0,'canvas group exit ends exactly clear');
  let download=page.waitForEvent('download',{timeout:120000});await page.locator('#btnExportPng').click();await (await download).saveAs(path.join(out,'full-list.png'));
  assert.match(await page.locator('#statusToast').textContent(),/PNG downloaded/);
  const pngAlpha=execFileSync('ffmpeg',['-v','error','-i',path.join(out,'full-list.png'),'-vf','alphaextract','-fps_mode','passthrough','-f','rawvideo','-pix_fmt','gray','pipe:1'],{maxBuffer:5*1024*1024});
  assert.equal(pngAlpha.length,1080*1920);assert.ok(pngAlpha.includes(0)&&pngAlpha.includes(255));
  download=page.waitForEvent('download',{timeout:120000});await page.locator('#btnExportWebm').click();await (await download).saveAs(path.join(out,'overlay.webm'));
  assert.match(await page.locator('#statusToast').textContent(),/transparency verified/);
  const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',path.join(out,'overlay.webm')],{encoding:'utf8'}));
  assert.equal(probe.streams[0].width,1080);assert.equal(probe.streams[0].height,1920);assert.equal(Number(probe.streams[0].tags.alpha_mode),1);
  const nominal=await page.locator('#timeTotal').textContent();console.log('RECORDING_METADATA',JSON.stringify({nominal,format:probe.format,streams:probe.streams}));assert.ok(Math.abs(Number(probe.format.duration)-Number(nominal))<0.002,'encoded duration matches recipe');
  const alpha=execFileSync('ffmpeg',['-v','error','-c:v','libvpx-vp9','-i',path.join(out,'overlay.webm'),'-vf','alphaextract','-fps_mode','passthrough','-f','rawvideo','-pix_fmt','gray','pipe:1'],{maxBuffer:400*1024*1024});
  const frameSize=1080*1920,frames=alpha.length/frameSize;assert.equal(frames,Math.round(Number(nominal)*25),'all scheduled frames are encoded');const sums=[];
  for(let f=0;f<frames;f++){let sum=0;for(let i=f*frameSize;i<(f+1)*frameSize;i++)sum+=alpha[i];sums.push(sum);}
  assert.ok(sums[0]>100000,'actual encoded first frame has title');const lastAlpha=alpha.subarray(alpha.length-frameSize);let maxLast=0;for(const v of lastAlpha)maxLast=Math.max(maxLast,v);console.log(JSON.stringify({nativeFrames:frames,duration:probe.format.duration,nominal,maxLast,lastMean:sums.at(-1)/frameSize,lastSums:sums.slice(-5)}));assert.ok(maxLast<=4&&sums.at(-1)/frameSize<0.01,'encoded final frame is visually clear within VP9 residual tolerance');assert.ok(alpha.includes(0)&&alpha.includes(255),'actual VP9 alpha has transparent and solid pixels');
  download=page.waitForEvent('download',{timeout:120000});await page.locator('#btnSaveRecipe').click();await (await download).saveAs(path.join(out,'recipe.json'));
  await page.locator('#titleInput').fill('A DIFFERENT TITLE');await page.locator('#recipeFile').setInputFiles(path.join(out,'recipe.json'));await page.waitForFunction(()=>document.getElementById('titleInput').value==='5 LIFE LESSONS FROM DAD');
  await page.locator('#titleInput').fill('');await page.locator('#btnExportWebm').click();assert.match(await page.locator('#statusToast').textContent(),/title/);assert.equal(await page.locator('#btnExportWebm').isEnabled(),true);
  await page.locator('#titleInput').fill('5 LIFE LESSONS FROM DAD');
  await page.evaluate(()=>{globalThis.VideoEncoder=class{static async isConfigSupported(){return {supported:true};}constructor(){throw Error('forced encoder failure');}};});
  await page.locator('#btnExportWebm').click();await page.waitForFunction(()=>document.getElementById('statusToast').textContent.includes('forced encoder failure'));assert.ok(await page.locator('#btnExportWebm').isEnabled());assert.ok(await page.locator('#titleInput').isEnabled());
  await page.evaluate(()=>{globalThis.VideoEncoder=undefined;});
  await page.locator('#btnExportWebm').click();assert.match(await page.locator('#statusToast').textContent(),/Video encoding is unavailable/);assert.ok(await page.locator('#btnExportWebm').isEnabled());
  await page.reload();await page.waitForSelector('body[data-ready="true"]');await page.locator('#expandAll').click();await page.locator('#btnExportWebm').click();await page.locator('#btnCancelExport').click();await page.waitForFunction(()=>document.getElementById('statusToast').textContent.includes('Export cancelled'));assert.ok(await page.locator('#titleInput').isEnabled());
  for(const width of [320,390,768]){
   await page.setViewportSize({width,height:844});await page.reload();await page.waitForSelector('body[data-ready="true"]');await page.locator('#expandAll').click();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`no overflow at ${width}px`);
   const title=page.locator('#titleInput');await title.scrollIntoViewIfNeeded();assert.ok(await title.isVisible());assert.ok((await title.boundingBox()).height>=44);assert.ok(await page.locator('#toolIdentity').isVisible(),'tool identity visible on phones');
   const size=page.locator('#titleSize');await size.scrollIntoViewIfNeeded();assert.ok(await size.isVisible());
   await page.screenshot({path:path.join(out,`phone-${width}.png`),fullPage:true});
  }
  assert.deepEqual(errors,[]);
  await fs.writeFile(path.join(out,'acceptance.json'),JSON.stringify({passed:true,viewportWidths:[320,390,768,1440],encodedFrames:frames,duration:probe.format.duration,firstAlphaSum:sums[0],lastAlphaSum:sums.at(-1),maxLastAlpha:maxLast,alphaCodec:'libvpx-vp9',checks:['frame-one title','actual PNG','actual WebM decoded alpha','last clear frame','recipe roundtrip','invalid recipe content','encoder failure cleanup','unsupported-codec recovery','cancel recovery','phone controls','phone-visible identity']},null,2)+'\n');
  console.log('PASS Overlay Studio real exports, alpha, recipes, failure recovery and phone controls.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
