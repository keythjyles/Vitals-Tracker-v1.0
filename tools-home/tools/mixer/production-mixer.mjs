import {VERSION, ROLES, clamp, newRecipe, newTrack, normalizeRecipe, scheduleTrack, trackGainAt, trackWindow, duckingCurve, inspectPCM, wavBlob} from './mix-model.mjs?v=3.0';
import {Input, ALL_FORMATS, BlobSource} from '../sxlock/vendor/mediabunny-1.62.1-gs1.mjs';
import {readSourceAudio} from '../caplock/source-audio.mjs?v=36';
import {inspectVideo, isCfr, exportVideo} from '../sxlock/export-engine.mjs?v=26';
import {mountMediaInsert} from '../../shared/media-insert.mjs?v=1';

const $=id=>document.getElementById(id), v=$('video'), SR=48000, DB='gs-production-mixer-v3';
let recipe=newRecipe(), videoFile=null, videoUrl=null, context=null, nodes=[], playing=false, playhead=0, anchor=0, startAt=0;
let busy=false, restoring=false, editTimer=null, saveTimer=null, savedRevision=0, readyResolve, loadToken=0, saving=Promise.resolve();
let dataEpoch=0, sourceLoading=0;
const sourceTokens=new Map();
const sources=new Map(), buffers=new Map(), resultUrls=[];
const status=text=>$('status').textContent=text;
const uid=()=>crypto.randomUUID();
const hash=async blob=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))].map(n=>n.toString(16).padStart(2,'0')).join('');
const guard=fn=>(...args)=>Promise.resolve().then(()=>fn(...args)).catch(e=>{status(e.message);console.error('Audio Mixer:',e.message);});
function loadGates(){const blocked=busy||restoring||sourceLoading>0;for(const b of document.querySelectorAll('[data-mix-play],#restart,#render'))b.disabled=blocked;}
function beginLoad(id){sourceLoading++;const token={epoch:dataEpoch,sequence:(sourceTokens.get(id)||0)+1};sourceTokens.set(id,token.sequence);loadGates();return token;}
function validLoad(id,token,tr){return token.epoch===dataEpoch&&sourceTokens.get(id)===token.sequence&&(!tr||recipe.tracks.find(t=>t.id===id)===tr);}
function endLoad(){sourceLoading--;loadGates();}
async function db(){return new Promise((ok,no)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>{r.result.createObjectStore('state');r.result.createObjectStore('sources');};r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});}
async function stored(store,key,value){const d=await db();try{return await new Promise((ok,no)=>{const tx=d.transaction(store,value===undefined?'readonly':'readwrite'),req=value===undefined?tx.objectStore(store).get(key):tx.objectStore(store).put(value,key);let result;req.onsuccess=()=>result=req.result;tx.oncomplete=()=>ok(result);tx.onerror=()=>no(tx.error);tx.onabort=()=>no(tx.error||Error('Recovery save cancelled.'));});}finally{d.close();}}
function snapshot(){const out=structuredClone(recipe);out.transport={playheadSeconds:now()};out.videoVolume=out.tracks.find(t=>t.id==='bed')?.volume??0;out.timingUnit='seconds';out.rendered=false;return out;}
function checkpoint(){if(restoring)return;clearTimeout(saveTimer);const revision=++savedRevision,state=snapshot();try{localStorage.setItem(DB+'.recipe',JSON.stringify(state));}catch(e){$('recovery').textContent='Immediate recovery checkpoint failed; save a settings file.';}
  saveTimer=setTimeout(()=>{saving=saving.catch(()=>{}).then(()=>stored('state','current',state)).then(()=>{if(revision===savedRevision)$('recovery').textContent='Adjustments saved for recovery in this browser.';}).catch(e=>{$('recovery').textContent='Recovery save failed: '+e.message+'. Save a settings file.';});},250);}
