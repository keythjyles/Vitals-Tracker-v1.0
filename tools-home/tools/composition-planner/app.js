import {createProject, createLayer, validateBlueprint, buildHandoff, effectiveDuration, layerWindow} from './blueprint.js';
import {CompositionPlayer, createMicrophoneRecorder, canRecordMicrophone, captureComposition} from './media.js';

const root = document.getElementById('gs-composition-planner');
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const deepCopy = value => JSON.parse(JSON.stringify(value));
const uid = prefix => `${prefix}-${globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)}`;
const makeLayer = values => createLayer(values.type, values.assetId ?? null, values);
const sec = number => Number(Number(number || 0).toFixed(3));
const clock = number => `${Math.floor(Math.max(0,number || 0)/60)}:${(Math.max(0,number || 0)%60).toFixed(2).padStart(5,'0')}`;
const seedNode = document.getElementById('gs-composition-seed');
let seed = {};
try { seed = JSON.parse(seedNode?.textContent || '{}'); } catch {}
let project = seed.project || createProject({title:'New composition'});
const stored = globalThis.openai?.widgetState?.privateContent?.compositionDraft;
if (stored?.id === project.id) project = stored;
let selectedId = project.layers[0]?.id || null;
if(stored?.id===project.id&&globalThis.openai?.widgetState?.privateContent?.selectedId)selectedId=globalThis.openai.widgetState.privateContent.selectedId;
let selection = stored?.id===project.id&&globalThis.openai?.widgetState?.privateContent?.selection || {start:0,end:Math.min(10,effectiveDuration(project) || 10)};
const assetMedia = new Map(Object.entries(seed.media || {}));
const volumeRanges = new Map(Object.entries(globalThis.openai?.widgetState?.privateContent?.volumeRanges || {}));
const ownedURLs = new Set();
let history = [], future = [], activeEdit = null, persistTimer, recording = null, capturing = false;
let audition = null, auditionTimer = null, ready, lastCapture = null, captureHandle = null;

root.innerHTML = `<div class="cp-header"><h2>Composition planner</h2><span class="cp-version">GS-TOOL-COMPOSITION-PLANNER · R3</span></div>
  <div class="cp-stage"><canvas data-preview width="540" height="960" aria-label="Composition video preview"></canvas><div class="cp-empty" data-empty><span>Build the picture and sound together</span><span class="cp-secondary">Add a video, music or a graphic below.</span></div></div>
  <div class="cp-clock"><span data-clock>0:00.00 / 0:00.00</span><span data-source-label></span></div>
  <input type="range" class="cp-seek" data-field="seek" aria-label="Composition playhead in seconds" min="0" max="1" step=".04" value="0">
  <div class="cp-row cp-transport"><button type="button" data-action="start">Start</button><button type="button" data-action="play" class="cp-primary">Play</button><button type="button" data-action="play-selection">Play section</button></div>
  <div class="cp-section"><div class="cp-section-title"><h3>Layers</h3><div class="cp-row"><button type="button" data-action="undo" aria-label="Undo edit">Undo</button><button type="button" data-action="redo" aria-label="Redo edit">Redo</button></div></div>
  <div class="cp-layer-list" data-layers></div>
  <div class="cp-row"><button type="button" data-action="add-media">Add media</button><button type="button" data-action="add-text">Add text</button><input type="file" accept="video/*,audio/*,image/*" multiple hidden data-action="files" aria-label="Choose video, sound or images"></div>
  <div class="cp-library" style="margin-top:8px"><select data-action="asset-choice" aria-label="Reusable media library"></select><button type="button" data-action="add-asset">Insert</button></div></div>
  <div class="cp-section" data-inspector></div>
  <details><summary>Preview section & recording</summary><div class="cp-selection"><label>IN <input data-field="selectionIn" type="number" min="0" step=".04" value="0" aria-label="Preview section IN seconds"></label><label>OUT <input data-field="selectionOut" type="number" min="0" step=".04" value="10" aria-label="Preview section OUT seconds"></label><button type="button" data-action="mark-preview-in">IN here</button><button type="button" data-action="mark-preview-out">OUT here</button></div>
  <div class="cp-row" style="margin-top:10px"><button type="button" data-action="record">Record voice</button><button type="button" data-action="capture">Render section</button></div><p class="cp-note" data-mic-status></p><div data-capture-result class="cp-result"></div></details>
  <button type="button" class="cp-primary cp-handoff" data-action="handoff">Hand blueprint to AI</button><p class="cp-status" data-status role="status" aria-live="polite"></p>`;

