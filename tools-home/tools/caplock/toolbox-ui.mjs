import {clipNameControl, clipThumbnail} from '../../shared/clip-picker.mjs?v=1';
import {ensureToolbox,makeToolboxPlacement,assetFrameLabel,shiftPlacementIn,fitPlacementOut,setPlacementSpeed,fitVideoPlacement} from './toolbox-core.mjs?v=39';
import {inspectToolboxFile} from './toolbox-media.mjs?v=39';
import {BackgroundSurface} from './background.mjs?v=38';
const $=id=>document.getElementById(id);
const signature=async blob=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))].map(v=>v.toString(16).padStart(2,'0')).join('');
export function createToolboxUI(o){
 const cache=new Map();let busy=false,previewURL=null,previewTick=null,previewAsset=null,replacing=null,position='playhead',insertFrame=0;
 const p=()=>o.project(),assets=()=>ensureToolbox(p()),current=()=>p().clips.find(c=>c.id===o.selected()),assetFor=c=>assets().find(a=>a.id===c?.toolboxId);
 const captionMode=()=>!!p().captionSequence&&!!o.navigatePrepared;
 const prepared=()=>p().clips.find(c=>c.id===p().captionSequence?.activeId);
 const placed=()=>{
  const items=p().clips.filter(c=>!c.captionNumber||c.placed);
  return p().canvas?items:items.sort((a,b)=>a.inFrame-b.inFrame);
 };
 const positions=[['toolboxPrepend','prepend'],['toolboxAppend','append']];
 const placementFrame=()=>position==='prepend'?0:position==='append'?o.end():insertFrame;
 const placementHint=()=>position==='prepend'?'Choose a file to prepend. Existing layers move together.':'Choose a file to insert at F'+placementFrame()+'.';
 function stopPreview(){cancelAnimationFrame(previewTick);previewTick=null;$('toolboxPreviewVideo').pause();$('toolboxPreviewVideo').removeAttribute('src');$('toolboxPreviewVideo').load();if(previewURL)URL.revokeObjectURL(previewURL);previewURL=null;previewAsset=null;$('toolboxPreview').hidden=true;}
 function render(){
  const list=assets().slice().sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));for(const c of p().clips){const m=o.media().get(c.id);if(m?.blob&&c.toolboxId&&!cache.has(c.toolboxId))cache.set(c.toolboxId,m.blob);}
  const active=prepared();
  $('editActiveCaption').textContent=captionMode()&&active?'Edit '+active.name:'Add files';$('editActiveCaption').disabled=busy||!o.ready();$('placementState').textContent='Toolbox · '+list.length+(active&&!active.placed?' · '+active.name+' ready to place':'')+(o.extendedFrames?.()?' · '+o.extendedFrames()+' frames':'');
  $('insertCaption').textContent='Insert';$('insertCaption').disabled=$('overlayLibrary').disabled=busy||!o.ready();$('sheetInsertCaption').textContent='Insert another';$('sheetInsertCaption').disabled=busy||!o.ready();
  const items=captionMode()?p().captionSequence.clipIds.map(id=>p().clips.find(c=>c.id===id)):placed(),index=items.findIndex(c=>c?.id===(captionMode()?active?.id:o.selected()));$('previousCaption').disabled=index<=0;$('nextCaption').disabled=index<0||index>=items.length-1;
  $('previousCaption').title='Previous placement';$('nextCaption').title='Next placement';$('toItemStart').disabled=!current();$('play').disabled=!(o.playReady?.()??o.ready());
  const c=current(),a=assetFor(c),cut=c?.sourceTrim;
  const sourceLabel=cut?'Source F'+cut.inFrame+'–'+cut.outFrame+' · '+(cut.end-cut.start).toFixed(3)+'s':assetFrameLabel(a);
  $('clipFrameInfo').textContent=c?sourceLabel+` · Span ${c.outFrame-c.inFrame} frames / ${((c.outFrame-c.inFrame)/25).toFixed(3)}s · ${(c.playbackRate??1).toFixed(3)}×`:'';
  if(!$('toolboxDialog').open)return;
  for(const id of ['toolboxFilesAdd','toolboxImagesAdd','toolboxVideosAdd','toolboxSoundsAdd'])$(id).disabled=busy;
  $('toolboxList').replaceChildren();
  for(const [id,mode] of positions){
   const button=$(id);
   button.hidden=!!replacing||!p().canvas;
   button.disabled=busy;
   button.setAttribute('aria-pressed',String(position===mode));
  }
  const available=replacing?list.filter(a=>a.type==='video'):list;
  for(const a of available){
   const used=placed().filter(c=>c.toolboxId===a.id).length,row=document.createElement('div');row.className='toolbox-row gs-clip-choice'+(used?' used':'');row.dataset.assetId=a.id;row.dataset.mediaType=a.type;
   const use=document.createElement('button');use.type='button';use.className='gs-place-clip';use.textContent=replacing?'Replace':'Place here';use.setAttribute('aria-label',(replacing?'Replace with ':'Insert ')+a.name);use.disabled=busy;
   use.title=assetFrameLabel(a);use.onclick=()=>insert(a.id);
   const name=clipNameControl(a.name,label=>{
    const prior=a.name;
    if(!o.change(()=>{
     a.name=label;
     for(const c of items)if(c.toolboxId===a.id&&c.name===prior)c.name=label;
    }))throw Error('Could not save the file name.');
   });
   const badge=document.createElement('span');badge.className='toolbox-use-count';badge.textContent=used?'Used '+used+'×':'Ready';
   const preview=document.createElement('button');preview.type='button';preview.textContent='▶ Preview';preview.setAttribute('aria-label','Preview '+a.name);preview.disabled=busy;preview.onclick=()=>showPreview(a.id);
   const info=document.createElement('small');info.className='toolbox-file-info';info.textContent=assetFrameLabel(a);
   const actions=document.createElement('div');actions.className='gs-clip-actions';actions.append(preview,badge,info);
   row.append(clipThumbnail(a.type,()=>cached(a)),name.box,use,actions);$('toolboxList').append(row);
  }
  $('toolboxEmpty').hidden=!!available.length;
 }
 function open(replacement=null){
  if(!o.ready())return o.say('Wait for the current file to finish opening.');
  o.pause();
  if(!$('toolboxDialog').open){
   replacing=replacement;
   position='playhead';
   insertFrame=o.frame();
   $('toolboxDialog').showModal();
  }
  $('toolboxTitle').textContent=replacing?'Replace video':'Toolbox';
  $('toolboxStatus').textContent=replacing?'Choose a video for this layer.':placementHint();
  render();
 }
 function choose(kind='all'){
  if(!o.ready())return o.say('Wait for the current file to finish opening.');
  const picker=$('toolboxFiles');
  picker.accept={image:'image/*',video:'video/*,.alp,.anm',audio:'audio/*,.wav,.mp3,.m4a,.aac,.ogg',all:'video/*,audio/*,image/*,.alp,.anm'}[kind];
  picker.click();
 }
 async function add(files){
  if(busy||!files.length)return [];if(!o.ready())return o.say('Wait for the current file to finish opening.');
  o.pause();open();busy=true;const epoch=o.epoch(),pending=[];render();
  try{
   for(const file of files){
    $('toolboxStatus').textContent=`Reading ${pending.length+1}/${files.length} · ${file.name}`;
    const hash=await signature(file);
    let existing=[...assets(),...pending.map(({a})=>a)].find(a=>a.ref.name===file.name&&(a.sha256===hash||!a.sha256&&a.ref.size===file.size));
    const original=cache.get(existing?.id);
    if(original&&!existing.sha256&&await signature(original)!==hash)existing=null;
    const meta=await inspectToolboxFile(file,file.name,{autoKey:!file.type.startsWith('image/')&&!/\.(png|webp|jpe?g|gif|avif)$/i.test(file.name)});
    const a={id:existing?.id||crypto.randomUUID(),name:existing?.name||file.name,ref:existing?.ref||{kind:'local',name:file.name,size:file.size},...meta,sha256:hash,...(existing?.chroma?{chroma:existing.chroma}:{})};
    if(!existing)await o.prepareAsset?.(a,file);
    pending.push({a,file});
   }
   if(epoch!==o.epoch())throw Error('Bed changed during file selection.');
   if(!o.change(()=>{for(const {a}of pending){const i=p().toolbox.findIndex(old=>old.id===a.id);if(i<0)p().toolbox.push(a);else p().toolbox[i]=a;}}))throw Error('Toolbox files could not be saved.');
   for(const {a,file}of pending)remember(a,file);
   $('toolboxStatus').textContent=`${assets().length} files in this project’s toolbox. Tap a file to insert it; it stays reusable.`;o.say('Toolbox ready. Insert lets you choose an image, video or sound, as often as needed.');
   return pending.map(({a})=>a);
  }catch(e){$('toolboxStatus').textContent=e.message;o.say(e.message);}finally{busy=false;$('toolboxFiles').value='';render();}
 }
 function remember(asset,blob){
  cache.set(asset.id,blob);
  if(asset.ref.kind==='local')o.rememberLocal?.(asset.id,blob);
 }
 async function cached(asset){
  const existing=cache.get(asset.id);
  if(existing)return existing;
  if(asset.ref.kind!=='local')return null;
  const blob=await o.readLocal?.(asset);
  if(blob)cache.set(asset.id,blob);
  return blob;
 }
 async function media(a){
  let blob=await cached(a);
  if(!blob&&a.ref.kind==='previewlock'){const d=await o.api('/api/playback?path='+encodeURIComponent(a.ref.path));const r=await fetch(d.url);if(!r.ok)throw Error('File unavailable: '+a.name);blob=await r.blob();cache.set(a.id,blob);}
  if(!blob)throw Error('Use Add files to reconnect '+a.name+'. Its saved placements stay in the project.');
  if(!a.duration||!a.frames||a.type!=='audio'&&!a.width){const meta=await inspectToolboxFile(blob,a.name);if(!o.change(()=>Object.assign(a,meta,{chroma:a.chroma||meta.chroma})))throw Error('Could not read clip details.');}
  return blob;
 }
 async function insert(id){
  if(busy)return;const a=assets().find(a=>a.id===id);if(!a)return;
  busy=true;render();let c;const epoch=o.epoch();
  try{
   const replacement=replacing,prepend=position==='prepend',joining=position!=='playhead';
   const blob=await media(a);o.pause();
   const staged=!replacement&&!joining&&p().clips.find(item=>item.toolboxId===a.id&&item.captionNumber&&!item.placed);
   c=staged||makeToolboxPlacement(a,replacement?.inFrame??placementFrame(),crypto.randomUUID(),p().canvas?undefined:current());
   const canvas=p().canvas||(!p().media?{width:a.type==='video'?Math.max(2,Math.round(a.width/2)*2):540,height:a.type==='video'?Math.max(2,Math.round(a.width*16/9/2)*2):960,name:a.ref.name}:null);
   if(!staged&&canvas&&a.type!=='audio')fitVideoPlacement(c,a,canvas);
   if(joining&&a.type==='video')c.volume=1;
   if(replacement){c.volume=replacement.volume;c.previousVolume=replacement.previousVolume;c.fadeIn=replacement.fadeIn;c.fadeOut=replacement.fadeOut;c.visible=replacement.visible;}
   await o.attach(c,blob);
   if(epoch!==o.epoch())throw Error('Project changed before insertion.');
   if(!o.change(()=>{
    if(!p().media&&!p().canvas){p().canvas=canvas;p().version=11;}
    if(c.outMode)p().version=11;
    if(staged){
     p().captionSequence.activeId=c.id;
     o.placePrepared(c,placementFrame());
    }else if(replacement){
     const index=p().clips.indexOf(replacement);
     if(index<0)throw Error('This layer has changed. Reopen Replace.');
     p().clips.splice(index,1,c);
    }else if(prepend){
     const span=c.outFrame-c.inFrame;
     for(const layer of p().clips)shiftPlacementIn(layer,layer.inFrame+span);
     for(const caption of p().captions){
      if(caption.inFrame!==null)caption.inFrame+=span;
      if(caption.outFrame!==null)caption.outFrame+=span;
     }
     p().clips.unshift(c);
    }else p().clips.push(c);
    p().editFocus='overlay';
   }))throw Error('Placement could not be added.');
   $('toolboxDialog').close();o.select(c.id);
   if(replacement||joining)o.seek(c.inFrame);
   o.say(a.name+(replacement?' replaced the selected layer.':' inserted at F'+c.inFrame+'.'));
   return c;
  }catch(e){if(c&&!p().clips.some(x=>x.id===c.id))o.detach(c.id);$('toolboxStatus').textContent=e.message;o.say(e.message);}finally{busy=false;render();}
 }
 const previewSurface=new BackgroundSurface($('toolboxPreviewCanvas'));
 function paintPreview(){
  const v=$('toolboxPreviewVideo');if(!previewAsset||previewAsset.type==='audio'||v.readyState<2)return;
  if(previewAsset.chroma?.enabled)previewSurface.draw(v,previewAsset.chroma,{maxWidth:540});
  else{const canvas=previewSurface.canvas;canvas.width=v.videoWidth;canvas.height=v.videoHeight;const ctx=previewSurface.ctx;ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(v,0,0);}
 }
 async function showPreview(id){
  const a=assets().find(a=>a.id===id);if(!a)return;
  try{stopPreview();const blob=await media(a);
   if(a.type==='image'){
    const picture=await createImageBitmap(blob);
    try{
     if(a.chroma?.enabled)previewSurface.draw(picture,a.chroma,{maxWidth:540});
     else{const canvas=previewSurface.canvas;canvas.width=picture.width;canvas.height=picture.height;previewSurface.ctx.clearRect(0,0,canvas.width,canvas.height);previewSurface.ctx.drawImage(picture,0,0);}
    }finally{picture.close();}
    previewAsset=a;$('toolboxPreviewCanvas').hidden=false;$('toolboxPreviewPlay').hidden=true;$('toolboxPreviewName').textContent=a.name+' · '+assetFrameLabel(a);$('toolboxPreview').hidden=false;return;
   }
   $('toolboxPreviewPlay').hidden=false;
   previewAsset=a;previewURL=URL.createObjectURL(blob);const v=$('toolboxPreviewVideo');v.muted=a.type!=='audio';v.volume=1;$('toolboxPreviewCanvas').hidden=a.type==='audio';v.onloadeddata=()=>{if(previewAsset?.id!==a.id)return;paintPreview();$('toolboxPreview').hidden=false;};v.src=previewURL;$('toolboxPreviewName').textContent=a.name+' · '+assetFrameLabel(a);
  }catch(e){$('toolboxStatus').textContent=e.message;}
 }
 function duration(c){return assetFor(c)?.duration||c.sourceDuration||o.media().get(c.id)?.el.duration;}
 function timing(fn){const c=current();if(!c)return;o.pause();o.change(()=>fn(c,duration(c)));}
 $('toolboxPreviewPlay').onclick=()=>{const v=$('toolboxPreviewVideo');if(v.paused){v.play().catch(e=>o.say(e.message));const tick=()=>{paintPreview();if(!v.paused)previewTick=requestAnimationFrame(tick);};tick();}else{v.pause();paintPreview();}};
 $('toolboxPreviewVideo').onended=paintPreview;$('toolboxPreviewVideo').onseeked=paintPreview;
 $('toolboxClose').onclick=()=>$('toolboxDialog').close();$('toolboxDialog').addEventListener('close',()=>{if(!$('toolboxDialog').open){replacing=null;stopPreview();}});
 for(const [id,mode] of positions)$(id).onclick=()=>{
  position=position===mode?'playhead':mode;
  $('toolboxStatus').textContent=placementHint();
  render();
 };
 for(const [id,kind]of [['toolboxFilesAdd','all'],['toolboxImagesAdd','image'],['toolboxVideosAdd','video'],['toolboxSoundsAdd','audio']])$(id).onclick=()=>choose(kind);
 $('toolboxFiles').onchange=e=>add([...e.target.files||[]]);
 $('editActiveCaption').onclick=()=>captionMode()&&prepared()?o.editPrepared(prepared().id):choose();
 for(const id of ['railImport','overlayLibrary','insertCaption'])$(id).onclick=()=>open();
 $('sheetInsertCaption').onclick=()=>{o.closeProperties();open();};
 $('replaceVideo').onclick=()=>{const c=current();if(c?.type==='video'&&!c.locked){o.closeProperties();open(c);}};
 $('clipSpeed').onchange=e=>timing((c,d)=>setPlacementSpeed(c,Number(e.target.value),d));
 for(const [id,delta]of [['speedDown',-.01],['speedUp',.01]])$(id).onclick=()=>timing((c,d)=>setPlacementSpeed(c,Math.max(.1,Math.min(8,Math.round(((c.playbackRate??1)+delta)*1000)/1000)),d));
 $('speedReset').onclick=()=>timing((c,d)=>setPlacementSpeed(c,1,d));$('speedFit').onclick=()=>timing((c,d)=>fitPlacementOut(c,c.outFrame,d));
 for(const [id,delta]of [['previousCaption',-1],['nextCaption',1]])$(id).onclick=()=>{if(captionMode())return o.navigatePrepared(delta);const items=placed(),index=items.findIndex(c=>c.id===o.selected()),c=items[index+delta];if(c){o.pause();o.select(c.id);o.seek(c.inFrame);}};
 return {render,open,add,insert,remember,cached,reset(){stopPreview();cache.clear();if($('toolboxDialog').open)$('toolboxDialog').close();},frameLabel(c){return assetFrameLabel(assetFor(c));},async reconnect(files){
  for(const a of assets()){for(const f of files){if(f.name!==a.ref.name||f.size!==a.ref.size)continue;const hash=await signature(f);if(a.sha256&&hash!==a.sha256)throw Error('Different file contents: '+f.name+'. Choose the original file.');const meta=await inspectToolboxFile(f,f.name);Object.assign(a,meta,{chroma:a.chroma||meta.chroma,sha256:hash});remember(a,f);break;}}render();
 }};
}