async function flush(){clearTimeout(saveTimer);const state=snapshot();localStorage.setItem(DB+'.recipe',JSON.stringify(state));saving=saving.catch(()=>{}).then(()=>stored('state','current',state));await saving;}
async function audioContext(){if(!context||context.state==='closed')context=new AudioContext({sampleRate:SR});await context.resume();return context;}
function now(){return playing?(videoFile?v.currentTime:Math.min(recipe.duration,startAt+context.currentTime-anchor)):playhead;}
function stopNodes(){for(const n of nodes)n.disconnect();nodes=[];}
let activeDuck=[];
function paint(){const at=now();$('clock').textContent=at.toFixed(3)+' s / '+recipe.duration.toFixed(3)+' s'+(recipe.fps?' · '+recipe.fps+' fps':'');
  for(const button of document.querySelectorAll('[data-mix-play]')){button.textContent=playing?'Pause mix':'Play mix';button.setAttribute('aria-pressed',String(playing));}
  const duck=playing?activeDuck:duckingCurve(recipe,buffers);
  recipe.tracks.forEach((tr,i)=>{const out=$('now'+i);if(out)out.textContent=(trackGainAt(tr,recipe,at,buffers.get(tr.id),duck)*100).toFixed(1)+'%';});
}
function schedule(){stopNodes();if(!playing)return;const at=now();activeDuck=duckingCurve(recipe,buffers);
  for(const tr of recipe.tracks){const buffer=buffers.get(tr.id);if(buffer){const n=scheduleTrack(context,buffer,tr,recipe,at,recipe.duration,context.destination,context.currentTime,activeDuck);if(n)nodes.push(n);}}
}
let playRequest=false;
async function play(){if(busy||restoring||sourceLoading)throw Error('Wait for media loading or rendering to finish.');if(!recipe.duration)throw Error('Load audio or a video first.');
  if(playRequest)return;await audioContext();if(playing){pause();return;}if(playhead>=recipe.duration-.001)playhead=0;
  playRequest=true;try{if(videoFile){v.currentTime=playhead;v.muted=true;await v.play();}
    startAt=playhead;anchor=context.currentTime;playing=true;schedule();paint();status('Playing the combined mix.');
  }finally{playRequest=false;}
}
function pause(){if(playing)playhead=now();playing=false;v.pause();stopNodes();paint();checkpoint();}
function seek(at){pause();playhead=clamp(at,0,recipe.duration);if(videoFile)v.currentTime=playhead;$('seekTime').value=playhead.toFixed(3);paint();checkpoint();}
function edited(){checkpoint();paint();if(playing){clearTimeout(editTimer);editTimer=setTimeout(schedule,40);} }
setInterval(()=>{if(playing){if(now()>=recipe.duration-.001){pause();playhead=recipe.duration;}paint();}},50);
v.addEventListener('pause',()=>{if(playing)pause();});
v.addEventListener('seeking',()=>{if(videoFile){stopNodes();playhead=v.currentTime;paint();}});
v.addEventListener('seeked',()=>{if(videoFile){playhead=v.currentTime;if(playing)schedule();paint();}});
v.addEventListener('play',()=>{if(!playing&&!playRequest)void play().catch(e=>{v.pause();status(e.message);});});