const $ = selector => root.querySelector(selector);
const selected = () => project.layers.find(layer => layer.id === selectedId);
function status(message,error=false) { $('[data-status]').textContent = message; $('[data-status]').dataset.error = String(error); }
function pushHistory() { history.push(deepCopy(project)); if(history.length>40)history.shift(); future=[]; }
function persist() {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    const host = globalThis.openai;
    if (!host?.setWidgetState) return;
    const state = {modelContent:{projectId:project.id,title:project.title,revision:project.revision},privateContent:{compositionDraft:project,selectedId,selection,volumeRanges:Object.fromEntries(volumeRanges)}};
    if(new TextEncoder().encode(JSON.stringify(state)).length>15000) return;
    Promise.resolve(host.setWidgetState(state)).catch(() => {});
  },300);
}
function refreshClock() {
  const duration = effectiveDuration(project) || 0;
  const time = player?.time || 0;
  $('[data-clock]').textContent = `${clock(time)} / ${clock(duration)} · F${Math.floor(time*project.output.fps)}`;
  $('[data-field=seek]').max = String(duration || 1);
  $('[data-field=seek]').value = String(time);
  $('[data-action=play]').textContent = player?.playing ? 'Pause' : 'Play';
  $('[data-empty]').hidden = project.layers.some(layer => layer.enabled && layer.type!=='audio');
}
const player = new CompositionPlayer({canvas:$('[data-preview]'),project,resolveAsset:asset => assetMedia.get(asset.id),onTime:refreshClock,onState:state => {refreshClock();if(state?.error)status(state.error,true);}});
function apply({inspector=false,layers=true}={}) {
  project.revision = (project.revision || 0)+1;
  player.setProject(project).catch(error=>status(error.message,true));
  if(layers)renderLayers();
  if(inspector)renderInspector();
  refreshClock(); persist();
}
function renderLayers() {
  $('[data-layers]').innerHTML = project.layers.map(layer => {
    const w = layerWindow(layer,project.assets.find(asset=>asset.id===layer.assetId));
    const end = w?.end ?? (layer.start + (layer.duration || 0));
    return `<div class="cp-layer" data-layer-id="${escapeHTML(layer.id)}" data-selected="${layer.id===selectedId}"><label><input type="checkbox" data-toggle-layer="${escapeHTML(layer.id)}" aria-label="Include ${escapeHTML(layer.name)}" ${layer.enabled?'checked':''}></label><button type="button" data-select-layer="${escapeHTML(layer.id)}" aria-pressed="${layer.id===selectedId}">${escapeHTML(layer.name)}<small>${escapeHTML(layer.type)} · ${clock(layer.start)}–${clock(end)}${layer.muted?' · muted':''}</small></button></div>`;
  }).join('');
  $('[data-action=undo]').disabled=!history.length;
  $('[data-action=redo]').disabled=!future.length;
  const options = project.assets.map(a=>`<option value="${escapeHTML(a.id)}">${escapeHTML(a.name)}</option>`).join('');
  const choice = $('[data-action=asset-choice]');
  const previous = choice.value;
  choice.innerHTML = options || '<option>No media loaded</option>';
  if(project.assets.some(a=>a.id===previous))choice.value=previous;
  $('[data-action=add-asset]').disabled=!project.assets.length;
}
function field(name,label,{min=0,max=100,sliderMax=max,step=1,multiplier=1,slider=false,unit='',nullable=false}={}) {
  const l = selected(); const raw = name.split('.').reduce((o,k)=>o?.[k],l);
  const value = raw == null ? '' : sec(raw*multiplier);
  return `<label class="cp-field"><span class="cp-field-head"><span>${label}${unit?' '+unit:''}</span><input type="number" data-field="${name}" data-multiplier="${multiplier}" data-nullable="${nullable}" min="${min}" ${nullable?'':`max="${max}"`} step="${step}" value="${value}" aria-label="${label}${unit?' '+unit:''}" ${nullable?'placeholder="End"':''}></span>${slider?`<input type="range" data-field="${name}" data-multiplier="${multiplier}" min="${min}" max="${sliderMax}" step="${step}" value="${value}" aria-label="${label} slider">`:''}</label>`;
}
function fineVolume(layer=selected()) { return layer?.gain<=.1 && (volumeRanges.has(layer.id)?volumeRanges.get(layer.id):true); }
function syncVolume() {
  const layer=selected();if(!layer)return;
  if(layer.gain>.1)volumeRanges.set(layer.id,false);
  const fine=fineVolume(layer), range=$('input[type=range][data-field=gain]');
  if(range){range.max=String(fine?10:100);range.value=String(sec(layer.gain*100));}
  const mode=$('[data-action=volume-fine]');
  if(mode){mode.setAttribute('aria-pressed',String(fine));mode.disabled=layer.gain>.1;}
  const label=$('[data-volume-range]');if(label)label.textContent=fine?'0–10%':'0–100%';
}
function renderInspector() {
  const l = selected();
  if(!l) { $('[data-inspector]').innerHTML='<p class="cp-secondary">Choose a layer to adjust it.</p>'; return; }
  const hasPicture = ['video','image','text'].includes(l.type), hasAudio = ['video','audio'].includes(l.type), timed = ['video','audio'].includes(l.type);
  const asset = project.assets.find(a=>a.id===l.assetId);
  $('[data-source-label]').textContent = seed.previewLabel || (asset?.name || '');
  $('[data-inspector]').innerHTML = `<div class="cp-section-title"><h3>${escapeHTML(l.name)}</h3><button type="button" data-action="remove-layer">Remove</button></div>
    <label class="cp-field"><span class="cp-field-head">Layer name</span><input type="text" data-field="name" value="${escapeHTML(l.name)}" maxlength="160" aria-label="Layer name"></label>
    ${hasAudio?`<div class="cp-row"><label class="cp-toggle"><input type="checkbox" data-field="muted" ${l.muted?'checked':''}>Mute</label><label class="cp-toggle"><input type="checkbox" data-field="solo" ${l.solo?'checked':''}>Solo audio</label><button type="button" data-action="audition">Audition source</button></div>`:''}
    <div class="cp-fields">${hasAudio?`<div class="cp-volume">${field('gain','Volume',{multiplier:100,step:.1,slider:true,sliderMax:fineVolume(l)?10:100,unit:'%'})}<div class="cp-row"><button type="button" data-action="volume-fine" aria-pressed="${fineVolume(l)}" ${l.gain>.1?'disabled':''}>Fine 0–10%</button><button type="button" data-action="volume-step" data-step="-.1" aria-label="Decrease volume by 0.1 percent">−0.1%</button><button type="button" data-action="volume-step" data-step=".1" aria-label="Increase volume by 0.1 percent">+0.1%</button></div><span class="cp-secondary" data-volume-range>${fineVolume(l)?'0–10%':'0–100%'}</span></div>`:''}
    ${hasPicture?field('geometry.opacity','Opacity',{multiplier:100,slider:true,unit:'%'})+field('geometry.scale','Size',{min:10,max:300,multiplier:100,slider:true,unit:'%'})+field('geometry.x','Horizontal',{multiplier:100,slider:true,unit:'%'})+field('geometry.y','Vertical',{multiplier:100,slider:true,unit:'%'}):''}
    ${l.type==='text'?`<label class="cp-field cp-wide"><span>Text</span><textarea data-field="text.value" rows="2" maxlength="1000" aria-label="Graphic text">${escapeHTML(l.text.value)}</textarea></label>`:''}
    ${field('start','On timeline',{max:86400,step:.04,unit:'s'})}${field('duration','Placement length',{max:86400,step:.04,unit:'s',nullable:true})}
    ${timed?field('sourceIn','Source IN',{max:asset?.duration || 86400,step:.04,unit:'s'})+field('sourceOut','Source OUT',{max:asset?.duration || 86400,step:.04,unit:'s',nullable:true}):''}
    ${hasAudio?field('fadeIn','Fade in',{max:60,step:.1,unit:'s'})+field('fadeOut','Fade out',{max:60,step:.1,unit:'s'}):''}</div>
    ${hasPicture?'<div class="cp-row" style="margin-top:10px"><button type="button" data-action="layer-back">Move behind</button><button type="button" data-action="layer-front">Move above</button></div>':''}
    ${timed?'<p class="cp-note">Playback speed 1×. Blank source OUT uses the end of the source.</p>':''}
    ${asset?.preview?'<p class="cp-note">Lightweight preview. The blueprint references the original quality source.</p>':''}`;
}
function setPath(object,path,value){const keys=path.split('.');const last=keys.pop();const target=keys.reduce((o,k)=>o[k]??(o[k]={}),object);target[last]=value;}
function stopAudition(){if(audition){audition.pause();audition.removeAttribute('src');audition.load();audition=null;}clearInterval(auditionTimer);const b=$('[data-action=audition]');if(b)b.textContent='Audition source';}
async function sourceAudition(){
  if(audition){stopAudition();return;}
  player.pause();
  const l=selected(),a=project.assets.find(a=>a.id===l.assetId),media=assetMedia.get(a?.id);
  if(!media)throw Error('This source needs to be connected before auditioning.');
  const uri=media instanceof Blob?URL.createObjectURL(media):media;
  if(media instanceof Blob)ownedURLs.add(uri);
  audition=new Audio(uri);audition.volume=l.muted?0:Math.min(1,l.gain);audition.playbackRate=l.rate;
  await new Promise((resolve,reject)=>{audition.addEventListener('loadedmetadata',resolve,{once:true});audition.addEventListener('error',()=>reject(Error('This source cannot be played in this browser.')),{once:true});});
  if(!audition)return;
  audition.currentTime=l.sourceIn||0;await audition.play();
  const b=$('[data-action=audition]');if(b)b.textContent='Stop audition';
  const end=l.sourceOut ?? a.duration;
  auditionTimer=setInterval(()=>{if(!audition||audition.ended||(end!=null&&audition.currentTime>=end))stopAudition();},25);
}
async function importFiles(files, {start=player.time || 0,durationHint=null}={}) {
  stopAudition();player.pause();pushHistory();
  for(const file of files){
    const mime=file.type || '',type=mime.startsWith('video/')?'video':mime.startsWith('audio/')?'audio':mime.startsWith('image/')?'image':null;
    if(!type)throw Error(`Unsupported file: ${file.name || 'unnamed'}`);
    const url=URL.createObjectURL(file);ownedURLs.add(url);
    const info = await new Promise((resolve,reject)=>{
      const el=type==='image'?new Image():document.createElement(type==='video'?'video':'audio');
      const timeout=setTimeout(()=>reject(Error(`Could not read ${file.name}`)),20000);
      const done=()=>{clearTimeout(timeout);const duration=Number.isFinite(el.duration)?el.duration:durationHint;if(type!=='image'&&!(duration>0)){reject(Error('This recording has no finite duration. Reconnect an encoded source or a timed take.'));return;}resolve({duration:type==='image'?null:duration,width:el.videoWidth||el.naturalWidth||null,height:el.videoHeight||el.naturalHeight||null});};
      el.addEventListener(type==='image'?'load':'loadedmetadata',done,{once:true});el.addEventListener('error',()=>{clearTimeout(timeout);reject(Error(`Cannot open ${file.name}`));},{once:true});el.src=url;
    });
    const hash=globalThis.crypto?.subtle?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join(''):null;
    const a={id:uid('asset'),type,name:file.name||'Voice take',mime,bytes:file.size,sha256:hash,...info,reference:{provider:'device',name:file.name||'Voice take'},storageState:'local-only'};
    project.assets.push(a);assetMedia.set(a.id,file);
    const l=makeLayer({assetId:a.id,type,name:a.name,start,muted:type==='video',gain:type==='video'?0:1});
    project.layers.push(l);selectedId=l.id;
    if(type==='video'&&project.layers.filter(x=>x.type==='video').length===1){project.output.duration=info.duration;selection={start:0,end:Math.min(10,info.duration)};}
  }
  apply({inspector:true});await player.prepare?.();status('Media added. Local files still need preserving before a specialist can render them.');
}
function handoff(){
  stopAudition();player.pause();
  const handoff=buildHandoff(project);
  const host=globalThis.openai;
  if(!host?.sendFollowUpMessage){status('The AI handoff is available when this planner is opened in the conversation.',true);return;}
  const prompt='Use this exact GS composition blueprint as the current owner-selected edit. Preserve original sources and locked song lyrics. Resolve asset references and missing/local-only media before rendering. Delegate the final composition to the existing specialist and independently verify picture/audio/timing against this recipe. This requests rendering, not publication or paid generation.\n\n'+JSON.stringify({blueprint:handoff,disabledChoices:project.layers.filter(l=>!l.enabled)});
  // This must be invoked in the click's active user gesture, before awaiting persistence.
  try{Promise.resolve(host.sendFollowUpMessage({title:'Render this composition',prompt})).catch(error=>status(error.message,true));status('Blueprint handoff requested. Rendering and receipt are the next step.');persist();}catch(error){status(error.message,true);}
}
function micAvailability(){
  const opaque=globalThis.origin==='null';
  const denied=document.permissionsPolicy?.allowsFeature?.('microphone')===false||document.featurePolicy?.allowsFeature?.('microphone')===false;
  const supported=!!navigator.mediaDevices?.getUserMedia&&!!globalThis.MediaRecorder&&!opaque&&!denied;
  $('[data-action=record]').disabled=!supported;
  $('[data-mic-status]').textContent=supported?'Record a voice take at the current playhead. Your microphone permission is requested when recording starts.':'Voice recording is unavailable inside this chat’s embedded player. Video preview and composition capture remain available.';
  return supported;
}
async function record(){
  if(recording){await recording.stop();recording=null;$('[data-action=record]').textContent='Record voice';return;}
  if(!micAvailability())return;
  recording=createMicrophoneRecorder({onState:s=>{if(s?.error)status(String(s.error),true);},onTake:async take=>{const file=new File([take.blob],`Voice take ${new Date().toISOString().slice(11,19).replaceAll(':','-')}.webm`,{type:take.mimeType||take.blob.type});await importFiles([file],{start:take.start||0,durationHint:take.duration});status('Voice take added at its recorded timeline position.');}});
  try{await recording.start({start:player.time||0,offset:0});$('[data-action=record]').textContent='Stop recording';status('Recording voice. Press Stop recording to add the take.');}catch(error){recording=null;status(error.message,true);}
}
async function capture(){
  if(capturing){await captureHandle?.stop();return;}
  if(selection.end<=selection.start)throw Error('Preview OUT must be after IN.');
  capturing=true;const b=$('[data-action=capture]');b.textContent='Stop render';status('Rendering the selected section in real time.');
  try{
    stopAudition();player.pause();player.setSelection({in:selection.start,out:selection.end,loop:false});player.seek(selection.start);
    captureHandle=await captureComposition(player,{fps:25});const result=await captureHandle.result;lastCapture=result;
    const blob=result.blob||result;if(!(blob instanceof Blob)||!blob.size)throw Error('The browser did not produce a recording.');
    const url=URL.createObjectURL(blob);ownedURLs.add(url);
    $('[data-capture-result]').innerHTML='<video controls playsinline aria-label="Rendered composition section"></video>';$('[data-capture-result] video').src=url;
    status('Rendered section ready to play below. This is a preview, not the final production master.');
  }catch(error){status(error.message,true);}finally{capturing=false;captureHandle=null;b.disabled=false;b.textContent='Render section';}
}

