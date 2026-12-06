import {IDENTITY,FPS,DEFAULTS,MAX_ITEMS,freshSettings,getTimelineMetrics,toRecipe,fromRecipe,setItemCount,snap} from './model.mjs?v=3';
import {renderFrame,overlayBounds} from './render.mjs?v=3';
import {mountMediaInsert} from '../../shared/media-insert.mjs';
import {frameStepControl,writeFrameClock} from '../../shared/frame-stamp.mjs?v=2';
import {mountPlayerScribe} from '../../shared/player-scribe.mjs?v=34';
const $=id=>document.getElementById(id),canvas=$('overlayCanvas'),ctx=canvas.getContext('2d',{alpha:true}),video=$('bedVideo'),timingCtx=$('timingCanvas').getContext('2d');
let settings=freshSettings(),time=0,playing=true,exporting=false,cancelled=false,last=performance.now(),currentOutput=null,bedURL=null,loadedSource=null,rate=1,selectedCue=-1,drag=null,geometry=null;
const recoveryKey='gs-overlay-studio-r2-recipe',oldRecoveryKey='gs-overlay-studio-r1-recipe';
const frame=()=>Math.floor(time*FPS+0.000001),duration=()=>Math.max(getTimelineMetrics(settings).totalDuration,bedURL&&loadedSource?loadedSource.duration:0),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function status(message){$('statusToast').textContent=message;}
function bedBounds(){const s=loadedSource||settings.bedSource;if(!s)return null;const scale=Math.min(1080/s.width,1920/s.height)*settings.bedScale,w=s.width*scale,h=s.height*scale;return {x:settings.bedX-w/2,y:settings.bedY-h/2,width:w,height:h};}
function updateBounds(){
 const b=$('editLayer').value==='bed'?bedBounds():geometry,locked=$('editLayer').value==='bed'?settings.bedLocked:settings.overlayLocked,visible=b&&!locked&&($('editLayer').value!=='bed'||bedURL);
 const surface=$('editBounds');surface.hidden=!visible;surface.classList.toggle('bed',$('editLayer').value==='bed');$('canvasWrapper').classList.toggle('editable',!!visible);
 $('gridGuide').hidden=!visible||!settings.snapToGrid;$('gridGuide').style.backgroundSize=`${settings.gridSize/1080*100}% ${settings.gridSize/1920*100}%`;
 if(visible)Object.assign(surface.style,{left:b.x/1080*100+'%',top:b.y/1920*100+'%',width:b.width/1080*100+'%',height:b.height/1920*100+'%'});
 const bb=bedBounds();video.style.display=bedURL?'block':'none';if(bb)Object.assign(video.style,{left:bb.x/1080*100+'%',top:bb.y/1920*100+'%',width:bb.width/1080*100+'%',height:bb.height/1920*100+'%'});
}
function paint(){
 renderFrame(ctx,settings,time);$('timeCurrent').textContent=time.toFixed(2);$('timelineScrubber').value=time;
 const pos={frame:frame(),time,fps:FPS};writeFrameClock($('frameClock'),pos);$('goFrame').max=Math.max(0,Math.ceil(duration()*FPS)-1);
 if($('timingDialog').open){timingCtx.fillStyle='#10151e';timingCtx.fillRect(0,0,1080,1920);const b=bedBounds();if(bedURL&&video.readyState>=2&&b)timingCtx.drawImage(video,b.x,b.y,b.width,b.height);timingCtx.drawImage(canvas,0,0);writeFrameClock($('timingClock'),pos);}
}
function setPlaying(value){
 if(exporting&&value)return;if(!value&&bedURL&&!video.paused&&Number.isFinite(video.currentTime))time=video.currentTime;
 playing=value;last=performance.now();$('iconPause').classList.toggle('hidden',!value);$('iconPlay').classList.toggle('hidden',value);$('timingPlay').textContent=value?'Pause':'Play';
 if(bedURL){video.playbackRate=rate;if(value&&time<loadedSource.duration-0.001){if(Math.abs(video.currentTime-time)>0.06)video.currentTime=time;video.play().catch(e=>{setPlaying(false);status('Press Play to start the video bed. '+e.message);});}else video.pause();}
}
function seekFrame(n){if(exporting)return;setPlaying(false);time=clamp(Math.round(n),0,Math.max(0,Math.ceil(duration()*FPS)-1))/FPS;if(bedURL)video.currentTime=Math.min(time,Math.max(0,loadedSource.duration-0.001));paint();}
function sync(){
 const m=getTimelineMetrics(settings);$('timelineScrubber').max=duration();$('timeTotal').textContent=duration().toFixed(2);geometry=overlayBounds(ctx,settings);
 const phases=[m.listStart,m.listCompleteTime-m.listStart,settings.holdDuration,m.totalDuration-m.exitStartTime];['barTitleIn','barListBuild','barHold','barGroupExit'].forEach((id,i)=>$(id).style.width=Math.max(0,phases[i])/duration()*100+'%');
 $('lblTitleSize').textContent=settings.titleSize;$('shadowOpacityValue').textContent=settings.shadowOpacity;$('shadowBlurValue').textContent=settings.shadowBlur;
 $('titleInDur').disabled=exporting||settings.titleInAnim==='instant';$('itemStagger').disabled=exporting||settings.timingMode==='manual';$('itemAnimDur').disabled=exporting||settings.timingMode==='manual';
 $('overlayGeometry').disabled=settings.overlayLocked||exporting;$('bedGeometry').disabled=settings.bedLocked||exporting||!bedURL;
 $('canvasWrapper').classList.remove('checkerboard','ref-backdrop','bg-neutral-950');$('canvasWrapper').classList.add({checker:'checkerboard',reference:'ref-backdrop',dark:'bg-neutral-950'}[settings.previewBgMode]);$('refTopHeader').hidden=!!bedURL||settings.previewBgMode!=='reference';
 updateBounds();if(time>duration())time=duration();
}
function changed(){currentOutput=null;sync();paint();try{localStorage.setItem(recoveryKey,JSON.stringify(toRecipe(settings)));$('recipeStatus').textContent='Recovered here automatically. Save a recipe for a portable copy; reconnect the bed file.';}catch(e){$('recipeStatus').textContent='Recovery not saved: '+e.message;}}
const fieldIds={titleText:'titleInput',titleAccentLastWord:'titleAccentToggle'};
function populate(){
 for(const [key,val] of Object.entries(settings)){const el=$(fieldIds[key]||key);if(!el)continue;if(el.type==='checkbox')el.checked=val;else el.value=['blockScale','bedScale'].includes(key)?val*100:val;}
 $('listInputsContainer').replaceChildren();settings.items.slice(0,settings.itemCount).forEach((text,i)=>{const row=document.createElement('label');row.className='lesson-input';const badge=document.createElement('span');badge.textContent=i+1+'.';const input=document.createElement('input');input.value=text;input.maxLength=120;input.setAttribute('aria-label','Lesson '+(i+1)+', bracket the highlighted words');input.oninput=()=>{settings.items[i]=input.value;changed();};row.append(badge,input);$('listInputsContainer').append(row);});
 $('bedName').textContent=settings.bedSource?.name||'No video bed';sync();paint();if($('timingDialog').open)buildCueRows();
}
function enableManual(){if(settings.timingMode==='manual')return;const m=getTimelineMetrics(settings);for(let i=0;i<settings.itemCount;i++){settings.cueFrames[i]=Math.round((m.cues[i]??(m.listStart+i*settings.itemStagger))*FPS);settings.revealFrames[i]=Math.max(1,Math.round(settings.itemAnimDur*FPS));}settings.timingMode='manual';$('timingMode').value='manual';}
function buildCueRows(){
 $('cueRows').replaceChildren();for(let i=0;i<settings.itemCount;i++){
 const row=document.createElement('div');row.className='cue-row';row.dataset.line=i;row.classList.toggle('selected',i===selectedCue);
 const mark=document.createElement('button');mark.type='button';mark.className='cue-mark';mark.textContent=(i+1)+'. '+settings.items[i]+' · Mark here';mark.disabled=!settings.listEnabled;mark.onclick=()=>{setPlaying(false);const f=frame();settings.cueFrames[i]=f;seekFrame(f);selectedCue=i;changed();buildCueRows();$('cueStatus').textContent='Line '+(i+1)+' marked at F'+f+'. Playback paused; press Play to continue.';};
 const fields=document.createElement('div');fields.className='cue-fields';for(const [key,label,min,max] of [['cueFrames','Start frame',0,90000],['revealFrames','Reveal frames',1,250]]){const lab=document.createElement('label');lab.textContent=label;const input=document.createElement('input');input.type='number';input.min=min;input.max=max;input.step=1;input.value=settings[key][i];input.setAttribute('aria-label','Line '+(i+1)+' '+label.toLowerCase());input.onchange=()=>{if(!input.checkValidity()||!Number.isInteger(Number(input.value))||input.value===''){input.value=settings[key][i];status('Enter a whole frame within the shown limits.');return;}setPlaying(false);settings[key][i]=Number(input.value);changed();};lab.append(input);fields.append(lab);}
 const go=document.createElement('button');go.type='button';go.textContent='Go';go.setAttribute('aria-label','Go to line '+(i+1)+' cue');go.onclick=()=>seekFrame(settings.cueFrames[i]);fields.append(go);row.append(mark,fields);$('cueRows').append(row);
 }
}
function openTiming(){if(exporting)return;setPlaying(false);enableManual();changed();buildCueRows();$('timingSpeed').value=rate;$('cueStatus').textContent=settings.listEnabled?'Cues use 25 fps composition frames.':'Enable the list to mark line cues.';$('timingDialog').showModal();paint();}
function changeRate(value){rate=Number(value);$('playbackRate').value=rate;$('timingSpeed').value=rate;video.playbackRate=rate;last=performance.now();}
function disconnectBed(){setPlaying(false);video.removeAttribute('src');video.load();if(bedURL)URL.revokeObjectURL(bedURL);bedURL=null;loadedSource=null;}
function sameSource(a,b){return a&&b&&['name','size','lastModified'].every(k=>a[k]===b[k]);}
async function loadBed(file){
 if(!file||exporting)return;setPlaying(false);const url=URL.createObjectURL(file),probe=document.createElement('video');probe.preload='metadata';
 try{await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('This video could not be opened. Try an MP4 supported by this browser.')),15000);probe.onloadedmetadata=()=>{clearTimeout(timer);resolve();};probe.onerror=()=>{clearTimeout(timer);reject(Error('This browser cannot play the selected video.'));};probe.src=url;});
 const source={name:file.name,size:file.size,lastModified:file.lastModified,duration:probe.duration,width:probe.videoWidth,height:probe.videoHeight};if(!Number.isFinite(source.duration)||source.duration<=0||!source.width||!source.height)throw Error('The video has no usable picture or duration.');
 const reconnect=sameSource(settings.bedSource,source);disconnectBed();bedURL=url;loadedSource=source;settings.bedSource=source;video.src=url;video.muted=$('bedMuted').checked;video.load();
 if(!reconnect){settings.bedX=540;settings.bedY=960;settings.bedScale=1;}time=0;populate();changed();$('bedStatus').textContent=(reconnect?'Reconnected: ':'Loaded: ')+file.name+' · '+source.duration.toFixed(3)+'s · '+source.width+'×'+source.height+'. Preview only; original bytes stay unchanged.';status('Bed ready. Use Line cues to set reveals against the video.');
 }catch(e){URL.revokeObjectURL(url);status(e.message);}finally{probe.removeAttribute('src');probe.load();}
}
function download(blob,name){
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
const pngBlob=()=>new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('PNG export failed.')),'image/png'));
async function fontsReady(){
  for(const weight of [800,900]){const loaded=await document.fonts.load(`italic ${weight} 88px "Barlow Condensed"`);if(!loaded.length)throw Error('The bundled typeface did not load. Reload before exporting.');}
}
function lock(value){
  exporting=value;$('recordingOverlay').classList.toggle('hidden',!value);
  document.querySelectorAll('#btnUserGuide,#controls input,#controls select,#controls button,.player-top button,.player-transport button,.player-transport input,.player-transport select,#recipeFile').forEach(el=>el.disabled=value);
  if(!value)sync();
}
function exportSnapshot(){if(!settings.titleEnabled&&!settings.listEnabled)throw Error('Enable a title or list before exporting.');return fromRecipe(toRecipe(settings));}
async function exportPNG(){
 if(exporting)return;const wasPlaying=playing;setPlaying(false);const wasTime=time;
 try{const snapshot=exportSnapshot(),m=getTimelineMetrics(snapshot);lock(true);$('recordingProgressText').textContent='Rendering full-layout PNG…';await fontsReady();renderFrame(ctx,snapshot,(m.listCompleteTime+m.exitStartTime)/2,snapshot.exportBgMode);const blob=await pngBlob();currentOutput={blob,name:'overlay-studio-layout-1080x1920.png',recipe:toRecipe(snapshot),mime:'image/png'};download(blob,currentOutput.name);status('Full-layout PNG downloaded.');}catch(e){status(e.message);}finally{lock(false);time=wasTime;setPlaying(wasPlaying);paint();}
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,Math.max(0,ms)));
async function verifyAlpha(blob,snapshot){
  const video=document.createElement('video'),url=URL.createObjectURL(blob);video.muted=true;video.playsInline=true;video.preload='auto';
  const event=(name,action)=>new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{cleanup();reject(Error('Could not verify the exported video. Try PNG or chroma export.'));},12000);
    const cleanup=()=>{clearTimeout(timer);video.removeEventListener(name,ok);video.removeEventListener('error',bad);};
    const ok=()=>{cleanup();resolve();},bad=()=>{cleanup();reject(Error('This browser could not decode its export. Try PNG or chroma export.'));};
    video.addEventListener(name,ok,{once:true});video.addEventListener('error',bad,{once:true});action();
  });
  try{
    await event('loadeddata',()=>{video.src=url;video.load();});
    const m=getTimelineMetrics(snapshot),seek=(m.listCompleteTime+m.exitStartTime)/2;
    if(!Number.isFinite(video.duration)||Math.abs(video.duration-m.totalDuration)>0.002)throw Error('The encoded duration did not match this recipe. Use PNG in this browser.');
    await event('seeked',()=>video.currentTime=seek);
    const probe=document.createElement('canvas');probe.width=1080;probe.height=1920;const p=probe.getContext('2d',{willReadFrequently:true});p.clearRect(0,0,1080,1920);p.drawImage(video,0,0);
    const pixels=p.getImageData(0,0,1080,1920).data;let clear=0,opaque=0;
    for(let i=3;i<pixels.length;i+=16){if(pixels[i]===0)clear++;if(pixels[i]===255)opaque++;}
    if(clear<500||opaque<5)throw Error('This browser exported an opaque video. Choose PNG or a chroma background for this browser.');
    await event('seeked',()=>video.currentTime=m.totalDuration-0.5/FPS);
    p.clearRect(0,0,1080,1920);p.drawImage(video,0,0);
    const end=p.getImageData(0,0,1080,1920).data;let lastMax=0,lastSum=0;
    for(let i=3;i<end.length;i+=4){lastMax=Math.max(lastMax,end[i]);lastSum+=end[i];}
    if(lastMax>4||lastSum/(1080*1920)>0.01)throw Error('The exported overlay did not finish clear. Use PNG in this browser.');
    return {clearSamples:clear,opaqueSamples:opaque,lastMax,lastMean:lastSum/(1080*1920),duration:video.duration};
  }finally{video.removeAttribute('src');video.load();URL.revokeObjectURL(url);}
}
async function exportWebM(){
  if(exporting)return;
  let output,source,finished=false;const wasPlaying=playing;setPlaying(false);const wasTime=time;cancelled=false;currentOutput=null;
  try{
    const snapshot=exportSnapshot(),m=getTimelineMetrics(snapshot);
    if(!globalThis.VideoEncoder)throw Error('Video encoding is unavailable here. Export PNG in this browser.');
    lock(true);setPlaying(false);await fontsReady();
    // Reuse the existing pinned encoder unchanged; explicit timestamps avoid live-capture drift.
    const {Output,BufferTarget,CanvasSource,WebMOutputFormat}=await import('../sxlock/vendor/mediabunny-1.62.1-gs1.mjs');
    const target=new BufferTarget();
    output=new Output({format:new WebMOutputFormat(),target});
    source=new CanvasSource(canvas,{codec:'vp9',bitrate:12000000,alpha:snapshot.exportBgMode==='transparent'?'keep':'discard',latencyMode:'quality',keyFrameInterval:1});
    output.addVideoTrack(source,{frameRate:FPS});await output.start();
    for(let frame=0;frame<m.frameCount;frame++){
      if(cancelled)throw Error('Export cancelled. Your recipe is unchanged.');
      time=frame/FPS;renderFrame(ctx,snapshot,time,snapshot.exportBgMode);
      await source.add(time,1/FPS);
      $('recordingProgressText').textContent=`Frame ${frame+1} / ${m.frameCount} · ${time.toFixed(2)}s`;
      if(frame%4===0)await wait(0); // Let phone controls and cancellation run between batches.
    }
    source.close();await output.finalize();finished=true;
    if(cancelled)throw Error('Export cancelled. Your recipe is unchanged.');
    const blob=new Blob([target.buffer],{type:'video/webm'});if(!blob.size)throw Error('The video export was empty.');
    $('recordingProgressText').textContent='Checking transparency…';
    const alpha=snapshot.exportBgMode==='transparent'?await verifyAlpha(blob,snapshot):null;
    if(cancelled)throw Error('Export cancelled. Your recipe is unchanged.');
    const suffix=snapshot.exportBgMode==='transparent'?'alpha':snapshot.exportBgMode;
    currentOutput={blob,mime:'video/webm',name:`overlay-studio-${suffix}-1080x1920.webm`,recipe:toRecipe(snapshot),alpha};
    download(blob,currentOutput.name);status(alpha?'WebM downloaded. Decoded transparency verified in this browser.':'Chroma WebM downloaded.');
  }catch(e){status(e.message||'Export failed. Your recipe is unchanged.');}
  finally{
    if(output&&!finished)try{await output.cancel();}catch{}
    lock(false);time=wasTime;if(bedURL)video.currentTime=Math.min(time,loadedSource.duration-0.001);setPlaying(wasPlaying);paint();
  }
}
$('btnUserGuide').onclick=()=>{if(exporting)return;setPlaying(false);const frame=$('userGuideFrame');if(!frame.getAttribute('src'))frame.src=frame.dataset.guideSrc;$('userGuideDialog').showModal();};
$('closeUserGuide').onclick=()=>$('userGuideDialog').close();
$('userGuideFrame').addEventListener('load',()=>{$('userGuideFrame').contentDocument?.addEventListener('keydown',event=>{if(event.key==='Escape'&&$('userGuideDialog').open){event.preventDefault();$('userGuideDialog').close();}});});
$('btnCancelExport').onclick=()=>{cancelled=true;};$('btnExportPng').onclick=exportPNG;$('btnExportWebm').onclick=exportWebM;
$('btnSaveRecipe').onclick=()=>{try{download(new Blob([JSON.stringify(toRecipe(settings),null,2)+'\n'],{type:'application/json'}),'overlay-studio-r2-recipe.json');status('Portable recipe downloaded. Reconnect its original bed video on another device.');}catch(e){status(e.message);}};
$('btnOpenRecipe').onclick=()=>$('recipeFile').click();
$('recipeFile').onchange=async()=>{try{const file=$('recipeFile').files[0];if(!file)return;if(file.size>100000)throw Error('This recipe file is too large.');const loaded=fromRecipe(JSON.parse(await file.text()));setPlaying(false);if(!sameSource(loaded.bedSource,loadedSource))disconnectBed();settings=loaded;time=0;if(bedURL)video.currentTime=0;populate();changed();$('bedStatus').textContent=settings.bedSource&&!bedURL?'Reconnect '+settings.bedSource.name+' to preview the saved bed.':'Video bed is a preview reference.';status('Recipe opened.');}catch(e){status(e.message);}finally{$('recipeFile').value='';}};
$('btnPlayPause').onclick=()=>{if(!playing&&time>=duration()-1/FPS)seekFrame(0);setPlaying(!playing);};$('btnRestart').onclick=()=>seekFrame(0);
$('timelineScrubber').oninput=e=>seekFrame(Math.round(Number(e.target.value)*FPS));
for(const [id,direction] of [['btnBackFrame',-1],['btnNextFrame',1],['timingBack',-1],['timingNext',1]])frameStepControl($(id),{getFrame:frame,seek:seekFrame,direction});
for(const [id,n] of [['btnBack25',-25],['btnNext25',25],['timingBack25',-25],['timingNext25',25]])$(id).onclick=()=>seekFrame(frame()+n);
for(const [id,input] of [['btnGoFrame','goFrame'],['timingGo','timingGoFrame']])$(id).onclick=()=>{const n=Number($(input).value);if($(input).value===''||!Number.isInteger(n)||n<0){status('Enter a whole frame number.');return;}seekFrame(n);};
$('playbackRate').onchange=e=>changeRate(e.target.value);$('timingSpeed').onchange=e=>changeRate(e.target.value);$('timingPlay').onclick=()=>$('btnPlayPause').click();
$('openTiming').onclick=openTiming;$('openTimingTop').onclick=openTiming;$('closeTiming').onclick=()=>{setPlaying(false);$('timingDialog').close();};$('timingDialog').addEventListener('cancel',()=>setPlaying(false));
$('timingMode').onchange=()=>{if($('timingMode').value==='manual')openTiming();else{setPlaying(false);settings.timingMode='stagger';changed();}};
for(let n=1;n<=MAX_ITEMS;n++){const o=document.createElement('option');o.value=n;o.textContent=n;$('itemCount').append(o);}
$('itemCount').onchange=()=>{setItemCount(settings,Number($('itemCount').value));populate();changed();};
$('btnResetDefaults').onclick=()=>{settings.titleText=DEFAULTS.titleText;DEFAULTS.items.forEach((v,i)=>settings.items[i]=v);while(settings.cueFrames.length<settings.items.length){settings.cueFrames.push(DEFAULTS.cueFrames[settings.cueFrames.length]);settings.revealFrames.push(10);}populate();changed();status('Default wording restored; timing and placement retained.');};
const transforms=new Set(['posX','posY','blockScale','bedX','bedY','bedScale']);
for(const key of Object.keys(DEFAULTS)){
 if(['items','itemCount','timingMode','bedSource','cueFrames','revealFrames'].includes(key))continue;const el=$(fieldIds[key]||key);if(!el)continue;
 el.addEventListener(el.type==='range'||el.type==='text'?'input':'change',()=>{const numeric=el.type==='range'||el.type==='number';if(numeric&&(el.value===''||!el.checkValidity())){status('Enter a value within the shown limits.');return;}if(transforms.has(key)&&((key.startsWith('bed')?settings.bedLocked:settings.overlayLocked))){populate();return;}let v=el.type==='checkbox'?el.checked:numeric?Number(el.value):el.value;
 if(transforms.has(key)){if(key==='blockScale'||key==='bedScale'){const width=key==='blockScale'?820:(bedBounds()?.width/settings.bedScale||1080);v=clamp(snap(width*v/100,settings)/width,Number(el.min)/100,Number(el.max)/100);}else v=clamp(snap(v,settings),Number(el.min),Number(el.max));}
 settings[key]=v;if(transforms.has(key))el.value=['blockScale','bedScale'].includes(key)?+(v*100).toFixed(3):v;changed();});
}
$('editLayer').onchange=updateBounds;
for(const id of ['pickBed','pickBedTop'])$(id).onclick=()=>$('bedFile').click();$('bedFile').onchange=async()=>{await loadBed($('bedFile').files[0]);$('bedFile').value='';};
$('removeBed').onclick=()=>{disconnectBed();settings.bedSource=null;populate();changed();$('bedStatus').textContent='Video bed removed. Cues and overlay settings retained.';};$('bedMuted').onchange=()=>video.muted=$('bedMuted').checked;
video.addEventListener('seeked',paint);video.addEventListener('loadeddata',paint);video.addEventListener('error',()=>{if(bedURL){setPlaying(false);status('The video bed could not play. Reconnect a supported original video.');}});
for(const id of ['fitBed','fillBed'])$(id).onclick=()=>{if(settings.bedLocked||!loadedSource)return;settings.bedX=540;settings.bedY=960;settings.bedScale=id==='fitBed'?1:Math.max(1080/loadedSource.width,1920/loadedSource.height)/Math.min(1080/loadedSource.width,1920/loadedSource.height);populate();changed();};
$('centerOverlay').onclick=()=>{if(settings.overlayLocked)return;settings.posX=snap((1080-820*settings.blockScale)/2,settings);populate();changed();};
$('fitOverlay').onclick=()=>{if(settings.overlayLocked)return;const b=overlayBounds(ctx,{...settings,blockScale:1});settings.blockScale=clamp(Math.min(920/820,1700/b.height),0.1,3);settings.posX=snap((1080-820*settings.blockScale)/2,settings);settings.posY=snap(110-b.top*settings.blockScale,settings);populate();changed();};
for(const group of document.querySelectorAll('[data-nudge-layer]'))for(const button of group.querySelectorAll('[data-dx],[data-dy]'))button.onclick=()=>{const bed=group.dataset.nudgeLayer==='bed';if(bed?settings.bedLocked:settings.overlayLocked)return;const step=settings.snapToGrid?settings.gridSize:1;const x=bed?'bedX':'posX',y=bed?'bedY':'posY';settings[x]=clamp(snap(settings[x]+Number(button.dataset.dx||0)*step,settings),bed?-2160:-2160,bed?3240:2160);settings[y]=clamp(snap(settings[y]+Number(button.dataset.dy||0)*step,settings),bed?-3840:-1920,bed?5760:3840);populate();changed();};
$('canvasWrapper').addEventListener('pointerdown',e=>{if(exporting||e.button!==0)return;const bed=$('editLayer').value==='bed';if((bed?settings.bedLocked:settings.overlayLocked)||bed&&!bedURL)return;setPlaying(false);const rect=$('canvasWrapper').getBoundingClientRect(),b=bed?bedBounds():geometry;drag={id:e.pointerId,startX:e.clientX,startY:e.clientY,rect,bed,resize:!!e.target.closest('#resizeHandle'),x:settings[bed?'bedX':'posX'],y:settings[bed?'bedY':'posY'],scale:settings[bed?'bedScale':'blockScale'],width:b.width};$('canvasWrapper').setPointerCapture(e.pointerId);e.preventDefault();});
$('canvasWrapper').addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;const dx=(e.clientX-drag.startX)*1080/drag.rect.width,dy=(e.clientY-drag.startY)*1920/drag.rect.height;
 if(drag.resize){const width=Math.max(1,drag.width+(dx+dy*drag.width/Math.max(geometry?.height||1920,1))/2);settings[drag.bed?'bedScale':'blockScale']=clamp(snap(width,settings)/drag.width*drag.scale,0.1,drag.bed?10:3);}else{settings[drag.bed?'bedX':'posX']=clamp(snap(drag.x+dx,settings),-2160,drag.bed?3240:2160);settings[drag.bed?'bedY':'posY']=clamp(snap(drag.y+dy,settings),drag.bed?-3840:-1920,drag.bed?5760:3840);}sync();paint();});