function field(parent,label,id,value,write,{min=0,max=86400,step=.1,blank=false}={}){
  const wrap=document.createElement('label');wrap.textContent=label;const input=document.createElement('input');input.type='number';input.id=id;input.min=min;input.max=max;input.step=step;input.value=value??'';if(blank)input.placeholder='EOF';
  input.dataset.accepted=String(value??'');
  input.addEventListener('change',()=>{if(busy||restoring)return;const x=input.value===''&&blank?null:input.valueAsNumber;if(x!==null&&(!Number.isFinite(x)||x<min||x>max)){status('Enter '+label+' between '+min+' and '+max+'.');input.value=input.dataset.accepted;return;}input.dataset.accepted=String(x??'');write(x);edited();});wrap.append(input);parent.append(wrap);return input;
}
function button(parent,text,fn,id){const b=document.createElement('button');b.type='button';b.textContent=text;if(id)b.id=id;b.onclick=guard(fn);parent.append(b);return b;}
function level(parent,label,id,value,write){const row=document.createElement('div');row.className='level-row';const wrap=document.createElement('label');wrap.textContent=label;const out=document.createElement('output');out.id=id+'Label';out.textContent=value+'%';wrap.append(' ',out);const slider=document.createElement('input');slider.type='range';slider.min=0;slider.max=100;slider.step=1;slider.id=id;slider.value=value;wrap.append(slider);row.append(wrap);const b=button(row,'Play mix',()=>playToggle());b.dataset.mixPlay='';parent.append(row);
  const exact=document.createElement('div');exact.className='pair';const number=field(exact,'Exact %',id+'Exact',value,x=>set(x),{max:100,step:1});
  function set(x){if(busy||restoring)return;x=clamp(Math.round(x));slider.value=number.value=x;number.dataset.accepted=String(x);out.textContent=x+'%';write(x);edited();}
  slider.oninput=()=>set(slider.value);button(exact,'−5%',()=>set(Number(slider.value)-5));button(exact,'+5%',()=>set(Number(slider.value)+5));parent.append(exact);
}
async function playToggle(){if(playing)pause();else await play();}
function disclosure(parent,title){const d=document.createElement('details'),s=document.createElement('summary');s.textContent=title;d.append(s);parent.append(d);return d;}
function pair(parent){const d=document.createElement('div');d.className='pair';parent.append(d);return d;}
function renderMasters(){const host=$('masters');host.querySelectorAll('.master').forEach(e=>e.remove());for(const role of ROLES){const d=document.createElement('div');d.className='master';level(d,role==='effects'?'Sound effects':role[0].toUpperCase()+role.slice(1),'master-'+role,recipe.masters[role],x=>recipe.masters[role]=x);host.append(d);}}
function renderTracks(){const host=$('tracks'),open=[...host.querySelectorAll('details[open]')].map(e=>e.dataset.detail);host.replaceChildren();recipe.tracks.forEach((tr,i)=>{
  const d=document.createElement('article');d.className='track';d.dataset.trackId=tr.id;
  const heading=document.createElement('div');heading.className='track-heading';const h=document.createElement('h3');h.id='name'+i;h.textContent=tr.id==='bed'?'Original video sound':tr.file||'Audio layer '+(i+1);heading.append(h);
  const role=document.createElement('select');role.id='role'+i;role.setAttribute('aria-label','Channel for '+h.textContent);for(const r of ROLES)role.add(new Option(r==='effects'?'Sound effects':r,r));role.value=tr.role;role.onchange=()=>{tr.role=role.value;edited();};heading.append(role);d.append(heading);
  if(tr.id!=='bed'){const load=document.createElement('input');load.type='file';load.accept='audio/*,video/mp4';load.id='file'+i;load.setAttribute('aria-label','Replace source for '+h.textContent);load.onchange=guard(async()=>{if(load.files[0])await replaceSource(tr.id,load.files[0]);});d.append(load);}
  const enabled=document.createElement('label');enabled.className='check';const check=document.createElement('input');check.type='checkbox';check.id='on'+i;check.checked=tr.enabled;check.onchange=()=>{tr.enabled=check.checked;edited();};enabled.append(check,'Enable layer');d.append(enabled);
  level(d,'Layer level',tr.id==='bed'?'bed':'vol'+i,tr.volume,x=>tr.volume=x);
  const info=document.createElement('p');info.id='limit'+i;info.className='muted';const buffer=buffers.get(tr.id);const w=buffer?trackWindow(tr,buffer,recipe.duration):null;
  info.textContent='Video end: '+(videoFile?recipe.duration.toFixed(3)+' s':'audio-only')+' · Source length: '+(buffer?buffer.duration.toFixed(3)+' s':'load sound')+(w?' · Layer OUT: '+w.end.toFixed(3)+' s':'');d.append(info);
  const live=document.createElement('p');live.append('Now applied gain: ');const out=document.createElement('output');out.id='now'+i;out.className='now';live.append(out);d.append(live);
  const timing=disclosure(d,'Source trim and placement');timing.dataset.detail=tr.id+'-timing';const row=pair(timing);
  field(row,'Timeline start (s)','start'+i,tr.startSeconds,x=>{tr.startSeconds=x;renderTracks();},{min:-86400,step:.001});
  field(row,'Source IN (s)','offset'+i,tr.offset,x=>{tr.offset=x;renderTracks();},{step:.001});
  field(row,'Source OUT (s)','sourceOut'+i,tr.sourceOut,x=>{tr.sourceOut=x;renderTracks();},{step:.001,blank:true});
  field(row,'Speed ×','rate'+i,tr.rate,x=>{tr.rate=x;renderTracks();},{min:.25,max:4,step:.01});
  button(timing,'Trim to video end · keep speed',()=>{if(!buffer||!recipe.duration)throw Error('Load the project and sound first.');tr.sourceOut=Math.min(tr.sourceOut??buffer.duration,buffer.duration,tr.offset+Math.max(0,recipe.duration-tr.startSeconds)*tr.rate);renderTracks();edited();},'fit'+i);
  const fades=pair(timing);field(fades,'Fade in (s)','fi'+i,tr.fadeIn,x=>tr.fadeIn=x);field(fades,'Fade out (s)','fo'+i,tr.fadeOut,x=>tr.fadeOut=x);
  const prog=disclosure(d,'Volume progression');prog.dataset.detail=tr.id+'-progression';field(prog,'Beginning level %','initial'+i,tr.initialLevel,x=>tr.initialLevel=x,{max:100,step:1});
  tr.points.forEach((p,j)=>{const r=pair(prog);r.classList.add('cue');field(r,'Starts (s)',`pointStart${i}-${j}`,p.start,x=>{p.start=x;tr.points.sort((a,b)=>a.start-b.start);renderTracks();});field(r,'Target %',`pointLevel${i}-${j}`,p.target,x=>p.target=x,{max:100,step:1});field(r,'Transition (s)',`pointLength${i}-${j}`,p.transition==='eof'?null:p.transition,x=>p.transition=x===null?'eof':x,{blank:true});button(r,'Remove',()=>{tr.points.splice(j,1);renderTracks();edited();});});
  button(prog,'Add transition from playhead',()=>{const point={start:now(),target:tr.initialLevel,transition:'eof'};tr.points.push(point);tr.points.sort((a,b)=>a.start-b.start);renderTracks();$('pointLevel'+i+'-'+tr.points.indexOf(point))?.closest('details').setAttribute('open','');edited();});
  const hint=document.createElement('p');hint.className='muted';hint.textContent='Blank transition reaches the target at project EOF. Set 0 for an immediate change. Layer and channel levels leave these points intact.';prog.append(hint);
  const reductions=disclosure(d,'Fixed passage reductions');reductions.dataset.detail=tr.id+'-passages';
  tr.passages.forEach((p,j)=>{const r=pair(reductions);r.classList.add('cue');field(r,'From (s)',`passageStart${i}-${j}`,p.start,x=>p.start=x);field(r,'To (s)',`passageEnd${i}-${j}`,p.end,x=>p.end=x,{blank:true});field(r,'Lower by %',`passageLevel${i}-${j}`,p.reduction,x=>p.reduction=x,{max:100,step:1});field(r,'Ease down (s)',`passageAttack${i}-${j}`,p.attack,x=>p.attack=x);field(r,'Ease back (s)',`passageRelease${i}-${j}`,p.release,x=>p.release=x);button(r,'Remove',()=>{tr.passages.splice(j,1);renderTracks();edited();});});
  button(reductions,'Add fixed reduction',()=>{tr.passages.push({start:now(),end:null,reduction:20,attack:.2,release:.2});renderTracks();$('passageStart'+i+'-'+(tr.passages.length-1))?.closest('details').setAttribute('open','');edited();});
  const fixed=document.createElement('p');fixed.className='muted';fixed.textContent='Lower by 20% keeps 80% of this layer’s progressing level for the whole passage, including narration pauses. Blank To means project EOF.';reductions.append(fixed);
  if(tr.id!=='bed')button(d,'Remove layer',()=>{pause();recipe.tracks=recipe.tracks.filter(t=>t.id!==tr.id);sources.delete(tr.id);buffers.delete(tr.id);renderTracks();edited();});
  host.append(d);
});for(const detail of host.querySelectorAll('details'))detail.open=open.includes(detail.dataset.detail);paint();loadGates();}
function paintRecipe(){renderMasters();renderTracks();$('notes').value=recipe.notes;$('projectEnd').value=recipe.duration;$('projectEnd').disabled=!!videoFile;$('fps').value=recipe.fps||'';$('autoDuck').checked=recipe.automaticDucking.enabled;$('autoSettings').hidden=!recipe.automaticDucking.enabled;$('autoReduction').value=recipe.automaticDucking.reduction;$('autoAttack').value=recipe.automaticDucking.attack;$('autoRelease').value=recipe.automaticDucking.release;paint();}

