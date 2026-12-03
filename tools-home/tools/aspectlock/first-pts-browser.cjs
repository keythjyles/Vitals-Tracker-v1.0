const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const path = require('node:path');

// Real remuxed media reproduces a valid nonzero first video PTS. Native video
// shows its first picture at composition zero; the export must do the same.
module.exports = async function checkFirstPicture(browser, caplockURL) {
 const root = '/tmp/caplock-fixtures';
 const bed = path.join(root,'first-pts-bed.mp4');
 const overlay = path.join(root,'first-pts-alpha.webm');
 execFileSync('ffmpeg',['-v','error','-itsoffset','0.021','-i',path.join(root,'key-bed.mp4'),
  '-i',path.join(root,'key-bed.mp4'),'-map','0:v:0','-map','1:a:0','-c','copy','-copyts','-y',bed]);
 execFileSync('ffmpeg',['-v','error','-itsoffset','0.12','-i',path.join(root,'full-range-alpha.webm'),
  '-map','0:v:0','-c','copy','-copyts','-y',overlay]);
 const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 const $ = id=>page.locator('#'+id);
 try {
  await page.goto(new URL('../aspectlock/?source=device',caplockURL).href);
  await page.getByRole('button',{name:'Choose bed',exact:true}).click();
  const choose=page.waitForEvent('filechooser');
  await $('pickDeviceVideo').click();
  await(await choose).setFiles(bed);
  await page.waitForFunction(()=>document.getElementById('status').textContent.startsWith('Loaded from device:'));
  await $('railToolbox').click();
  await $('toolboxFiles').setInputFiles(overlay);
  await page.getByRole('button',{name:'Overlay first-pts-alpha.webm at current frame',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('addedName').textContent==='first-pts-alpha.webm');
  await $('aspectExport').evaluate(panel=>panel.open=true);
  await $('save').click();
  await page.evaluate(()=>{
   const saved=JSON.parse(localStorage.getItem('aspectlock-saved-edit'));
   saved.frame=0;
   Object.assign(saved.spec,{startFrame:0,outFrame:null,playbackRate:1,blueRemoval:'alpha',
    overlayTransform:{x:17.878717472118957,y:589.6471900613606,width:200},
    audio:{source:'on',cartoonSfx:'off',bed:{volume:1},volume:0}});
   saved.spec.key={...saved.spec.key,mode:'alpha',backgroundOpacity:0};
   localStorage.setItem('aspectlock-saved-edit',JSON.stringify(saved));
  });
  await $('restoreEdit').click();
  await page.waitForFunction(()=>document.getElementById('status').textContent==='Saved edit restored.');
  const pts=await page.evaluate(async()=>{
   const {Input,ALL_FORMATS,BlobSource}=await import('../sxlock/vendor/mediabunny-1.62.1-gs1.mjs');
   const first=[];
   for(const id of ['bv','ov']){
    const blob=await(await fetch(document.getElementById(id).currentSrc)).blob();
    const input=new Input({formats:ALL_FORMATS,source:new BlobSource(blob)});
    try{first.push(await(await input.getPrimaryVideoTrack()).getFirstTimestamp());}
    finally{input.dispose();}
   }
   return first;
  });
  assert.ok(pts[0]>.015&&pts[0]<.04,JSON.stringify(pts));
  assert.ok(pts[1]>=.12,JSON.stringify(pts));
  await $('render').click();
  await page.waitForFunction(()=>/^Render ready|^Render failed/.test(document.getElementById('status').textContent),{},{timeout:30000});
  assert.equal(await $('status').textContent(),'Render ready to download.');
  const actual=await $('resultVideo').evaluate(async video=>{
   if(video.readyState<2)await new Promise((resolve,reject)=>{video.onloadeddata=resolve;video.onerror=reject;});
   const c=document.createElement('canvas');c.width=video.videoWidth;c.height=video.videoHeight;
   const g=c.getContext('2d');
   const pixel=(x,y)=>[...g.getImageData(x,y,1,1).data];
   const {Input,ALL_FORMATS,BlobSource,AudioBufferSink,VideoSampleSink}=await import('../sxlock/vendor/mediabunny-1.62.1-gs1.mjs');
   const blob=await(await fetch(video.currentSrc)).blob();
   const input=new Input({formats:ALL_FORMATS,source:new BlobSource(blob)});
   let peak=0;
   try{
    // loadeddata need not mean the HTML video has painted its first display
    // frame yet. Decode the finished file explicitly before sampling pixels.
    const picture=await input.getPrimaryVideoTrack();
    const sample=await new VideoSampleSink(picture).getSample(0);
    const frame=sample.toVideoFrame();
    try{g.drawImage(frame,0,0);}finally{frame.close();sample.close();}
    const audio=await input.getPrimaryAudioTrack();
    for await(const {buffer} of new AudioBufferSink(audio).buffers()){
     for(const value of buffer.getChannelData(0))peak=Math.max(peak,Math.abs(value));
    }
   }finally{input.dispose();}
   return {width:c.width,height:c.height,bed:pixel(400,300),transparent:pixel(20,630),paint:pixel(150,630),peak};
  });
  const near=(actual,expected)=>expected.every((n,i)=>Math.abs(actual[i]-n)<12);
  assert.deepEqual([actual.width,actual.height],[540,960]);
  assert.ok(near(actual.bed,[34,51,68]),JSON.stringify(actual));
  assert.ok(near(actual.transparent,[34,51,68]),JSON.stringify(actual));
  assert.ok(near(actual.paint,[206,134,73]),JSON.stringify(actual));
  assert.ok(actual.peak>.05&&actual.peak<.2,JSON.stringify(actual));
  assert.deepEqual(errors,[]);
  console.log('PASS AspectLock renders positive-PTS bed and alpha insertion at zero with original sound and placement.');
 }finally{await page.close();}
};