function finishDrag(e){if(!drag||e.pointerId!==drag.id)return;drag=null;populate();changed();}
$('canvasWrapper').addEventListener('pointerup',finishDrag);$('canvasWrapper').addEventListener('pointercancel',finishDrag);$('canvasWrapper').addEventListener('lostpointercapture',finishDrag);
for(const [id,open] of [['collapseAll',false],['expandAll',true]])$(id).onclick=()=>document.querySelectorAll('#controls>details').forEach(d=>d.open=open);
mountPlayerScribe($('scribeLaunch'),{tool:'overlay-studio',media:video,section:$('editorScribe'),clock:$('frameClock'),source:()=>settings.bedSource?settings.bedSource.name+' · '+settings.bedSource.size+' · '+settings.bedSource.lastModified:'Overlay Studio · title and list',sourceElement:$('bedName'),sourceReady:()=>true,pauseEditor:()=>setPlaying(false),getPosition:()=>({frame:frame(),time,fps:FPS}),restoreMark:entry=>{if(Number.isInteger(entry.frame))seekFrame(entry.frame);}});
$('editorScribe').addEventListener('toggle',()=>{if($('editorScribe').open)setPlaying(false);});
mountMediaInsert({host:$('insertMediaHost'),pause:()=>setPlaying(false),status,getChoices:()=>{if(!currentOutput)throw Error('Export a PNG or WebM first. Changes require a fresh export.');const o=currentOutput;return [{label:'Insert current overlay',description:'Open this exported overlay and its recipe in CapLock.',source:()=>({blob:o.blob,name:o.name,mime:o.mime,seconds:0,frame:0,fps:FPS,origin:{tool:IDENTITY.name,toolId:IDENTITY.toolId,release:IDENTITY.release,sourceName:o.name,sourceKind:'rendered'},checkpoint:o.recipe})}];}});
async function init(){
 try{const raw=localStorage.getItem(recoveryKey)||localStorage.getItem(oldRecoveryKey);if(raw){settings=fromRecipe(JSON.parse(raw));$('recipeStatus').textContent='Recovered the last settings on this device.';}}catch{$('recipeStatus').textContent='Saved recovery was unreadable. Defaults loaded; open a saved recipe.';}
 const sections=[...document.querySelectorAll('#controls>details')];
 try{const opened=JSON.parse(localStorage.getItem('gs-overlay-studio-r2-sections')||'{}');for(const d of sections)if(typeof opened[d.id]==='boolean')d.open=opened[d.id];}catch{}
 for(const d of sections)d.addEventListener('toggle',()=>{try{localStorage.setItem('gs-overlay-studio-r2-sections',JSON.stringify(Object.fromEntries(sections.map(x=>[x.id,x.open]))));}catch{}});
 populate();if(settings.bedSource)$('bedStatus').textContent='Reconnect '+settings.bedSource.name+' to preview the saved bed.';
 try{await fontsReady();geometry=overlayBounds(ctx,settings);document.body.dataset.ready='true';paint();}catch(e){status(e.message);$('btnExportPng').disabled=true;$('btnExportWebm').disabled=true;setPlaying(false);return;}
 function tick(now){if(!exporting){if(playing){if(bedURL&&!video.paused&&!video.ended)time=video.currentTime;else if(!bedURL||time>=loadedSource.duration-0.06)time+=(now-last)/1000*rate;if(time>=duration()){if(bedURL){time=duration()-1/FPS;setPlaying(false);}else time=0;}}paint();}last=now;requestAnimationFrame(tick);}last=performance.now();requestAnimationFrame(tick);
}
init();