async function decode(blob){const input=new Input({formats:ALL_FORMATS,source:new BlobSource(blob)});try{const track=await input.getPrimaryAudioTrack();if(!track)return null;return await readSourceAudio(track);}finally{input.dispose();}}
async function replaceSource(id,file,{recover=false}={}){
  if(busy||restoring)throw Error('Wait for the render or settings restore to finish.');pause();const tr=recipe.tracks.find(t=>t.id===id);if(!tr)throw Error('Layer not found.');
  const token=beginLoad(id);try{
  status('Reading '+file.name+'…');const digest=await hash(file);
  if(recover&&tr.sha256&&tr.sha256!==digest)throw Error('The selected file does not match this saved layer. Use its original or choose Replace source.');
  const buffer=await decode(file);if(!buffer)throw Error('This source contains no readable audio.');
  if(!validLoad(id,token,tr))return null;
  const size=[...buffers.entries()].reduce((sum,[key,b])=>sum+(key===id?0:b.length*b.numberOfChannels*4),buffer.length*buffer.numberOfChannels*4);
  if(size>224*1024*1024)throw Error('These decoded sources exceed the phone mixing limit. Use shorter sources.');
  await stored('sources',digest,{blob:file,name:file.name});
  if(!validLoad(id,token,tr))return null;
  tr.file=file.name;tr.sha256=digest;tr.sourceDuration=buffer.duration;sources.set(id,file);buffers.set(id,buffer);
  if(!videoFile&&recipe.duration===0)recipe.duration=buffer.duration;
  if(!videoFile)$('format').value='wav';
  paintRecipe();edited();await flush();status('Loaded '+file.name+'. Existing levels, progression, trims and effects are retained.');return tr;
  }finally{endLoad();}
}
async function loadVideo(file,{recover=false}={}){
  if(busy||(restoring&&!recover))throw Error('Wait for the render or settings restore to finish.');pause();const token=beginLoad('video'),load=++loadToken;status('Reading original video…');
  try{
  const input=new Input({formats:ALL_FORMATS,source:new BlobSource(file)});let timing,fps,audio;
  try{const video=await input.getPrimaryVideoTrack();if(!video)throw Error('No readable video track.');timing=await inspectVideo(video);const candidate=Math.round(timing.count/timing.end);fps=candidate>=1&&candidate<=60&&isCfr(timing.timestamps,candidate)?candidate:null;const track=await input.getPrimaryAudioTrack();audio=track?await readSourceAudio(track):null;}finally{input.dispose();}
  const digest=await hash(file);if(load!==loadToken||!validLoad('video',token))return;
  await stored('sources',digest,{blob:file,name:file.name});if(load!==loadToken||!validLoad('video',token))return;
  videoFile=file;if(videoUrl)URL.revokeObjectURL(videoUrl);videoUrl=URL.createObjectURL(file);v.src=videoUrl;v.hidden=false;v.muted=true;$('format').value='mp4';
  recipe.video=file.name;recipe.videoSha256=digest;recipe.duration=timing.end;recipe.fps=fps;
  let tr=recipe.tracks.find(t=>t.id==='bed');if(!tr){tr=newTrack('bed','narration');recipe.tracks.unshift(tr);}tr.file=file.name;tr.sha256=digest;tr.sourceDuration=timing.end;
  sources.set('bed',file);if(audio)buffers.set('bed',audio);else buffers.delete('bed');
  $('videoName').textContent=file.name;paintRecipe();edited();if(!restoring)await flush();status(fps?'Video ready · '+fps+' fps · original picture preserved.':'Video ready. Original frame cadence is not supported for lossless MP4 export; audio WAV remains available.');
  }finally{endLoad();}
}
async function applyRecipe(data,{boot=false}={}){
  if(busy||restoring)throw Error('Wait for the render or settings restore to finish.');
  const next=normalizeRecipe(data);restoring=true;dataEpoch++;loadGates();clearTimeout(saveTimer);pause();
  try{if(!boot){await flush();await stored('state','before-open',snapshot());}
  recipe=next;sources.clear();buffers.clear();videoFile=null;
  if(videoUrl)URL.revokeObjectURL(videoUrl);videoUrl=null;v.removeAttribute('src');v.load();v.hidden=true;playhead=0;
  const missing=[];
  for(const tr of recipe.tracks){if(!tr.sha256){if(tr.file)missing.push(tr.file);continue;}const saved=await stored('sources',tr.sha256);if(!saved){missing.push(tr.file);continue;}
    const file=new File([saved.blob],saved.name,{type:saved.blob.type});if(await hash(file)!==tr.sha256)throw Error('Saved source checksum mismatch: '+tr.file);
    if(tr.id==='bed'){await loadVideo(file,{recover:true});}else {const buffer=await decode(file);if(buffer){sources.set(tr.id,file);buffers.set(tr.id,buffer);}else missing.push(tr.file);}
  }
  playhead=clamp(data.transport?.playheadSeconds,0,recipe.duration);if(videoFile)v.currentTime=playhead;
  $('videoName').textContent=recipe.video||'Audio-only project';paintRecipe();status(missing.length?'Settings opened. Reconnect matching sources: '+missing.join(', '):'Mix restored with its saved sources and progression.');return snapshot();
  }finally{restoring=false;loadGates();checkpoint();await flush();}
}

