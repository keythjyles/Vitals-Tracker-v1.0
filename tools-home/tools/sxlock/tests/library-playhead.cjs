// Real shipped UI, persistent browser storage, and first-play transport regression.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const repo=process.env.REPO_DIR?path.resolve(process.env.REPO_DIR):path.resolve(__dirname,'../../../..'),data=path.resolve(process.env.DATA_DIR);
async function main(){
 const server=http.createServer((q,s)=>{
  const file=path.resolve(repo,decodeURIComponent(new URL(q.url,'http://test').pathname).slice(1));
  if(!file.startsWith(repo+path.sep)){s.writeHead(403);s.end();return;}
  const types={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json'};
  try{
   const pathToFile=fs.statSync(file).isDirectory()?path.join(file,'index.html'):file;
   s.setHeader('Content-Type',types[path.extname(pathToFile)]||'application/octet-stream');
   s.end(fs.readFileSync(pathToFile));
  }catch{s.writeHead(404);s.end();}
 }).listen(0,'127.0.0.1');await new Promise(r=>server.on('listening',r));
 const proxyUrl=process.env.LIVE_URL&&(process.env.HTTPS_PROXY||process.env.HTTP_PROXY);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||undefined,headless:true,...(proxyUrl?{proxy:{server:proxyUrl}}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream',...JSON.parse(process.env.BROWSER_ARGUMENTS_JSON||'[]')]});
 const context=await browser.newContext({viewport:{width:412,height:915},hasTouch:true,isMobile:true,ignoreHTTPSErrors:!!process.env.LIVE_URL});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const url=process.env.LIVE_URL||'http://127.0.0.1:'+server.address().port+'/tools-home/tools/sxlock/index.html';
 const wav=Buffer.alloc(44+4800*2);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(48000,24);wav.writeUInt32LE(96000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);for(let i=0;i<4800;i++)wav.writeInt16LE(Math.round(1000*Math.sin(i*2*Math.PI*700/48000)),44+i*2);
 async function importWav(name){
  await page.locator('#soundSection').evaluate(section=>{section.open=true;});
  await page.getByText('Import sounds',{exact:true}).tap();
  const [chooser]=await Promise.all([
   page.waitForEvent('filechooser'),
   page.getByRole('button',{name:'Choose audio files',exact:true}).tap()
  ]);
  assert(chooser.isMultiple());
  await chooser.setFiles({name,mimeType:'audio/wav',buffer:wav});
  await page.waitForFunction(name=>[...SxLock.sounds.values()].some(sound=>sound.name===name&&sound.category==='My sounds'),name);
  await page.waitForFunction(()=>document.getElementById('status').textContent.includes('Imported recordings ready'));
 }
 try{
  await page.route('https://api.github.com/repos/keythjyles/Vitals-Tracker-v1.0/contents/tools-home/tools/sxlock/sounds/incoming',r=>r.fulfill({json:[{type:'file',name:'Owner_uploaded-cut.WAV',sha:'disposable-test',html_url:'https://github.com/example/sound',download_url:'https://r27-test.invalid/sound.wav'}]}));
  await page.route('https://r27-test.invalid/sound.wav',r=>r.fulfill({contentType:'audio/wav',body:wav}));
  await page.goto(url);await page.waitForFunction(async()=>{if(!window.SxLock)return false;await SxLock.ready;return true;});
  await page.evaluate(async data=>{
   const open=indexedDB.open('SxLock-media',3),db=await new Promise((r,j)=>{open.onsuccess=()=>r(open.result);open.onerror=()=>j(open.error)});
   const legacy={id:'custom-legacy',name:'Owner original bee.wav',duration:.1,builtin:false},deleted={id:'custom-deleted',name:'Intentionally deleted.wav',duration:.1,builtin:false};
   const backup={schema:'SxLock-1.0',sounds:[legacy,deleted],clips:[{soundId:legacy.id,start:34.52,duration:.1}],notes:'Keep this project',savedAt:1};
   const current={schema:'SxLock-1.0',sounds:[],clips:[],notes:'Current recovery project',savedAt:2};
   await new Promise((r,j)=>{const tx=db.transaction(['sounds','projects'],'readwrite');const s=tx.objectStore('sounds');s.clear();s.put({id:legacy.id,data});s.put({id:'custom-orphan',data});s.put({id:'custom-standalone',data,metadata:{id:'custom-standalone',name:'Standalone voice.webm',origin:'microphone',mimeType:'audio/wav',duration:.1,builtin:false}});tx.objectStore('projects').put({id:'current',state:current});tx.objectStore('projects').put({id:'backup-test',state:backup});tx.oncomplete=r;tx.onerror=()=>j(tx.error)});db.close();
   localStorage.setItem('sxlock-project-v1',JSON.stringify(current));localStorage.setItem('sxlock-project-v1-previous',JSON.stringify(backup));
   localStorage.setItem('sx-scrubber-review-v2',JSON.stringify({approvedtest:{name:'Approved test sound',status:'approved',category:'Nature',duration:.1,storedBytes:9600,sha256:'test-approved'}}));
  },wav.toString('base64'));
  await page.reload();await page.waitForFunction(async()=>{if(!window.SxLock)return false;await SxLock.ready;return true;});
  const recovered=await page.evaluate(()=>({custom:[...SxLock.sounds.values()].filter(s=>!s.builtin).map(s=>({id:s.id,name:s.name,data:!!s.data})),directory:SxLock.sounds.has('rec-dir-owner-uploaded-cut-wav'),approved:SxLock.sounds.has('scrubber-approvedtest'),clips:SxLock.snapshot().clips.length,source:document.getElementById('video').getAttribute('src'),project:JSON.parse(localStorage.getItem('sxlock-project-v1'))}));
  console.log('BOOT',JSON.stringify(recovered));
  if(!process.env.OBSERVE_ONLY){assert.equal(recovered.custom.length,3);assert.equal(recovered.custom.find(s=>s.id==='custom-legacy').name,'Owner original bee.wav');assert(recovered.custom.every(s=>s.data));assert(recovered.directory);assert(recovered.approved);assert.equal(recovered.clips,0);assert.equal(recovered.source,null);assert.equal(recovered.project.notes,'Current recovery project');
   assert.equal(await page.evaluate(async()=>{const ac=await SxLock.audioContext();return(await SxLock.buffer('custom-legacy',ac)).duration}),.1);
   await importWav('New sound before video.wav');
   await page.reload();await page.waitForFunction(async()=>{if(!window.SxLock)return false;await SxLock.ready;return true;});
   assert(await page.evaluate(()=>[...SxLock.sounds.values()].some(s=>s.name==='New sound before video.wav'&&s.data)),'Import without a video was lost');
   // Opening a project must not replace the independent recording library.
   const project={schema:'SxLock-1.0',sounds:[],clips:[],notes:'Explicit project'};
   await page.locator('#loadProject').setInputFiles({name:'project.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))});
   await page.waitForFunction(()=>document.getElementById('status').textContent==='Project and stored assets restored.');
   assert(await page.evaluate(()=>SxLock.sounds.has('custom-legacy')));
   await page.locator('#soundSection').evaluate(section=>{section.open=true;});
   await page.locator('#manageSounds').evaluate(el=>el.open=true);page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Delete forever Owner original bee.wav',exact:true}).click();
   await page.waitForFunction(()=>!SxLock.sounds.has('custom-legacy'));
   await page.reload();await page.waitForFunction(async()=>{if(!window.SxLock)return false;await SxLock.ready;return true;});assert(!(await page.evaluate(()=>SxLock.sounds.has('custom-legacy'))),'A deleted sound returned from a backup');
  }
  const transport=[];
  for(const [name,delayedMetadata] of [['fixture_40s.mp4',false],['fixture_no_duration.webm',false],['fixture_40s.mp4',true]]){
   if(delayedMetadata)await page.evaluate(()=>Object.defineProperty(document.getElementById('video'),'duration',{configurable:true,get:()=>Infinity}));
   await page.locator('#videoFile').setInputFiles(path.join(data,name));
   await page.waitForFunction(()=>document.getElementById('video').readyState>=2&&!document.getElementById('play').disabled);
   if(!process.env.OBSERVE_ONLY&&name==='fixture_40s.mp4'&&!delayedMetadata){
    await page.locator('#soundSection').evaluate(section=>{section.open=true;});
    await page.locator('#category').selectOption({label:'My sounds'});
    await importWav('New sound with video.wav');
    assert(await page.getByRole('button',{name:'Place New sound with video.wav',exact:true}).isVisible());
    assert.equal(await page.evaluate(()=>SxLock.snapshot().clips.length),0);
   }
   await page.locator('#play').click();await page.waitForFunction(()=>document.getElementById('video').currentTime>1.1);
   const first=await page.evaluate(()=>{const v=document.getElementById('video'),s=document.getElementById('seek');return {time:v.currentTime,mediaDuration:String(v.duration),max:Number(s.max),value:Number(s.value),clock:document.getElementById('clock').textContent}});
   transport.push({name,delayedMetadata,first});console.log('FIRST PLAY',name,delayedMetadata?'delayed browser metadata':'native metadata',JSON.stringify(first));
   if(!process.env.OBSERVE_ONLY){assert(first.max>2.5);assert(first.value<first.max*.5);assert(Math.abs(first.value-first.time)<.2);}
   if(delayedMetadata)await page.evaluate(()=>delete document.getElementById('video').duration);
   await page.locator('#play').click();
   if(!process.env.OBSERVE_ONLY){
    const stopped=await page.locator('#video').evaluate(v=>({time:v.currentTime,paused:v.paused}));
    assert(stopped.paused&&stopped.time>=first.time,'Pause holds the current frame');
   }
   await page.locator('#viewerSection').evaluate(section=>{section.open=true;});
   await page.locator('#restart').click();
   if(!process.env.OBSERVE_ONLY){
    await page.waitForFunction(()=>{const v=document.getElementById('video');return v.paused&&!v.seeking&&v.currentTime===0});
    assert.deepEqual(await page.locator('#sxSideControls > button').evaluateAll(nodes=>nodes.slice(0,2).map(node=>node.id)),['restart','play']);
   }
  }
  if(!process.env.OBSERVE_ONLY){
   await page.locator('#videoFile').setInputFiles(path.join(data,'fixture_40s.mp4'));
   await page.waitForFunction(()=>document.getElementById('video').readyState>=2&&!document.getElementById('play').disabled);
   await page.getByRole('button',{name:'Show file picker'}).click();
   await page.getByText('SxLock · GS-TOOL-SXLOCK · R49',{exact:true}).waitFor();
   await page.evaluate(()=>window.scrollTo(0,10));
   await page.locator('.gs-source-drawer').waitFor({state:'hidden'});
   await page.evaluate(()=>window.scrollTo(0,0));
   const geometry=await page.evaluate(()=>{
    const box=selector=>document.querySelector(selector).getBoundingClientRect();
    return {referenceGap:box('.sx-reference').top-box('#editorDock').bottom,playerLeft:box('#editorDock').left,playerRight:box('#editorDock').right,viewport:innerWidth,
     sections:['#soundSection','#mixerSection','#scribeBox','#exportSection','.sx-footer'].map(selector=>box(selector).top),
     filename:document.querySelector('.gs-player-filename').textContent};
   });
   assert(geometry.referenceGap<=2&&geometry.filename==='fixture_40s.mp4');
   assert(geometry.playerLeft<=1&&geometry.playerRight>=geometry.viewport-1,'The player reaches both edges: '+JSON.stringify(geometry));
   assert(geometry.sections.every((top,i)=>i===0||top>geometry.sections[i-1]),'The original mobile module order is preserved');
   assert.equal(await page.locator('#notes').isVisible(),false,'Scribe starts collapsed');
   const scribeButton=page.getByRole('button',{name:'Scribe',exact:true});
   assert(await scribeButton.isVisible(),'Scribe always has a named button beside the readout');
   assert.equal(await page.locator('#saveTake').textContent(),'Save Rec');
   await page.setViewportSize({width:320,height:640});
   await page.getByRole('button',{name:'Tools',exact:true}).tap();
   const toolLinks=page.getByRole('dialog',{name:'Tools'});
   assert.deepEqual(await toolLinks.getByRole('link').allTextContents(),['Sound Scrubber','WavLock','CapLock','AspectLock','PreviewLock','All tools']);
   await toolLinks.getByRole('button',{name:'Close tools'}).tap();
   assert.equal(await toolLinks.isVisible(),false);
   await page.setViewportSize({width:412,height:915});
   await page.evaluate(()=>window.scrollTo(0,0));
   const go=page.getByRole('spinbutton',{name:'Go to seconds'});
   await go.fill('9.12');await page.getByRole('button',{name:'Go to time'}).click();
   await page.waitForFunction(()=>document.getElementById('clock').textContent.includes('F228'));
   await page.locator('#scribeBox > summary').tap();
   await page.setViewportSize({width:320,height:640});
   const scribeLayout=await page.locator('#scribeBox').evaluate(scribe=>{
    const buttons=[...scribe.querySelectorAll('.gs-scribe-primary > button')].map(button=>button.getBoundingClientRect().toJSON());
    const notes=scribe.querySelector('#notes').getBoundingClientRect();
    const primary=[...scribe.querySelectorAll('.gs-scribe-primary > button')].map(button=>button.textContent);
    const secondary=[...scribe.querySelectorAll('.gs-scribe-secondary > button')].map(button=>button.getBoundingClientRect().toJSON());
    return {position:getComputedStyle(scribe).position,notesBottom:notes.bottom,notesHeight:notes.height,buttons,primary,secondary};
   });
   assert.equal(scribeLayout.position,'static');
   assert(scribeLayout.buttons[0].top>scribeLayout.notesBottom);
   assert(Math.abs(scribeLayout.buttons[0].top-scribeLayout.buttons[1].top)<3);
   assert.deepEqual(scribeLayout.primary,['Clear','Copy','Mark frame']);
   assert(scribeLayout.buttons.every(button=>Math.abs(button.top-scribeLayout.buttons[0].top)<3&&button.right<=320),JSON.stringify(scribeLayout));
   assert(scribeLayout.notesHeight>=110&&scribeLayout.secondary.every(button=>button.top>scribeLayout.buttons[0].bottom&&button.height<scribeLayout.buttons[0].height&&button.right<=320),JSON.stringify(scribeLayout));
   await page.setViewportSize({width:412,height:915});
   await page.getByRole('button',{name:'Mark frame'}).tap();
   assert.equal(await page.locator('#notes').inputValue(),'[F228 | 0:09.120 | 25 fps] ');
   assert(await page.locator('#notes').evaluate(notes=>notes.matches(':focus')),'Mark frame focuses Scribe for typing');
   await page.locator('#notes').fill('[F228 | 0:09.120 | 25 fps] Keep this stroke 📝');
   await page.getByRole('button',{name:'Clear',exact:true}).tap();
   await page.waitForFunction(()=>document.getElementById('notes').value==='');
   await page.reload();
   await page.locator('#scribeBox > summary').tap();
   await page.getByRole('button',{name:'History',exact:true}).tap();
   const entry=page.locator('#scribeEntries li').filter({hasText:'Keep this stroke 📝'});
   await entry.waitFor();
   await entry.getByRole('button',{name:'Restore'}).tap();
   assert.equal(await page.locator('#notes').inputValue(),'[F228 | 0:09.120 | 25 fps] Keep this stroke 📝');
   await page.getByRole('button',{name:'Dock Scribe'}).tap();
   const dock=page.locator('.sx-section-dock');
   await dock.locator('#scribeBox').waitFor();
   assert.equal(await dock.locator('#scribeBox > summary').isVisible(),false);
   assert.equal(await page.locator('.sx-reference .sx-docked-button').count(),0);
   const dockLayout=await page.evaluate(()=>{
    const box=selector=>document.querySelector(selector).getBoundingClientRect();
    return {gap:box('#notes').top-box('#sxResize').bottom,actionsBottom:box('#scribeBox .gs-scribe-secondary').bottom,undockTop:box('#scribeBox [data-dock]').top};
   });
   assert(dockLayout.gap>=0&&dockLayout.gap<=2,'The note box starts directly after the player');
   assert(dockLayout.undockTop>dockLayout.actionsBottom,'Undock is below the Scribe buttons');
   assert.equal(await dock.locator('#notes').inputValue(),'[F228 | 0:09.120 | 25 fps] Keep this stroke 📝');
   const dockToggle=page.getByRole('button',{name:'Toggle docked Scribe'});
   await dockToggle.tap();
   assert.equal(await dock.isVisible(),false);
   assert(await scribeButton.isVisible(),'Hidden docked Scribe keeps its named button');
   await scribeButton.tap();
   assert.equal(await dock.locator('#notes').inputValue(),'[F228 | 0:09.120 | 25 fps] Keep this stroke 📝');
   await page.reload();
   await dock.waitFor({state:'visible'});
   await page.waitForFunction(()=>document.getElementById('notes').value==='[F228 | 0:09.120 | 25 fps] Keep this stroke 📝');
   assert.equal(await dock.locator('#notes').inputValue(),'[F228 | 0:09.120 | 25 fps] Keep this stroke 📝','Open Scribe and its note survive reload');
   await scribeButton.tap();
   await page.reload();
   await page.getByRole('button',{name:'Scribe',exact:true}).waitFor();
   assert.equal(await dock.isVisible(),false,'An explicit Hide survives reload');
   await page.evaluate(()=>{const saved=JSON.parse(localStorage.getItem('sxlock-docked-section'));delete saved.open;localStorage.setItem('sxlock-docked-section',JSON.stringify(saved));});
   await page.reload();
   await dock.waitFor({state:'visible'});
   await page.waitForFunction(()=>document.getElementById('notes').value==='[F228 | 0:09.120 | 25 fps] Keep this stroke 📝');
   assert.equal(await dock.locator('#notes').inputValue(),'[F228 | 0:09.120 | 25 fps] Keep this stroke 📝','Legacy hidden Scribe reopens without changing the note');
   await page.getByRole('button',{name:'Dock Mixer'}).tap();
   await dock.locator('#mixerSection').waitFor();
   assert.equal(await dock.locator('#scribeBox').count(),0);
   assert.equal(await page.locator('#scribeBox > summary').getByRole('button',{name:'Dock Scribe'}).count(),1);
   await scribeButton.tap();
   assert(await dock.locator('#notes').isVisible(),'Scribe remains reachable while another section is docked');
   await page.getByRole('button',{name:'Dock Mixer'}).tap();
   await page.reload();
   await page.getByRole('button',{name:'Toggle docked Mixer'}).waitFor();
   assert.equal(await dock.isVisible(),false);
   await page.getByRole('button',{name:'Toggle docked Mixer'}).tap();
   await dock.locator('#mixerSection').waitFor();
   await page.getByRole('button',{name:'Undock Mixer'}).tap();
   assert.equal(await dock.isVisible(),false);
   for(const label of ['Sound library','Insertions','Video','Save and export']){
    await page.getByRole('button',{name:'Dock '+label,exact:true}).tap();
    await dock.getByRole('button',{name:'Undock '+label,exact:true}).tap();
    assert.equal(await dock.isVisible(),false);
   }
   await page.getByRole('button',{name:'Dock Sound library',exact:true}).tap();
   const player=page.locator('.gs-player-shell');
   const position=()=>player.evaluate(node=>getComputedStyle(node).position);
   assert.equal(await position(),'sticky');
   await page.evaluate(()=>window.scrollTo(0,0));
   await page.getByRole('button',{name:'Show file picker'}).tap();
   const drawer=player.locator('.gs-source-drawer');
   await drawer.getByRole('button',{name:'Undock player',exact:true}).tap();
   assert.equal(await position(),'static');
   assert.equal(await drawer.isVisible(),false);
   assert.equal(await dock.evaluate(node=>getComputedStyle(node).overflowY),'visible');
   assert.equal(await dock.evaluate(node=>getComputedStyle(node).maxHeight),'none');
   await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
   await page.waitForFunction(()=>document.querySelector('#editorDock').getBoundingClientRect().bottom<=0);
   await page.evaluate(()=>window.scrollTo(0,0));
   await page.getByRole('button',{name:'Show file picker'}).tap();
   await drawer.getByRole('button',{name:'Dock player',exact:true}).tap();
   assert.equal(await position(),'sticky');
   await dock.getByRole('button',{name:'Undock Sound library',exact:true}).tap();
   await page.getByRole('button',{name:'Show file picker'}).tap();
   await drawer.getByRole('button',{name:'Undock player',exact:true}).tap();
   await page.reload();
   await player.waitFor();
   assert.equal(await position(),'sticky','A fresh page starts docked');
   await page.locator('#videoFile').setInputFiles(path.join(data,'fixture_landscape.mp4'));
   await page.waitForFunction(()=>{const video=document.getElementById('video');return video.readyState>=2&&video.videoWidth>video.videoHeight&&!document.getElementById('play').disabled});
   await page.evaluate(()=>window.scrollTo(0,0));
   const view=page.getByRole('button',{name:'View',exact:true});
   await view.tap();
   const viewSheet=page.getByRole('dialog',{name:'Preview view'});
   const zoom=()=>page.locator('#video').evaluate(video=>Number(video.style.getPropertyValue('--sx-zoom')));
   const height=()=>page.locator('.viewer').evaluate(surface=>surface.clientHeight);
   const defaultHeight=await height();
   await viewSheet.getByRole('button',{name:'Shorter'}).tap();
   assert(await height()<defaultHeight);
   await viewSheet.getByRole('button',{name:'Taller'}).tap();
   await viewSheet.getByRole('button',{name:'Fill'}).tap();
   assert(await zoom()>1);
   await viewSheet.getByRole('button',{name:'Zoom out'}).tap();
   await viewSheet.getByRole('button',{name:'Fit'}).tap();
   assert.equal(await zoom(),1);
   assert.equal(await height(),defaultHeight);
   await viewSheet.getByRole('button',{name:'Close preview view'}).tap();
   await page.locator('#play').tap();
   await page.waitForFunction(()=>!document.getElementById('video').paused);
   const picture=await page.locator('.viewer').boundingBox();
   const cx=Math.round(picture.x+picture.width/2),cy=Math.round(picture.y+picture.height/2);
   await page.touchscreen.tap(cx,cy);
   const touch=await context.newCDPSession(page);
   const pinch=offset=>[{id:1,x:cx-offset,y:cy},{id:2,x:cx+offset,y:cy}];
   await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:pinch(20)});
   await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:pinch(58)});
   await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   assert(await zoom()>2,'Pinch zooms the landscape picture');
   await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:cx,y:cy}]});
   await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x:cx+40,y:cy}]});
   await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   assert(await page.locator('#video').evaluate(video=>parseFloat(video.style.getPropertyValue('--sx-pan-x')))>0,'A drag pans the zoomed picture');
   const resizeGrip=await page.locator('#sxResize').boundingBox();
   await page.mouse.move(resizeGrip.x+resizeGrip.width/2,resizeGrip.y+resizeGrip.height/2);
   await page.mouse.down();await page.mouse.move(resizeGrip.x+resizeGrip.width/2,resizeGrip.y+resizeGrip.height/2+44,{steps:4});await page.mouse.up();
   assert(await height()>defaultHeight,'The grip resizes the preview');
   assert.equal(await viewSheet.isVisible(),false);
   assert(await page.locator('#video').evaluate(video=>!video.paused),'Picture gestures leave playback running');
   await page.locator('#play').tap();
   console.log('PASS full-width player, docking and restoration, landscape zoom/pan, and resize during playback');
   console.log('PASS phone layout, module order, Tools menu, frame mark, Clear and Scribe recovery after reload');
   await page.locator('#videoFile').setInputFiles(path.join(data,'fixture_40s.mp4'));
   await page.waitForFunction(()=>document.getElementById('video').readyState>=2&&!document.getElementById('play').disabled);

   assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).overscrollBehaviorY),'none');
   await page.evaluate(()=>{document.getElementById('video').currentTime=SxLock.duration()-.18;});
   await page.waitForFunction(()=>!document.getElementById('video').seeking&&document.getElementById('video').paused);
   await page.evaluate(()=>document.getElementById('play').click());
   try {await page.waitForFunction(()=>document.getElementById('video').paused&&SxLock.currentTime()===SxLock.duration(),null,{timeout:5000});}
   catch(error){console.error('EOF state',await page.evaluate(()=>({playhead:SxLock.currentTime(),duration:SxLock.duration(),time:video.currentTime,playing:!video.paused,ended:video.ended,status:document.getElementById('status').textContent,disabled:play.disabled,drawer:document.querySelector('.gs-source-drawer').style.display,errors:SxLock.diagnostics().errors})));throw error;}
   console.log('PASS player settles at EOF');
   const eos=await page.evaluate(()=>SxLock.currentTime());
   assert.equal(eos,await page.evaluate(()=>SxLock.duration()));
   await page.evaluate(()=>document.getElementById('play').click());
   await page.waitForFunction(()=>!document.getElementById('video').paused&&SxLock.currentTime()<1);
   await page.locator('#play').click();
   await page.locator('#openToolbox').click();
   await page.locator('#toolboxFiles').setInputFiles([
    {name:'chapter3-note.txt',mimeType:'text/plain',buffer:Buffer.from('Hold the pause before the gasp')},
    {name:'toolbox-clip.webm',mimeType:'video/webm',buffer:fs.readFileSync(path.join(data,'fixture_no_duration.webm'))},
    {name:'test-cue.wav',mimeType:'audio/wav',buffer:wav},
   ]);
   const toolbox=page.getByRole('dialog',{name:'Toolbox'});
   await toolbox.getByRole('button',{name:'Preview chapter3-note.txt'}).tap();
   await toolbox.getByText('Hold the pause before the gasp').waitFor();
   await toolbox.getByRole('button',{name:'Place test-cue.wav'}).waitFor();
   await toolbox.getByRole('button',{name:'Place test-cue.wav'}).tap();
   const audition=page.locator('#effectSheet');
   await audition.getByRole('button',{name:'Rename test-cue.wav',exact:true}).waitFor();
   const startBeforeRename=await audition.locator('#effectStart').inputValue();
   const originalCue=await page.evaluate(()=>[...SxLock.sounds.values()].find(sound=>sound.name==='test-cue.wav').id);
   page.once('dialog',dialog=>dialog.accept('Soft test cue'));
   await audition.getByRole('button',{name:'Rename test-cue.wav',exact:true}).tap();
   await audition.getByRole('button',{name:'Rename Soft test cue.wav',exact:true}).waitFor();
   assert.equal(await page.evaluate(id=>{
    const custom=JSON.parse(localStorage.getItem('sxlock-sound-names-v1'));
    return custom[id];
   },originalCue),'Soft test cue.wav');
   assert.equal(await audition.locator('#effectStart').inputValue(),startBeforeRename);
   assert.equal(await page.evaluate(id=>SxLock.sounds.get(id).name,originalCue),'Soft test cue.wav');
   assert.equal(await page.evaluate(()=>SxLock.snapshot().clips.length),0);
   await audition.locator('#closeSheet').tap();
   await page.locator('#openToolbox').tap();
   await toolbox.getByRole('button',{name:'Place Soft test cue.wav'}).waitFor();
   const heldFrame=await page.evaluate(()=>SxLock.currentTime());
   let driveUpload=null;
   await context.route('https://gs-previewlock-api.onrender.com/api/audio-drive-save',async route=>{
    const request=route.request(),headers=request.headers(),body=request.postDataBuffer();
    assert.equal(headers['x-audio-sha256'],require('node:crypto').createHash('sha256').update(body).digest('hex'));
    const fileName=decodeURIComponent(headers['x-audio-name']);
    driveUpload=fileName;
    await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{
     assetId:headers['x-audio-id'],name:fileName,sha256:headers['x-audio-sha256'],persisted:true,
     recordPath:'test-drive-file',cloudReceipts:{drive:{verified:true,provider:'drive',fileId:'test-drive-file',bytes:body.length,sha256:headers['x-audio-sha256']}}}});
   });
   await page.evaluate(()=>localStorage.setItem('gs_sound_drive_session','isolated-test'));
   await toolbox.getByRole('button',{name:'Find sounds online'}).tap();
   const scrubber=page.frameLocator('#scrubberFrame');
   await scrubber.getByRole('button',{name:'Chapter 3 gasps'}).tap();
   await scrubber.getByRole('button',{name:'Approve and add Young male gasping, surprised startled.wav',exact:true}).waitFor();
   assert.match(await scrubber.locator('#queueCount').textContent(),/(?:^| of )1000$/,'The selected category retains the full 1,000-sound catalog.');
   assert.equal(await page.evaluate(()=>[...SxLock.sounds.keys()].filter(id=>/^scrubber-freesound:/.test(id)).length),0);
   await scrubber.locator('#queueFilter').selectOption('Medical');
   await scrubber.locator('#queueQuery').fill('blood pressure');
   const bp='Blood pressure monitor.mp3';
   await scrubber.getByRole('button',{name:'Play '+bp,exact:true}).tap();
   await scrubber.getByRole('button',{name:'Pause '+bp,exact:true}).waitFor();
   await scrubber.getByRole('button',{name:'Approve and add '+bp,exact:true}).tap();
   await page.locator('#discoveryStatus').getByText(bp+' added to Toolbox.').waitFor();
   await page.waitForFunction(()=>Object.values(JSON.parse(localStorage.getItem('sx-scrubber-review-v2'))).some(sound=>
    sound.name==='Blood pressure monitor.mp3'&&sound.cloudSaveStatus==='verified'));
   assert.equal(driveUpload,bp);
   await page.getByRole('button',{name:'Return to SxLock'}).tap();
   await toolbox.getByRole('button',{name:'Place '+bp}).waitFor();
   assert.equal(await page.evaluate(()=>SxLock.currentTime()),heldFrame);
   assert.equal(await page.evaluate(()=>SxLock.snapshot().clips.length),0);
   await toolbox.getByRole('button',{name:'Close Toolbox'}).tap();
   const preRec=await page.evaluate(()=>SxLock.currentTime());
   await page.evaluate(()=>localStorage.removeItem('gs_sound_drive_session'));
   await page.locator('#liveRecord').tap();
   await page.locator('#liveIndicator').waitFor();
   await page.waitForFunction(start=>SxLock.currentTime()>start+.35,preRec);
   await page.locator('#play').tap();
   await page.waitForFunction(()=>!document.getElementById('saveTake').disabled);
   await page.locator('#saveTake').tap();
   await page.locator('#recordingName').fill('Chapter 3 test voice');
   await page.getByRole('button',{name:'Save name'}).tap();
   await page.locator('#recordingSheet').getByText('Name saved.',{exact:true}).waitFor();
   await page.getByRole('button',{name:'Close recording settings'}).tap();
   await page.waitForFunction(()=>document.getElementById('recoveryStatus').textContent.startsWith('Saved locally'));
   await page.reload();
   await page.waitForFunction(()=>window.SxLock);
   await page.evaluate(()=>SxLock.ready);
   assert.equal(await page.locator('main > .work-area[open]').count(),0);
   await page.locator('#openToolbox').click();
   const recName=await page.evaluate(()=>[...SxLock.sounds.values()].find(sound=>sound.name.startsWith('Chapter 3 test voice'))?.name);
   assert.match(recName||'',/^Chapter 3 test voice\.(webm|m4a|ogg)$/);
   await toolbox.getByRole('button',{name:'Edit recording '+recName}).waitFor();
   await toolbox.getByRole('button',{name:'Preview chapter3-note.txt'}).waitFor();
   await toolbox.getByRole('button',{name:'Close Toolbox'}).tap();
   console.log('PASS EOF restart, collapsed modules, Toolbox media recovery, candidate queue, and autosaved voice recording');
   await page.locator('#viewerSection').evaluate(el=>el.open=true);
   await page.locator('#restart').click();
   await page.locator('#openToolbox').click();
   const clipName='toolbox-clip.webm';
   await toolbox.getByRole('button',{name:'Overlay '+clipName}).click();
   await page.waitForFunction(()=>SxLock.snapshot().toolbox.visual.length===1);
   assert.equal(await page.evaluate(()=>SxLock.snapshot().toolbox.visual[0].opacity),.5);
   const beforeVisual=await page.evaluate(()=>SxLock.snapshot().toolbox.visual[0]);
   await toolbox.getByRole('button',{name:'Edit insertion '+clipName,exact:true}).first().click();
   await page.locator('#visualGoIn').click();
   await page.waitForFunction(()=>SxLock.currentTime()===0);
   await page.locator('#visualForward').click();
   await page.waitForFunction(()=>document.getElementById('visualFrame').textContent==='F1');
   await page.locator('#visualMarkIn').click();
   assert.equal(await page.locator('#visualIn').inputValue(),'1');
   const fps=Number(await page.locator('#sourceFps').inputValue());
   const outFrame=1+Math.ceil(beforeVisual.duration*fps)+5;
   await page.locator('#visualOut').fill(String(outFrame));
   await page.locator('#visualOut').press('Tab');
   const fitted=await page.evaluate(()=>SxLock.snapshot().toolbox.visual[0]);
   assert.equal(fitted.sourceDuration,beforeVisual.duration);
   assert.ok(Math.abs(fitted.duration-(outFrame-1)/fps)<1e-8);
   await page.locator('#visualName').fill('Named overlay');
   await page.locator('#visualRename').click();
   assert.equal(await page.evaluate(()=>SxLock.snapshot().toolbox.visual[0].name),'Named overlay');
   await page.locator('#visualClose').click();
   const bedEnd=await page.evaluate(()=>video.duration);
   await page.locator('#openToolbox').click();
   await toolbox.getByRole('button',{name:'Append '+clipName}).click();
   await page.waitForFunction(()=>SxLock.snapshot().toolbox.visual.length===2);
   assert.equal(await page.evaluate(()=>SxLock.snapshot().toolbox.visual[1].start),bedEnd);
   await toolbox.getByRole('button',{name:'Close Toolbox'}).click();
   await page.locator('#play').evaluate(button=>button.click());
   await page.waitForFunction(end=>SxLock.currentTime()>end+.25,bedEnd);
   await page.locator('#play').evaluate(button=>button.click());
   await page.locator('#restart').evaluate(button=>button.click());
   await page.locator('#openToolbox').click();
   await toolbox.getByRole('button',{name:'Camera overlay',exact:true}).click();
   await page.getByRole('button',{name:'Record video',exact:true}).click();
   await page.waitForFunction(()=>!document.getElementById('video').paused&&SxLock.currentTime()>.35);
   await page.getByRole('button',{name:'Stop camera recording',exact:true}).click();
   await page.waitForFunction(()=>!document.getElementById('cameraSheet').open&&!document.getElementById('saveTake').disabled);
   assert.equal(await page.evaluate(()=>SxLock.snapshot().toolbox.visual.length),3);
   await page.locator('#saveTake').click();
   assert.match(await page.locator('#recordingName').inputValue(),/_Cam_/);
   await page.getByRole('button',{name:'Close recording settings'}).click();
   console.log('PASS visual overlay, exact video append, camera capture and Save Rec');
  }
  assert.deepEqual(errors,[]);fs.writeFileSync(path.join(data,process.env.OBSERVE_ONLY?'library-playhead-baseline.json':'library-playhead.json'),JSON.stringify({recovered,transport,pageErrors:errors},null,2));
  console.log(process.env.OBSERVE_ONLY?'Recorded baseline observations':'PASS library recovery, independent import, project switch, delete and first-play seek');
 }finally{await browser.close();await new Promise(r=>server.close(r));}
}
main().catch(e=>{console.error(e);process.exit(1)});