root.addEventListener('focusin',event=>{if(event.target.matches('[data-field]')&&!['seek','selectionIn','selectionOut'].includes(event.target.dataset.field))activeEdit=deepCopy(project);});
root.addEventListener('pointerdown',event=>{if(event.target.matches('input[type=range][data-field]')&&event.target.dataset.field!=='seek')activeEdit=deepCopy(project);});
root.addEventListener('input',event=>{
  const input=event.target,name=input.dataset.field;if(!name)return;
  if(capturing){status('Finish or stop the section render before editing.',true);return;}
  if(name==='seek'){stopAudition();player.seek(Number(input.value));refreshClock();return;}
  if(name==='selectionIn'||name==='selectionOut'){selection[name==='selectionIn'?'start':'end']=Number(input.value)||0;persist();return;}
  const layer=selected();if(!layer)return;
  let value=input.type==='checkbox'?input.checked:input.type==='number'||input.type==='range'?(input.value===''&&input.dataset.nullable==='true'?null:Number(input.value)/Number(input.dataset.multiplier||1)):input.value;
  if(typeof value==='number'&&(!Number.isFinite(value)||value<0&&!['geometry.rotation'].includes(name)))return;
  if((name==='sourceOut'&&value!==null&&value<=layer.sourceIn)||(name==='sourceIn'&&layer.sourceOut!==null&&value>=layer.sourceOut)){status('Source OUT must be after source IN.',true);return;}
  const before=deepCopy(layer);setPath(layer,name,value);
  const validation=validateBlueprint(project,{requireSourceIdentity:false});
  if(!validation.valid){Object.assign(layer,before);status(validation.errors.join(' '),true);return;}
  for(const pair of root.querySelectorAll(`[data-field="${name}"]`))if(pair!==input)pair.value=value==null?'':String(sec(value*Number(pair.dataset.multiplier||1)));
  if(name==='gain')syncVolume();
  apply();
});
root.addEventListener('change',event=>{
  const input=event.target;
  if(input.matches('[data-action=files]')){importFiles([...input.files]).catch(error=>status(error.message,true)).finally(()=>{input.value='';});return;}
  if(input.dataset.toggleLayer){pushHistory();project.layers.find(l=>l.id===input.dataset.toggleLayer).enabled=input.checked;apply({inspector:true});return;}
  if(input.dataset.field&&activeEdit){history.push(activeEdit);future=[];activeEdit=null;renderLayers();}
});
root.addEventListener('click',event=>{
  const button=event.target.closest('button');if(!button)return;
  if(button.dataset.selectLayer){stopAudition();selectedId=button.dataset.selectLayer;renderLayers();renderInspector();persist();return;}
  const action=button.dataset.action;
  if(capturing&&!['capture','play'].includes(action)){status('Finish or stop the section render before editing.',true);return;}
  const run=async()=>{
    if(action==='start'){stopAudition();player.pause();player.seek(0);}
    if(action==='play'){stopAudition();if(player.playing)player.pause();else{player.setSelection({in:0,out:null,loop:false});await player.play();}}
    if(action==='play-selection'){stopAudition();if(selection.end<=selection.start)throw Error('Preview OUT must be after IN.');player.pause();player.setSelection({in:selection.start,out:selection.end,loop:false});player.seek(selection.start);await player.play();}
    if(action==='add-media')$('[data-action=files]').click();
    if(action==='volume-fine'){const l=selected();if(l&&l.gain<=.1){volumeRanges.set(l.id,!fineVolume(l));syncVolume();persist();}}
    if(action==='volume-step'){const l=selected();if(l){pushHistory();l.gain=Number(Math.max(0,Math.min(1,l.gain+Number(button.dataset.step)/100)).toFixed(8));for(const f of root.querySelectorAll('[data-field=gain]'))f.value=String(sec(l.gain*100));syncVolume();apply();}}
    if(action==='add-text'){pushHistory();const l=makeLayer({type:'text',name:'Text graphic',start:player.time||0,text:{value:'Your text here'},duration:4});project.layers.push(l);selectedId=l.id;apply({inspector:true});}
    if(action==='add-asset'){const a=project.assets.find(a=>a.id===$('[data-action=asset-choice]').value);if(a){pushHistory();const l=makeLayer({type:a.type,assetId:a.id,name:a.name,start:player.time||0,muted:a.type==='video',gain:a.type==='video'?0:1});project.layers.push(l);selectedId=l.id;apply({inspector:true});}}
    if(action==='remove-layer'){stopAudition();pushHistory();project.layers=project.layers.filter(l=>l.id!==selectedId);selectedId=project.layers[0]?.id;apply({inspector:true});}
    if(action==='layer-back'||action==='layer-front'){pushHistory();const i=project.layers.findIndex(l=>l.id===selectedId),j=Math.max(0,Math.min(project.layers.length-1,i+(action==='layer-front'?1:-1)));[project.layers[i],project.layers[j]]=[project.layers[j],project.layers[i]];apply();}
    if(action==='undo'&&history.length){future.push(deepCopy(project));project=history.pop();selectedId=project.layers.some(l=>l.id===selectedId)?selectedId:project.layers[0]?.id;apply({inspector:true});}
    if(action==='redo'&&future.length){history.push(deepCopy(project));project=future.pop();selectedId=project.layers.some(l=>l.id===selectedId)?selectedId:project.layers[0]?.id;apply({inspector:true});}
    if(action==='mark-preview-in'){selection.start=sec(player.time);$('[data-field=selectionIn]').value=selection.start;persist();}
    if(action==='mark-preview-out'){selection.end=sec(player.time);$('[data-field=selectionOut]').value=selection.end;persist();}
    if(action==='audition')await sourceAudition();
    if(action==='capture')await capture();
    if(action==='record')await record();
    refreshClock();
  };
  if(action==='handoff'){handoff();return;}
  run().catch(error=>status(error.message,true));
});

function setProject(next){stopAudition();player.pause();project=deepCopy(next);selectedId=project.layers[0]?.id;apply({inspector:true});}
function init(){renderLayers();renderInspector();micAvailability();refreshClock();$('[data-field=selectionOut]').value=selection.end;status(seed.notice||'Add media or a text layer to begin.');return player.prepare?.();}
ready=Promise.resolve(init());
globalThis.GSCompositionPlanner=globalThis.compositionPlanner={getProject:()=>deepCopy(project),getBlueprint:()=>buildHandoff(project),getLastCapture:()=>lastCapture,setProject,importFiles,player,assets:assetMedia,ready};
globalThis.addEventListener('pagehide',()=>{stopAudition();recording?.stop?.();player.destroy();for(const url of ownedURLs)URL.revokeObjectURL(url);});