async function renderChunk(from,to,chosen=recipe){const length=Math.round((to-from)*SR);if(length<1)throw Error('Choose a nonempty render range.');const offline=new OfflineAudioContext(2,length,SR),duck=duckingCurve(chosen,buffers);
  for(const tr of chosen.tracks){const b=buffers.get(tr.id);if(b)scheduleTrack(offline,b,tr,chosen,from,to,offline.destination,0,duck);}
  return offline.startRendering();
}
function validateReady(){if(!(recipe.duration>0))throw Error('Load a source first.');for(const tr of recipe.tracks){
  if(tr.enabled&&tr.file&&!sources.has(tr.id))throw Error('Reconnect '+tr.file+' before rendering.');
  const b=buffers.get(tr.id);if(tr.enabled&&b&&(tr.offset>=b.duration||(tr.sourceOut!=null&&tr.sourceOut<=tr.offset)))throw Error('Choose a valid source IN/OUT for '+tr.file+'.');
  for(const p of tr.passages)if(p.end!==null&&p.end<=p.start)throw Error('Passage end must follow its start.');
}if(!recipe.tracks.some(t=>t.enabled&&buffers.has(t.id)))throw Error('Load and enable an audio layer first.');}
function download(blob,name,parent=null){const url=URL.createObjectURL(blob);resultUrls.push(url);const a=document.createElement('a');a.href=url;a.download=name;a.textContent=name;if(parent)parent.append(a);else a.click();return url;}
async function render({format=$('format').value,download:downloadNow=true}={}){
  if(busy||restoring||sourceLoading)throw Error('Wait for media loading, settings restore or rendering to finish.');validateReady();pause();const frozen=structuredClone(recipe);busy=true;$('progress').hidden=false;$('progress').value=0;
  document.querySelectorAll('input,select,textarea,button').forEach(e=>{e.dataset.wasDisabled=String(e.disabled);e.disabled=true;});
  let blob,report={},peak=0;const duck=duckingCurve(frozen,buffers);
  try{
    await flush();
    if(format==='mp4'){
      if(!videoFile)throw Error('Load the original video or choose Audio WAV.');
      const input=new Input({formats:ALL_FORMATS,source:new BlobSource(videoFile)});try{const track=await input.getPrimaryVideoTrack(),timing=await inspectVideo(track);if(track.codec!=='avc'||!Number.isInteger(frozen.fps)||!isCfr(timing.timestamps,frozen.fps))throw Error('MP4 requires original H.264 picture and verified integer frame cadence. Choose Audio WAV for this source.');}finally{input.dispose();}
      const result=await exportVideo({file:videoFile,fps:frozen.fps,soundtrackGain:0,hasEffects:true,
        placeEffects:async(ctx,from,to)=>{for(const tr of frozen.tracks){const b=buffers.get(tr.id);if(b)scheduleTrack(ctx,b,tr,frozen,from,to,ctx.destination,0,duck);}},
        onPhase:status,onProgress:x=>$('progress').value=x});blob=result.blob;report=result.report;
    }else if(format==='wav'){
      if(frozen.duration>180)throw Error('Phone WAV rendering is limited to three minutes. Use MP4 for longer video.');
      status('Rendering audio with your saved mix…');const mixed=await renderChunk(0,frozen.duration,frozen);const inspected=inspectPCM(mixed);peak=inspected.peak;blob=wavBlob(mixed);report={duration:mixed.duration,sampleRate:SR,channels:2,peak,clipped:inspected.clipped};
    }else throw Error('Unknown render format.');
    const receipt={schema:'GS-Production-Mixer-Render-1',createdAt:new Date().toISOString(),toolId:frozen.toolId,version:VERSION,
      recipe:frozen,output:{sha256:await hash(blob),bytes:blob.size,format,...report},processing:{normalization:false,limiter:false,automaticDucking:frozen.automaticDucking.enabled}};
    await stored('state','last-render-receipt',receipt);$('progress').value=1;
    if(downloadNow){for(const url of resultUrls)URL.revokeObjectURL(url);resultUrls.length=0;const host=$('result');host.replaceChildren();const name='Audio_Mixer_'+Date.now()+'.'+format;const url=download(blob,name,host);download(new Blob([JSON.stringify(receipt,null,2)],{type:'application/json'}),name+'.receipt.json',host);const media=document.createElement(format==='mp4'?'video':'audio');media.controls=true;media.src=url;host.append(media);host.querySelector('a').click();}
    status('Mix rendered and verified. Your settings and original sources are retained.');return {blob,receipt};
  }finally{busy=false;for(const e of document.querySelectorAll('input,select,textarea,button')){e.disabled=e.dataset.wasDisabled==='true';delete e.dataset.wasDisabled;}loadGates();paint();}
}

