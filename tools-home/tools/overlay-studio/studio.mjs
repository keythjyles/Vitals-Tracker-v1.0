import {IDENTITY,FPS,DEFAULTS,freshSettings,getTimelineMetrics,toRecipe,fromRecipe} from './model.mjs';
import {renderFrame} from './render.mjs';
import {mountMediaInsert} from '../../shared/media-insert.mjs';

const $ = id => document.getElementById(id);
const canvas=$('overlayCanvas'),ctx=canvas.getContext('2d',{alpha:true});
let settings=freshSettings(),time=0,playing=true,exporting=false,cancelled=false,last=performance.now(),currentOutput=null;
const recoveryKey='gs-overlay-studio-r1-recipe';
function status(message){$('statusToast').textContent=message;}
function paint(){renderFrame(ctx,settings,time);$('timeCurrent').textContent=time.toFixed(2);$('timelineScrubber').value=time;}
function setPlaying(value){playing=value;last=performance.now();$('iconPause').classList.toggle('hidden',!value);$('iconPlay').classList.toggle('hidden',value);}
function sync(){
  const m=getTimelineMetrics(settings);$('timelineScrubber').max=m.totalDuration;$('timeTotal').textContent=m.totalDuration.toFixed(2);
  const phases=[m.listStart,m.listCompleteTime-m.listStart,settings.holdDuration,m.totalDuration-m.exitStartTime];
  ['barTitleIn','barListBuild','barHold','barGroupExit'].forEach((id,i)=>$(id).style.width=`${phases[i]/m.totalDuration*100}%`);
  const rangeLabels={titleSize:['lblTitleSize',0],titleInDur:['lblTitleInDur',2],itemStagger:['lblStagger',2],itemAnimDur:['lblItemDur',2],holdDuration:['lblHoldDur',2],exitDuration:['lblExitDur',2],posY:['lblYOffset',0],blockScale:['lblScale',0]};
  for(const [key,[id,decimals]] of Object.entries(rangeLabels))$(id).textContent=(settings[key]*(key==='blockScale'?100:1)).toFixed(decimals);
  $('titleInDur').disabled=settings.titleInAnim==='instant';
  const wrapper=$('canvasWrapper');wrapper.classList.remove('checkerboard','ref-backdrop','bg-neutral-950');
  wrapper.classList.add({checker:'checkerboard',reference:'ref-backdrop',dark:'bg-neutral-950'}[settings.previewBgMode]);
  $('refTopHeader').classList.toggle('hidden',settings.previewBgMode!=='reference');
  if(time>m.totalDuration)time=m.totalDuration;
}
function changed(){currentOutput=null;sync();paint();try{localStorage.setItem(recoveryKey,JSON.stringify(toRecipe(settings)));$('recipeStatus').textContent='Recovered here automatically. Save recipe to keep a portable copy.';}catch{$('recipeStatus').textContent='Browser recovery unavailable. Use Save recipe.';}}
function populate(){
  const ids={titleText:'titleInput',titleAccentLastWord:'titleAccentToggle'};
  for(const key of Object.keys(settings)){
    if(key==='items')continue;const el=$(ids[key]||key);if(!el)continue;
    if(el.type==='checkbox')el.checked=settings[key];else el.value=key==='blockScale'?settings[key]*100:settings[key];
  }
  $('listInputsContainer').replaceChildren();
  settings.items.forEach((text,i)=>{const row=document.createElement('label');row.className='lesson-input';const badge=document.createElement('span');badge.textContent=`${i+1}.`;const input=document.createElement('input');input.type='text';input.value=text;input.maxLength=120;input.setAttribute('aria-label',`Lesson ${i+1}, bracket the highlighted words`);input.oninput=()=>{settings.items[i]=input.value;changed();};row.append(badge,input);$('listInputsContainer').append(row);});
  sync();paint();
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
  document.querySelectorAll('#controls input,#controls select,#controls button,.export-actions button,.recipe-toolbar button,#recipeFile,#btnPlayPause,#btnRestart,#timelineScrubber').forEach(el=>el.disabled=value);
  if(!value)sync();
}
async function exportPNG(){
  if(exporting)return;
  try{const snapshot=fromRecipe(toRecipe(settings)),m=getTimelineMetrics(snapshot);lock(true);$('recordingProgressText').textContent='Rendering full-list PNG…';await fontsReady();renderFrame(ctx,snapshot,(m.listCompleteTime+m.exitStartTime)/2,snapshot.exportBgMode);const blob=await pngBlob();currentOutput={blob,name:'5-life-lessons-overlay-1080x1920.png',recipe:toRecipe(snapshot),mime:'image/png'};download(blob,currentOutput.name);status('Full-list PNG downloaded.');}catch(e){status(e.message);}finally{lock(false);paint();}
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
    if(clear<50000||opaque<100)throw Error('This browser exported an opaque video. Choose PNG or a chroma background for this browser.');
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
  let output,source,finished=false;const wasPlaying=playing;cancelled=false;currentOutput=null;
  try{
    const snapshot=fromRecipe(toRecipe(settings)),m=getTimelineMetrics(snapshot);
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
    currentOutput={blob,mime:'video/webm',name:`5-life-lessons-${suffix}-1080x1920.webm`,recipe:toRecipe(snapshot),alpha};
    download(blob,currentOutput.name);status(alpha?'WebM downloaded. Decoded transparency verified in this browser.':'Chroma WebM downloaded.');
  }catch(e){status(e.message||'Export failed. Your recipe is unchanged.');}
  finally{
    if(output&&!finished)try{await output.cancel();}catch{}
    lock(false);time=0;setPlaying(wasPlaying);paint();
  }
}
$('btnCancelExport').onclick=()=>{cancelled=true;};
$('btnExportPng').onclick=exportPNG;$('btnExportWebm').onclick=exportWebM;
$('btnSaveRecipe').onclick=()=>{try{download(new Blob([JSON.stringify(toRecipe(settings),null,2)+'\n'],{type:'application/json'}),'overlay-studio-recipe.json');status('Portable recipe downloaded.');}catch(e){status(e.message);}};
$('btnOpenRecipe').onclick=()=>$('recipeFile').click();
$('recipeFile').onchange=async()=>{try{const file=$('recipeFile').files[0];if(!file)return;if(file.size>100000)throw Error('This recipe file is too large.');const loaded=fromRecipe(JSON.parse(await file.text()));settings=loaded;time=0;currentOutput=null;populate();changed();status('Recipe opened.');}catch(e){status(e.message);}finally{$('recipeFile').value='';}};
$('btnPlayPause').onclick=()=>{if(!playing&&time>=getTimelineMetrics(settings).totalDuration)time=0;setPlaying(!playing);};
$('btnRestart').onclick=()=>{time=0;paint();setPlaying(true);};
$('timelineScrubber').oninput=e=>{setPlaying(false);time=Number(e.target.value);paint();};
$('btnResetDefaults').onclick=()=>{settings.titleText=DEFAULTS.titleText;settings.items=[...DEFAULTS.items];populate();changed();status('Default title and lesson text restored.');};
for(const [key,id] of Object.entries({titleText:'titleInput',titleAccentLastWord:'titleAccentToggle',titleInAnim:'titleInAnim',titleInDur:'titleInDur',titleSize:'titleSize',itemStagger:'itemStagger',itemAnimDur:'itemAnimDur',holdDuration:'holdDuration',exitDuration:'exitDuration',groupExitAnim:'groupExitAnim',posY:'posY',blockScale:'blockScale',previewBgMode:'previewBgMode',exportBgMode:'exportBgMode'})){
  const el=$(id);el.addEventListener(el.type==='checkbox'||el.tagName==='SELECT'?'change':'input',()=>{settings[key]=el.type==='checkbox'?el.checked:el.type==='range'?Number(el.value)/(key==='blockScale'?100:1):el.value;changed();});
}
// Source labels become programmatically associated; every phone control remains touchable.
for(const label of document.querySelectorAll('#controls label:not([for])')){const input=label.querySelector('input,select')||label.parentElement.querySelector('input,select');if(input?.id)label.htmlFor=input.id;}
mountMediaInsert({host:$('insertMediaHost'),pause:()=>setPlaying(false),status,getChoices:()=>{
  if(!currentOutput)throw Error('Export a PNG or WebM first. Changes require a fresh export.');
  const output=currentOutput;
  return [{label:'Insert current overlay',description:'Open this exported overlay and its recipe in CapLock.',source:()=>({blob:output.blob,name:output.name,mime:output.mime,seconds:0,frame:0,fps:FPS,origin:{tool:IDENTITY.name,toolId:IDENTITY.toolId,release:IDENTITY.release,sourceName:output.name,sourceKind:'rendered'},checkpoint:output.recipe})}];
}});
async function init(){
  try{const raw=localStorage.getItem(recoveryKey);if(raw){settings=fromRecipe(JSON.parse(raw));$('recipeStatus').textContent='Recovered your last settings on this device.';}}catch{$('recipeStatus').textContent='Saved browser recovery was unreadable. Defaults loaded; you can open a recipe.';}
  populate();try{await fontsReady();document.body.dataset.ready='true';paint();}catch(e){status(e.message);$('btnExportPng').disabled=true;$('btnExportWebm').disabled=true;setPlaying(false);return;}
  function tick(now){if(!exporting){if(playing){time+=(now-last)/1000;if(time>getTimelineMetrics(settings).totalDuration)time=0;}paint();}last=now;requestAnimationFrame(tick);}
  last=performance.now();requestAnimationFrame(tick);
}
init();
