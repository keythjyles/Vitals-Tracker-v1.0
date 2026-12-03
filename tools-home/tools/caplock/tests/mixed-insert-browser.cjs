const assert=require('node:assert/strict'),fs=require('node:fs/promises'),{execFileSync}=require('node:child_process');

module.exports=async(browser,base)=>{
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true}),page=await context.newPage(),errors=[],requests=[];
 page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
 await context.route('https://gs-previewlock-api.onrender.com/**',route=>{requests.push(route.request().url());return route.fulfill({status:503,json:{error:'Local insertion acceptance'}});});
 try{
  await page.goto(base);
  assert.equal(await page.locator('#insertCaption').isDisabled(),false,'Insert must accept image/sound as the first source');
  await page.locator('#insertCaption').click();
  assert.deepEqual(await page.locator('#toolboxImagesAdd,#toolboxVideosAdd,#toolboxSoundsAdd').allTextContents(),['Image','Video','Sound']);
  const png=await page.evaluate(async()=>{const canvas=document.createElement('canvas');canvas.width=160;canvas.height=80;const ctx=canvas.getContext('2d');ctx.fillStyle='#00ff00';ctx.fillRect(0,0,80,80);ctx.fillStyle='#ff0000';ctx.fillRect(80,0,80,80);return [...new Uint8Array(await new Promise(resolve=>canvas.toBlob(blob=>blob.arrayBuffer().then(resolve),'image/png')))];});
  await page.locator('#toolboxFiles').setInputFiles({name:'mixed-still.png',mimeType:'image/png',buffer:Buffer.from(png)});
  await page.getByRole('button',{name:'Preview mixed-still.png',exact:true}).click();
  await page.locator('#toolboxPreview').waitFor({state:'visible'});
  assert.equal(await page.locator('#toolboxPreviewPlay').isVisible(),false);
  assert.deepEqual(await page.locator('#toolboxPreviewCanvas').evaluate(canvas=>[canvas.width,canvas.height]),[160,80]);
  await page.getByRole('button',{name:'Insert mixed-still.png',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#itemCount').textContent==='1');
  await page.locator('#clipTimeline .item-open').first().click();
  assert.equal(await page.locator('#clipSpeed').isVisible(),false);assert.equal(await page.locator('#clipVolumeRow').isVisible(),false);assert.equal(await page.locator('#clipWidth').isVisible(),true);
  await page.locator('#clipEnd').fill('25');await page.locator('#clipEnd').press('Tab');await page.locator('#closeClipProperties').click();
  await page.locator('#insertCaption').click();await page.locator('#toolboxFiles').setInputFiles('/tmp/caplock-fixtures/goat.wav');
  await page.getByRole('button',{name:'Insert goat.wav',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#itemCount').textContent==='2');
  await page.locator('#clipTimeline .item-open').last().click();
  assert.equal(await page.locator('#clipTrim').isVisible(),true);assert.equal(await page.locator('#clipWidth').isVisible(),false);assert.equal(await page.locator('#clipOutMode').inputValue(),'trim');
  await page.locator('#clipEnd').fill('20');await page.locator('#clipEnd').press('Tab');
  assert.equal(await page.locator('#clipSpeed').inputValue(),'1');
  await page.locator('#clipEnd').fill('25');await page.locator('#clipEnd').press('Tab');await page.locator('#closeClipProperties').click();
  const draft=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('gs_caplock_draft_v1')));
  const before=await draft();assert.equal(before.version,11);assert.deepEqual(before.clips.map(c=>c.type),['image','audio']);assert.deepEqual([before.canvas.width,before.canvas.height],[540,960]);
  await page.locator('#layerUndo').click();await page.locator('#layerRedo').click();assert.deepEqual((await draft()).clips,before.clips);
  await page.locator('#capExportSection').evaluate(details=>details.open=true);
  const download=page.waitForEvent('download',{timeout:120000});await page.locator('#saveVideo').click();const output='/tmp/caplock-fixtures/mixed-media-r39.mp4';await(await download).saveAs(output);
  const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-show_streams','-of','json',output],{encoding:'utf8'})),video=probe.streams.find(stream=>stream.codec_type==='video');
  assert.deepEqual([video.width,video.height,Number(video.nb_read_frames)],[540,960,25]);assert.ok(probe.streams.some(stream=>stream.codec_type==='audio'));
  const picture=execFileSync('ffmpeg',['-v','error','-i',output,'-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','pipe:1'],{maxBuffer:4e6});
  const rgb=(x,y)=>[...picture.subarray((y*540+x)*3,(y*540+x)*3+3)];assert.ok(rgb(135,480)[1]>220);assert.ok(rgb(405,480)[0]>220);assert.ok(rgb(270,50).every(value=>value<12));
  const raw=execFileSync('ffmpeg',['-v','error','-i',output,'-vn','-ac','1','-ar','48000','-f','f32le','pipe:1'],{maxBuffer:2e6});const samples=new Float32Array(raw.buffer,raw.byteOffset,raw.byteLength/4);assert.ok(Math.sqrt(samples.reduce((sum,value)=>sum+value*value,0)/samples.length)>.04,'Original sound must be audible in the actual export');
  for(const width of [320,390,430]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);}
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  console.log(JSON.stringify({mixedMediaR39:{imageFirst:true,imagePreview:true,imageAndSoundComposition:true,appropriateProperties:true,audioOutPreservesRate:true,undoRedo:true,actualMP4:{width:540,height:960,frames:25,stillPixels:true,audibleSource:true},phoneWidths:[320,390,430],cloudRequests:0,errors}}));
 }finally{await context.close();}
};