$('newMix').onclick=guard(async()=>{if(busy||restoring||sourceLoading)throw Error('Wait for the current operation to finish.');pause();await flush();await stored('state','archive-'+Date.now(),snapshot());await applyRecipe({...newRecipe(),tracks:[{...newTrack('track-0'),volume:25}]});$('format').value='wav';status('New mix ready. The previous recipe and sources are retained for recovery.');});
$('preview').onclick=guard(playToggle);$('restart').onclick=guard(async()=>{pause();playhead=0;if(videoFile)v.currentTime=0;if(context){await context.close();context=null;}await play();});$('stop').onclick=()=>seek(0);$('go').onclick=()=>seek($('seekTime').valueAsNumber);
$('videoFile').onchange=guard(async()=>{if($('videoFile').files[0])await loadVideo($('videoFile').files[0]);});
$('addTrack').onclick=()=>{recipe.tracks.push(newTrack(uid()));renderTracks();edited();};$('off').onclick=()=>{for(const tr of recipe.tracks)if(tr.id!=='bed')tr.enabled=false;renderTracks();edited();};
$('projectEnd').onchange=()=>{recipe.duration=clamp($('projectEnd').value,0,86400);playhead=Math.min(playhead,recipe.duration);paintRecipe();edited();};$('fps').onchange=()=>{recipe.fps=Number($('fps').value)||null;edited();};
$('autoDuck').onchange=()=>{recipe.automaticDucking.enabled=$('autoDuck').checked;$('autoSettings').hidden=!recipe.automaticDucking.enabled;edited();};
for(const [id,key] of [['autoReduction','reduction'],['autoAttack','attack'],['autoRelease','release']])$(id).onchange=()=>{recipe.automaticDucking[key]=clamp($(id).value,0,key==='reduction'?100:60);edited();};
$('notes').oninput=()=>{recipe.notes=$('notes').value;edited();};$('openRecipe').onchange=guard(async()=>{const file=$('openRecipe').files[0];if(file)await applyRecipe(JSON.parse(await file.text()));});
$('save').onclick=guard(async()=>{await flush();download(new Blob([JSON.stringify(snapshot(),null,2)],{type:'application/json'}),'Audio_Mixer_v3.0_Settings.json');status('Mix settings saved. Keep with your original media.');});
$('copy').onclick=guard(async()=>{await navigator.clipboard.writeText(JSON.stringify(snapshot(),null,2));status('Mix settings copied.');});$('render').onclick=guard(()=>render());
window.toolsHubState=snapshot;
const ready=new Promise(resolve=>readyResolve=resolve);
window.ProductionMixer={ready,snapshot,applyRecipe,replaceSource,loadVideo,render,renderChunk,seek,play,pause,
  gainAt:(id,t)=>{const tr=recipe.tracks.find(t=>t.id===id);return tr?trackGainAt(tr,recipe,t,buffers.get(id),duckingCurve(recipe,buffers)):0;},
  diagnostics:()=>({playing,busy,restoring,sourceLoading,playhead:now(),contextState:context?.state,loaded:[...buffers.keys()],nodes:nodes.length})};
