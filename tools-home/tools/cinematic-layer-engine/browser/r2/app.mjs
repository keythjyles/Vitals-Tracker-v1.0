import {engine} from './runtime.mjs?v=R2';
'use strict';
const $=id=>document.getElementById(id), clone=v=>JSON.parse(JSON.stringify(v));
let state,project,S,committed,undoStack=[],redoStack=[],frame=0,stillTicket=0,previewTicket=0,previewOrigin=0,saveTimer,stillTimer,playing=false,projectEpoch=0,uploadTicket=0,navigationTicket=0;
const labels={control:['Untreated control','The original picture, with the source clock and audio preserved.'],push:['Conventional push-in','A single-plane push for comparison.'],intimacy:['Intimacy','A dimensional approach toward Hank.'],conviction:['Conviction','Pronounced lateral travel through separate environmental layers.'],revelation:['Revelation','Stronger foreground movement reveals the performance.'],reflection:['Reflection','Soften the environment while the performance stays clear.'],emotional_isolation:['Emotional isolation','Controlled background darkening.'],resolution:['Resolution','Movement settles toward the conclusion.'],combined:['Combined cinematic','Parallax, changing composition, selective lighting and depth of field.']};
const general=[
 ['intensity','Movement strength',0,150,5,'%',100,'Quiet','Pronounced'],
 ['travel_px','Lateral movement',0,160,1,'px',1,'Still','Wide travel'],
 ['push','Approach / pullback',-8,15,.5,'%',100,'Pull back','Move closer'],
 ['speed','Movement speed',.25,2,.05,'×',1,'Slow','Quick'],
 ['focus.far_blur_px','Background softness',0,15,.5,'px',1,'Clear','Soft'],
 ['lighting.background_ev','Background light',-1.5,.5,.05,'EV',1,'Darker','Brighter']
];
const advanced=[
 ['composition_px.0','Composition · horizontal',-100,100,1,'px',1,'Left','Right'],
 ['composition_px.1','Composition · vertical',-100,100,1,'px',1,'Up','Down'],
 ['anchor.1','Approach anchor · height',10,90,1,'%',100,'Top','Bottom'],
 ['settle_at','Movement settles at',50,100,1,'%',100,'Earlier','End'],
 ['layer_displacement.far','Distant background travel',0,.5,.01,'×',1,'Still','Stronger'],
 ['layer_displacement.middle','Environment travel',0,1,.01,'×',1,'Still','Stronger'],
 ['layer_displacement.foreground','Foreground travel',.25,1.5,.05,'×',1,'Gentle','Stronger'],
 ['focus.middle_blur_px','Environment softness',0,10,.5,'px',1,'Clear','Soft'],
 ['lighting.vignette','Edge darkening',0,30,1,'%',100,'None','Stronger']
];
const get=(obj,path)=>path.split('.').reduce((v,k)=>v[k],obj);
const set=(obj,path,value)=>{const keys=path.split('.');const last=keys.pop();keys.reduce((v,k)=>v[k],obj)[last]=value;};
const text=(tag,value,cls)=>{const e=document.createElement(tag);e.textContent=value;if(cls)e.className=cls;return e;};
function error(e){$('errorBox').textContent=e.message||String(e);$('errorBox').hidden=false;}
function clearError(){$('errorBox').hidden=true;}
async function api(path,method='GET',body){return engine.request(path,method,body);}
async function waitJob(job,onProgress){
 while(['queued','running'].includes(job.status)){
  if(onProgress)onProgress(job);
  await new Promise(resolve=>setTimeout(resolve,job.kind==='still'?250:750));
  job=await api('/api/jobs/'+job.id);
 }
 if(onProgress)onProgress(job);
 if(job.status!=='complete')throw new Error(job.message||'Job interrupted.');return job;
}
function merge(a,b){const out=clone(a);for(const [k,v]of Object.entries(b)){if(v&&typeof v==='object'&&!Array.isArray(v))out[k]=merge(out[k]||{},v);else out[k]=clone(v);}return out;}
function configFor(key){const raw=clone(state.presets.presets[key]);delete raw.display_name;return merge(state.presets.defaults,raw);}
function controls(list,target){
 for(const [path,name,min,max,step,unit,factor,left,right]of list){
  const id=path.replaceAll('.','_'),box=text('div','','control'),head=text('div','','control-head');
  const label=text('label',name);label.htmlFor=id;
  const value=text('div','','value'),number=document.createElement('input'),range=document.createElement('input');
  Object.assign(number,{type:'number',min,max,step,id:id+'_number'});number.setAttribute('aria-label',name+' numerical value in '+unit);
  Object.assign(range,{type:'range',min,max,step,id});range.setAttribute('aria-label',name);
  value.append(number,text('span',unit));head.append(label,value);box.append(head,range);
  const ends=text('div','','ends');ends.append(text('span',left),text('span',right));box.append(ends);$(target).append(box);
  const input=e=>{if(!S)return;const n=Number(e.target.value);if(!Number.isFinite(n)||n<min||n>max)return;set(S.config,path,n/factor);number.value=range.value=n;range.setAttribute('aria-valuetext',`${n} ${unit}`);stopPreview();scheduleStill();};
  range.addEventListener('input',input);number.addEventListener('input',input);
  range.addEventListener('change',record);number.addEventListener('change',()=>{refreshControls();record();});
 }
}
function refreshControls(){
 if(!S)return;
 for(const [path,, , , ,unit,factor]of [...general,...advanced]){
  const id=path.replaceAll('.','_'),n=Math.round(get(S.config,path)*factor*10000)/10000;
  $(id).value=n;$(id+'_number').value=n;$(id).setAttribute('aria-valuetext',`${n} ${unit}`);
 }
 $('direction').value=S.config.direction;$('acceleration').value=S.config.acceleration;
 $('presetSelect').value=S.preset;$('autoCues').checked=S.auto;
 const p=labels[S.preset];$('presetDescription').textContent=p?p[1]:'Your saved, editable treatment.';
 $('undoButton').disabled=!undoStack.length;$('redoButton').disabled=!redoStack.length;
}
function record(){
 if(!S)return;if(JSON.stringify(S)!==JSON.stringify(committed)){undoStack.push(clone(committed));if(undoStack.length>80)undoStack.shift();redoStack=[];committed=clone(S);}
 refreshControls();if(project)readyState();scheduleSave();scheduleStill();
}
function restore(snapshot){S=clone(snapshot);committed=clone(S);refreshControls();if(project)readyState();drawCues();scheduleSave();scheduleStill();}
function compile(){
 const cfg=clone(S.config);cfg.emotional_cues=[];
 if(cfg.mode==='layered')for(const c of S.cues.filter(c=>c.enabled!==false&&(S.auto||c.origin==='manual'))){
  let parameters;
  if(c.action==='isolate')parameters={'lighting.background_ev':Math.max(-1.5,cfg.lighting.background_ev-.2),'focus.far_blur_px':Math.min(15,cfg.focus.far_blur_px+1.5)};
  else if(c.action==='approach')parameters={push:Math.min(.15,cfg.push+.025)};
  else parameters={'lighting.background_ev':cfg.lighting.background_ev,'focus.far_blur_px':cfg.focus.far_blur_px,push:cfg.push};
  cfg.emotional_cues.push({frame:Math.round(c.frame),transition_frames:Math.round(c.transition_frames),parameters});
 }
 return cfg;
}
function scheduleSave(){clearTimeout(saveTimer);saveTimer=setTimeout(saveDraft,400);}
async function saveDraft(){
 if(!project||!S)return;const pid=project.id,snapshot=clone(S),epoch=projectEpoch;
 try{await api(`/api/projects/${pid}/draft`,'PUT',{source_sha256:project.source_sha256,config:compile(),ui:snapshot});if(project.id===pid&&epoch===projectEpoch){$('draftState').textContent='Draft saved on this device. Export project and cache to preserve a portable copy.';$('saveStatus').textContent='Treatment draft saved';}}
 catch(e){$('draftState').textContent='Draft not saved: '+e.message;}
}
function scheduleStill(){
 stopPreview();previewTicket++;clearTimeout(stillTimer);stillTicket++;const ticket=stillTicket;
 if(!project||(project.status!=='ready'&&S.config.mode==='layered'))return;
 $('previewStatus').textContent='Updating current frame…';
 stillTimer=setTimeout(()=>makeStill(ticket),550);
}
async function makeStill(ticket){
 const pid=project.id;
 try{
  const job=await api(`/api/projects/${pid}/jobs/still`,'POST',{config:compile(),frame});
  const ready=await waitJob(job);
  if(ticket!==stillTicket||project.id!==pid)return;
  $('stillImage').src=ready.url;$('stillImage').hidden=false;$('treatedVideo').hidden=true;$('emptyPreview').hidden=true;
  $('previewStatus').textContent=`Current frame ready · ${ready.resolution.join(' × ')} · masks and depth reused`;
 }catch(e){if(ticket===stillTicket){$('previewStatus').textContent='Preview unavailable: '+e.message;}}
}
function stopPreview(){
 playing=false;$('treatedVideo').pause();$('originalVideo').pause();$('stopButton').hidden=true;$('previewButton').hidden=false;
}
function moveFrame(value,requestPreview=true){
 if(!project)return;stopPreview();frame=Math.max(0,Math.min(project.frames-1,Math.round(value)||0));
 $('playhead').value=frame;$('frameNumber').value=frame;$('playhead').setAttribute('aria-valuetext',`Source frame ${frame}, ${(frame/project.fps).toFixed(2)} seconds`);
 $('frameReadout').textContent=`Source frame ${frame} / ${project.frames-1}`;
 $('timeReadout').textContent=`${(frame/project.fps).toFixed(2)} / ${project.duration.toFixed(2)} s · ${project.fps} fps`;
 $('originalVideo').currentTime=frame/project.fps;if(requestPreview)scheduleStill();
}
async function playPreview(){
 if(!project||(project.status!=='ready'&&S.config.mode==='layered'))return;
 const ticket=++previewTicket,pid=project.id;stillTicket++;clearTimeout(stillTimer);stopPreview();
 $('previewButton').disabled=true;
 try{
  const job=await api(`/api/projects/${pid}/jobs/preview`,'POST',{config:compile(),frame});
  const ready=await waitJob(job,j=>{if(ticket===previewTicket)$('previewStatus').textContent=j.message;});
  if(ticket!==previewTicket||project.id!==pid)return;
  previewOrigin=ready.frame;$('treatedVideo').src=ready.url;$('treatedVideo').hidden=false;$('stillImage').hidden=true;$('emptyPreview').hidden=true;
  $('originalVideo').currentTime=previewOrigin/project.fps;
  $('stopButton').hidden=false;$('previewButton').hidden=true;playing=true;
  await $('treatedVideo').play();await $('originalVideo').play();
  $('previewStatus').textContent='Playing synchronized 360p preview. Final render uses the full source resolution.';
 }catch(e){error(e);stopPreview();}finally{$('previewButton').disabled=false;}
}
function fillPresets(){
 const selected=S?.preset;
 for(const id of ['presetSelect','combinePreset']){
  $(id).replaceChildren();for(const [key,cfg]of Object.entries(state.presets.presets)){
   const option=text('option',labels[key]?.[0]||cfg.display_name||key);option.value=key;$(id).append(option);
  }
 }
 if(selected&&state.presets.presets[selected])$('presetSelect').value=selected;
}
function drawCues(){
 $('cueList').replaceChildren();
 for(const c of S.cues){
  const card=text('div','','cue'),heading=text('h3',c.origin==='manual'?'Manual cue':'Suggested cue');card.append(heading);
  const nameLabel=text('label','Cue name'),name=document.createElement('input');name.type='text';name.maxLength=80;name.value=c.name;nameLabel.append(name);card.append(nameLabel);
  const row=text('div','','cue-row'),fl=text('label','Source frame'),fi=document.createElement('input'),tl=text('label','Transition · frames'),ti=document.createElement('input');
  Object.assign(fi,{type:'number',min:0,max:project.frames-1,step:1,value:c.frame});Object.assign(ti,{type:'number',min:0,max:project.frames,step:1,value:c.transition_frames});
  fl.append(fi);tl.append(ti);row.append(fl,tl);card.append(row);
  const al=text('label','Cinematic response'),action=document.createElement('select');
  for(const [value,label]of [['isolate','Emphasize · darken and soften background'],['approach','Approach · move closer'],['settle','Resolve · return to the preset look']]){const o=text('option',label);o.value=value;action.append(o);}action.value=c.action;al.append(action);card.append(al);
  card.append(text('p',`${(c.frame/project.fps).toFixed(2)} s · ${c.origin==='automatic'?(S.auto?'Automatic timing active':'Automatic timing off'):'Manual override'}${c.evidence?' · '+c.evidence:''}`,'help'));
  const actions=text('div','','cue-actions'),jump=text('button','Preview cue','secondary'),remove=text('button','Remove cue','secondary');
  jump.onclick=()=>moveFrame(c.frame);remove.onclick=()=>{S.cues=S.cues.filter(x=>x.id!==c.id);drawCues();record();};actions.append(jump,remove);card.append(actions);$('cueList').append(card);
  const change=()=>{
   const f=Number(fi.value),t=Number(ti.value);
   if(!Number.isInteger(f)||f<0||f>=project.frames||!Number.isInteger(t)||t<0||t>project.frames){error(new Error('Cue frame or transition is outside the source clock.'));drawCues();return;}
   Object.assign(c,{name:name.value,frame:f,transition_frames:t,action:action.value,origin:'manual'});record();drawCues();
  };
  [fi,ti,action,name].forEach((e,index)=>{
   e.dataset.cueId=c.id;e.dataset.cueField=String(index);
   e.addEventListener('change',()=>{const focused=document.activeElement===e;change();if(focused){const next=[...$('cueList').querySelectorAll('[data-cue-id]')].find(x=>x.dataset.cueId===c.id&&x.dataset.cueField===String(index));next?.focus();}});
  });
 }
 if(!S.cues.length)$('cueList').append(text('p','No cues. Add a manual cue or restore automatic timing.','help'));
}
async function loadProject(pid){
 const epoch=++projectEpoch;
 stopPreview();stillTicket++;previewTicket++;clearTimeout(stillTimer);clearTimeout(saveTimer);
 const loaded=await api('/api/projects/'+pid);if(epoch!==projectEpoch)return;
 project=loaded;frame=0;undoStack=[];redoStack=[];
 document.querySelectorAll('.workspace button,.workspace input,.workspace select').forEach(e=>e.disabled=false);
 $('sourceName').textContent=project.name;$('sourceMeta').textContent=`${project.width} × ${project.height} · ${project.duration.toFixed(2)} s · ${project.frames} frames`;
 $('renderSpec').textContent=`Native ${project.width} × ${project.height}`;
 $('originalVideo').src=project.source_url;$('stillImage').hidden=true;$('treatedVideo').hidden=true;$('emptyPreview').hidden=false;
 $('playhead').max=project.frames-1;$('frameNumber').max=project.frames-1;
 S=project.draft?.ui?.config?clone(project.draft.ui):{config:configFor('combined'),preset:'combined',auto:true,cues:clone(project.cues?.cues||[])};
 S.config.emotional_cues=[];committed=clone(S);refreshControls();drawCues();moveFrame(0,false);drawJobs();
 $('projectSelect').value=pid;
 const active=project.jobs.find(j=>j.kind==='analyze'&&['queued','running'].includes(j.status));
 if(active){monitorAnalysis(active,pid);}
 else if(project.status==='not_analyzed'||(project.status==='ready'&&!project.cues)){analyze();}
 else{readyState();if(project.status==='ready')scheduleStill();}
 for(const j of project.jobs.filter(j=>j.kind==='render'&&['queued','running'].includes(j.status)))monitorRender(j,pid);
}
function readyState(){
 const ready=project.status!=='source_missing'&&(project.status==='ready'||S?.config.mode!=='layered');$('renderButton').disabled=!ready||!!localStorage.getItem('gs-cine-render-intent')||project.jobs.some(j=>j.kind==='render'&&['queued','running'].includes(j.status));
 $('previewButton').disabled=!ready;$('analyzeButton').hidden=ready;
 $('analysisState').textContent=project.status==='source_missing'?'Reload this exact accepted video to recover its original. Your settings and cache remain preserved.':ready?'Analysis ready · masks and depth cached on this device · treatment changes reuse this analysis':project.status==='analysis_failed'?'Analysis needs attention. Retry after checking the engine message.':'Analysis is required before preview or render.';
 $('saveStatus').textContent=ready?'Ready · original components locked':'Preparing visual layers';
}
async function monitorAnalysis(job,pid){
 const epoch=projectEpoch;
 $('analyzeButton').hidden=true;$('renderButton').disabled=true;$('previewButton').disabled=true;
 try{await waitJob(job,j=>{if(project.id===pid)$('analysisState').textContent=j.message;});
  if(project.id!==pid||epoch!==projectEpoch)return;const old=project;const loaded=await api('/api/projects/'+pid);
  if(project.id!==pid||epoch!==projectEpoch)return;project=loaded;
  if(!old.draft&&!S.cues.length){S.cues=clone(project.cues.cues);committed=clone(S);drawCues();}
  readyState();scheduleStill();scheduleSave();
 }catch(e){if(project.id===pid&&epoch===projectEpoch){$('analysisState').textContent=e.message;$('analyzeButton').hidden=false;$('analyzeButton').textContent='Retry analysis';error(e);}}
}
async function analyze(){try{const job=await api(`/api/projects/${project.id}/jobs/analyze`,'POST',{request_id:crypto.randomUUID()});monitorAnalysis(job,project.id);}catch(e){error(e);}}
function drawJobs(){
 const container=$('renderJobs');
 if(container.dataset.projectId!==project.id){container.replaceChildren();container.dataset.projectId=project.id;}
 const jobs=project.jobs.filter(j=>j.kind==='render').sort((a,b)=>b.created-a.created);
 if(!jobs.length){container.replaceChildren(text('p','No finished renders for this bed yet.','help'));return;}
 if(!container.querySelector('[data-job-id]'))container.replaceChildren();
 for(const j of jobs){
  const existing=[...container.children].find(e=>e.dataset.jobId===j.id);
  if(existing&&existing.dataset.status===j.status){
   existing.querySelector('.job-message').textContent=j.message;const progress=existing.querySelector('progress');if(progress)progress.value=j.progress;continue;
  }
  const box=text('div','','job');box.dataset.jobId=j.id;box.dataset.status=j.status;box.append(text('strong',j.status==='complete'?`Native render ${j.number} · ${j.resolution.join(' × ')}`:'Native render · '+j.status));
  box.append(text('p',j.message,'job-message'));if(['queued','running'].includes(j.status)){const p=document.createElement('progress');p.max=1;p.value=j.progress;p.setAttribute('aria-label','Native render progress');box.append(p);}
  if(j.status==='complete'){
   const link=text('a','Download MP4','button primary');link.href=j.url;link.download=j.filename||'cinematic.mp4';
   const recipe=text('a','Download exact recipe','button secondary');recipe.href=j.recipe_url;recipe.download=(j.filename||'cinematic.mp4').replace('.mp4','.recipe.json');box.append(link,recipe);
   box.append(text('p',`${j.output_frames} original frames · browser export verified · artistic review required for production release`,'help'));
  }if(existing)existing.replaceWith(box);else container.insertBefore(box,container.children[jobs.indexOf(j)]||null);
 }
}
async function monitorRender(job,pid){
 try{await waitJob(job,j=>{
  if(project.id!==pid)return;const index=project.jobs.findIndex(x=>x.id===j.id);if(index<0)project.jobs.push(j);else project.jobs[index]=j;
  drawJobs();$('renderButton').disabled=['queued','running'].includes(j.status);$('saveStatus').textContent=j.message;
 });if(project.id===pid){$('saveStatus').textContent='Finished native MP4 ready to download';readyState();}}
 catch(e){if(project.id===pid){error(e);readyState();}}
}
async function renderFinal(){
 if(!project)return;clearError();$('renderButton').disabled=true;
 const pid=project.id,config=compile(),request_id=crypto.randomUUID(),intent={pid,config,request_id};
 localStorage.setItem('gs-cine-render-intent',JSON.stringify(intent));
 try{await saveDraft();const job=await api(`/api/projects/${pid}/jobs/render`,'POST',{config,request_id});localStorage.removeItem('gs-cine-render-intent');if(project.id===pid){project.jobs.push(job);drawJobs();}monitorRender(job,pid);}
 catch(e){
  if([400,404,422,507].includes(e.status)){localStorage.removeItem('gs-cine-render-intent');error(e);readyState();return;}
  // Reconcile a transport failure before enabling another submission.
  try{const current=await api('/api/projects/'+pid);const saved=current.jobs.find(j=>j.request_id===request_id);if(saved){localStorage.removeItem('gs-cine-render-intent');if(project.id===pid)project.jobs=current.jobs;monitorRender(saved,pid);return;}}catch{}
  error(new Error('Render submission is not yet reconciled. Its exact request is saved; reload to reconnect without creating a duplicate. '+e.message));
  $('renderButton').disabled=true;
 }
}
async function upload(file){
 const ticket=++uploadTicket,nav=++navigationTicket;
 if(S)await saveDraft();
 if(nav!==navigationTicket)return;
 clearError();$('analysisState').textContent='Loading and locking accepted video…';
 const p=await engine.upload(file);
 const refreshed=await api('/api/state');if(ticket!==uploadTicket||nav!==navigationTicket)return;state=refreshed;fillProjectOptions();await loadProject(p.id);
}
function fillProjectOptions(){
 $('projectSelect').replaceChildren();for(const p of state.projects){const o=text('option',p.name);o.value=p.id;$('projectSelect').append(o);}
}
function downloadJson(value,name){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
function bind(){
 $('cacheInput').onchange=async e=>{try{if(!project||!e.target.files[0])return;++projectEpoch;clearError();await engine.importCache(project.id,e.target.files[0]);await loadProject(project.id);}catch(e){error(e);}finally{$('cacheInput').value='';}};
 $('cacheExport').onclick=async()=>{try{if(project)await engine.exportCache(project.id);}catch(e){error(e);}};

 $('undoButton').onclick=()=>{if(undoStack.length){redoStack.push(clone(S));restore(undoStack.pop());}};
 $('redoButton').onclick=()=>{if(redoStack.length){undoStack.push(clone(S));restore(redoStack.pop());}};
 document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!['INPUT','TEXTAREA'].includes(e.target.tagName)){e.preventDefault();$(e.shiftKey?'redoButton':'undoButton').click();}});
 $('presetSelect').onchange=()=>{if(!S)return;S.config=configFor($('presetSelect').value);S.preset=$('presetSelect').value;record();};
 $('combineButton').onclick=()=>{const add=clone(state.presets.presets[$('combinePreset').value]);delete add.display_name;S.config=merge(S.config,add);record();};
 $('direction').onchange=()=>{S.config.direction=Number($('direction').value);record();};
 $('acceleration').onchange=()=>{S.config.acceleration=$('acceleration').value;record();};
 $('viewMode').onchange=()=>{$('monitor').dataset.view=$('viewMode').value;};
 $('playhead').oninput=()=>moveFrame(Number($('playhead').value));$('frameNumber').onchange=()=>moveFrame(Number($('frameNumber').value));
 $('startButton').onclick=()=>moveFrame(0);$('backButton').onclick=()=>moveFrame(frame-1);$('nextButton').onclick=()=>moveFrame(frame+1);
 $('previewButton').onclick=playPreview;$('stopButton').onclick=()=>{const f=previewOrigin+Math.round($('treatedVideo').currentTime*project.fps);stopPreview();moveFrame(f);};
 $('treatedVideo').ontimeupdate=()=>{
  if(!playing||!project)return;
  const t=previewOrigin/project.fps+$('treatedVideo').currentTime;
  if(Math.abs($('originalVideo').currentTime-t)>.065)$('originalVideo').currentTime=t;
  const f=Math.min(project.frames-1,Math.round(t*project.fps));frame=f;$('frameReadout').textContent=`Source frame ${f} / ${project.frames-1}`;$('playhead').value=f;$('frameNumber').value=f;
  $('timeReadout').textContent=`${t.toFixed(2)} / ${project.duration.toFixed(2)} s · ${project.fps} fps`;
 };
 $('treatedVideo').onended=()=>{const f=Math.min(project.frames-1,previewOrigin+Math.round($('treatedVideo').duration*project.fps)-1);moveFrame(f);};
 $('autoCues').onchange=()=>{S.auto=$('autoCues').checked;drawCues();record();};
 $('resetCues').onclick=()=>{S.cues=clone(project.cues?.cues||[]);S.auto=true;drawCues();record();};
 $('addCue').onclick=()=>{if(!project)return;if(S.cues.length>=32){error(new Error('This treatment already has 32 cues.'));return;}S.cues.push({id:crypto.randomUUID(),name:'Manual cue',frame,transition_frames:Math.min(project.frames,Math.round(project.fps*.8)),action:'isolate',origin:'manual'});drawCues();record();};
 $('savePreset').onclick=async()=>{try{if(!S)return;const epoch=projectEpoch,config=compile(),name=$('presetName').value;const saved=await api('/api/presets','POST',{name,config});state.presets.presets[saved.key]={...saved.config,display_name:saved.name};fillPresets();if(epoch===projectEpoch){S.preset=saved.key;record();$('presetName').value='';$('saveStatus').textContent='Reusable preset saved';}}catch(e){error(e);}};
 $('saveProject').onclick=()=>{if(project)downloadJson({schema:'GS-Cinematic-Panel-1',source_sha256:project.source_sha256,original_name:project.name,ui:S,config:compile()},project.name.replace(/\.[^.]+$/,'')+'_cinematic_project.json');};
 $('restoreProject').onchange=async e=>{try{const file=e.target.files[0];if(!file||!project)return;const epoch=projectEpoch,pid=project.id,sourceHash=project.source_sha256;const d=JSON.parse(await file.text());if(d.schema!=='GS-Cinematic-Panel-1'||d.source_sha256!==sourceHash)throw new Error('Project belongs to a different locked visual bed.');await api(`/api/projects/${pid}/draft`,'PUT',{source_sha256:sourceHash,config:d.config,ui:d.ui});if(epoch===projectEpoch){S=clone(d.ui);record();drawCues();}}catch(err){error(err);}finally{e.target.value='';}};
 $('fileInput').onchange=async e=>{try{if(e.target.files[0])await upload(e.target.files[0]);}catch(err){error(err);}finally{e.target.value='';}};
 $('projectSelect').onchange=async()=>{const pid=$('projectSelect').value,nav=++navigationTicket;++uploadTicket;await saveDraft();if(nav===navigationTicket&&$('projectSelect').value===pid)loadProject(pid).catch(error);};
 $('analyzeButton').onclick=analyze;$('renderButton').onclick=renderFinal;
 $('textSize').onchange=()=>{const v=Number($('textSize').value);document.documentElement.style.fontSize=18*v/100+'px';document.body.classList.toggle('large',v>100);localStorage.setItem('gs-cine-text-size',String(v));};
 const size=localStorage.getItem('gs-cine-text-size');if(['100','120','140'].includes(size)){$('textSize').value=size;$('textSize').onchange();}
}
async function init(){
 controls(general,'generalControls');controls(advanced,'advancedControls');bind();
 document.querySelectorAll('.workspace button,.workspace input,.workspace select').forEach(e=>e.disabled=true);
 try{state=await api('/api/state');fillPresets();fillProjectOptions();if(state.projects.length)await loadProject(state.projects[0].id);else{$('analysisState').textContent='Browser engine ready. Load an accepted MP4 to begin. No server setup or sign-in is required.';$('saveStatus').textContent='Ready for an accepted bed';}
  const pending=localStorage.getItem('gs-cine-render-intent');
  if(pending){$('renderButton').disabled=true;const i=JSON.parse(pending);const job=await api(`/api/projects/${i.pid}/jobs/render`,'POST',{config:i.config,request_id:i.request_id});localStorage.removeItem('gs-cine-render-intent');if(project?.id===i.pid){project.jobs=project.jobs.filter(x=>x.id!==job.id);project.jobs.push(job);drawJobs();}monitorRender(job,i.pid);}
 }
 catch(e){error(new Error('Engine connection unavailable: '+e.message));$('analysisState').textContent='This browser could not start the engine. Your original files are preserved. Try Chrome or Edge with video encoding support.';}
}
init();