mountMediaInsert({host:$('compositionInsert'),status,pause,
  getChoices:()=>recipe.tracks.filter(tr=>sources.has(tr.id)).map(tr=>({label:(tr.id==='bed'?'Video source · ':'Sound source · ')+tr.file,
    description:'Original source plus the separate saved mix recipe.',source:async()=>({blob:sources.get(tr.id),name:tr.file,seconds:now(),frame:Math.round(now()*(recipe.fps||25)),fps:recipe.fps||25,
      origin:{tool:'Audio Mixer',toolId:'GS-TOOL-MIXER',release:'v3.0',sourceKind:'original'},checkpoint:snapshot()})}))});
async function start(){
  const params=new URLSearchParams(location.hash.slice(1));const safe=raw=>{try{const u=new URL(raw);return u.protocol==='https:'?u.href:null;}catch{return null;}};
  if(params.get('video')||params.get('music')||params.get('tracks')){
    const video=safe(params.get('video'));if(video){const res=await fetch(video);if(!res.ok)throw Error('Prepared video could not load.');await loadVideo(new File([await res.blob()],params.get('videoName')||'Prepared video.mp4'));}
    let list=[];try{list=JSON.parse(params.get('tracks')||'[]');}catch{}if(!Array.isArray(list))list=[];
    if(!list.length&&safe(params.get('music')))list=[{url:params.get('music'),name:params.get('musicName')||'Prepared music'}];
    for(const [i,item] of list.slice(0,10).entries()){const url=safe(item.url);if(!url)continue;const tr={...newTrack(uid()),volume:clamp(item.volume??20),enabled:i===0};recipe.tracks.push(tr);const res=await fetch(url);if(!res.ok)throw Error('Prepared audio could not load.');await replaceSource(tr.id,new File([await res.blob()],String(item.name||'Prepared music')));}
  }else{let state;try{state=JSON.parse(localStorage.getItem(DB+'.recipe')||'null');}catch{}state||=await stored('state','current');if(state)await applyRecipe(state,{boot:true});}
  if(!recipe.tracks.length)recipe.tracks.push({...newTrack('track-0'),volume:25});paintRecipe();readyResolve();
}
start().catch(e=>{status('Could not restore the mix: '+e.message);paintRecipe();readyResolve();});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&!restoring)void flush().catch(()=>{});});
