import {SCHEMA,FORMATS,FONTS,freshProject,newLayer,changeAspect,validateProject,clamp,uid} from './model.mjs?v=R1';
import {drawProject,drawEditor,bounds} from './render.mjs?v=R1';
const $=id=>document.getElementById(id),canvas=$('canvas'),ctx=canvas.getContext('2d');
let project=freshProject(),selectedId=null,assets={},images=new Map(),past=[],future=[],drag=null,saveTimer,db=null,revision=0;
const view={clean:false,grid:false,safe:false};
const selected=()=>project.layers.find(l=>l.id===selectedId)||null;
function status(message,error=false){$('status').textContent=message;$('status').style.color=error?'#ffaaaa':'';}
function pack(p=project){const keys=new Set([p.photo,...p.layers.filter(l=>l.type==='image').map(l=>l.asset)].filter(Boolean));return {...structuredClone(p),assets:Object.fromEntries([...keys].map(k=>[k,assets[k]]))};}
function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open('gs-thumbnail-studio-r1',1);r.onupgradeneeded=()=>r.result.createObjectStore('drafts');r.onerror=()=>reject(r.error);r.onsuccess=()=>resolve(r.result);});}
function dbGet(key){return new Promise((resolve,reject)=>{const t=db.transaction('drafts'),r=t.objectStore('drafts').get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function dbPut(key,value){return new Promise((resolve,reject)=>{const t=db.transaction('drafts','readwrite');t.objectStore('drafts').put(value,key);t.oncomplete=()=>resolve();t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);});}
function queueRecovery(){clearTimeout(saveTimer);saveTimer=setTimeout(async()=>{if(!db)return;try{await dbPut('current',{data:pack(),selectedId,at:new Date().toISOString()});$('recoveryStatus').textContent='Recovery saved in this browser. Save project for a portable copy.';}catch{$('recoveryStatus').textContent='Browser recovery could not save. Use Save project to keep this edit.';}},400);}
function remember(){const s=JSON.stringify(project);if(past.at(-1)!==s){past.push(s);if(past.length>60)past.shift();future=[];revision++;}queueRecovery();syncHistory();}
function syncHistory(){$('undo').disabled=past.length<2;$('redo').disabled=!future.length;}
function restoreHistory(direction){if(direction==='undo'&&past.length>1){future.push(past.pop());project=JSON.parse(past.at(-1));}else if(direction==='redo'&&future.length){const n=future.pop();past.push(n);project=JSON.parse(n);}else return;revision++;sync();queueRecovery();}
function selectedOrTop(){if(!selected())selectedId=project.layers.at(-1)?.id||null;}
function scale(){return canvas.getBoundingClientRect().width/canvas.width||1;}
function fit(){const [w,h]=FORMATS[project.aspect];if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  const stage=$('stage'),style=getComputedStyle(stage),spaceX=parseFloat(style.paddingLeft)+parseFloat(style.paddingRight)+2,spaceY=parseFloat(style.paddingTop)+parseFloat(style.paddingBottom)+2;
  const s=Math.min((stage.clientWidth-spaceX)/w,(stage.clientHeight-spaceY)/h);$('canvasWrap').style.width=Math.max(1,w*s)+'px';$('canvasWrap').style.height=Math.max(1,h*s)+'px';canvas.style.width=Math.max(1,w*s)+'px';canvas.style.height=Math.max(1,h*s)+'px';render();}
function render(){drawEditor(ctx,project,images,view,selected(),scale());$('emptyImport').hidden=Boolean(project.photo||project.layers.length);$('dimensions').textContent=FORMATS[project.aspect].join(' × ');const l=selected();$('selectionHint').textContent=document.body.classList.contains('viewing')?'Thumbnail Studio · GS-TOOL-THUMBNAIL-STUDIO · R1':$('panPhoto').checked?'Drag photo to reframe':l?l.locked?'Layer is locked':`${l.name} · ${Math.round(l.x)}, ${Math.round(l.y)}`:'Select a layer to move it';}
function makeNumbers(container,list,scope='layer'){
  for(const [prop,label,min,max,step=1,multiplier=1] of list){const row=document.createElement('div');row.className='number-control';row.dataset.control=prop;
    const labelNode=document.createElement('label');const id=`${scope}-${prop}`;labelNode.htmlFor=id;labelNode.textContent=label;
    const number=document.createElement('input');number.type='number';number.id=id;number.min=min;number.max=max;number.step=step;number.dataset.number=prop;number.dataset.scope=scope;number.dataset.multiplier=multiplier;
    const range=document.createElement('input');range.type='range';range.min=min;range.max=max;range.step=step;range.dataset.range=prop;range.setAttribute('aria-label',label);range.dataset.scope=scope;range.dataset.multiplier=multiplier;
    row.append(labelNode,number,range);$(container).append(row);
    for(const control of [number,range]){
      control.addEventListener('input',()=>{const target=scope==='bg'?project.bg:selected();if(!target||target.locked||control.value==='')return;const value=Number(control.value);if(!Number.isFinite(value))return;const n=clamp(value,min,max)/multiplier;target[prop]=n;
        if(scope==='layer'&&target.type==='image'&&target.keepRatio&&(prop==='width'||prop==='height')){if(prop==='width')target.height=clamp(target.width/target.ratio,20,8000);else target.width=clamp(target.height*target.ratio,20,8000);}
        (control===number?range:number).value=value;render();});
      control.addEventListener('change',()=>{const target=scope==='bg'?project.bg:selected();if(!target||target.locked)return;const n=Number(control.value);target[prop]=clamp(Number.isFinite(n)&&control.value!==''?n:target[prop]*multiplier,min,max)/multiplier;remember();syncFields();render();});
    }
  }
}
makeNumbers('textNumbers',[['size','Font size (px)',8,900],['lineHeight','Line spacing',.7,2.5,.05],['spacing','Letter spacing (px)',-10,50,.5]]);
makeNumbers('effectsNumbers',[['strokeWidth','Text outline (px)',0,30],['shadow','Shadow softness (px)',0,80],['shadowX','Shadow X (px)',-80,80],['shadowY','Shadow Y (px)',-80,80]]);
makeNumbers('shapeNumbers',[['borderWidth','Border (px)',0,30],['radius','Corner roundness (px)',0,600]]);
makeNumbers('geometryNumbers',[['opacity','Opacity (%)',0,100,1,100],['width','Width (px)',20,8000],['height','Height (px)',20,8000]]);
makeNumbers('photoNumbers',[['scale','Photo zoom (%)',25,400,1,100],['panX','Pan X (px)',-3000,3000],['panY','Pan Y (px)',-3000,3000],['brightness','Brightness (%)',0,200],['contrast','Contrast (%)',0,200],['saturation','Saturation (%)',0,200],['blur','Blur (px)',0,30],['vignette','Vignette (%)',0,100]],'bg');
function syncFields(){const l=selected();$('noSelection').hidden=Boolean(l);$('layerFields').hidden=!l;$('layerFields').disabled=!l||l.locked;$('selectedType').textContent=l?l.type:'';
  if(l){$('textFields').hidden=l.type!=='text';$('shapeFields').hidden=l.type!=='shape';$('imageFields').hidden=l.type!=='image';document.querySelector('[data-control=height]').hidden=l.type==='text';
    for(const el of document.querySelectorAll('[data-prop]')){if(!(el.dataset.prop in l))continue;if(el.type==='checkbox')el.checked=l[el.dataset.prop];else el.value=l[el.dataset.prop];}
    for(const el of document.querySelectorAll('[data-scope=layer]')){const prop=el.dataset.number||el.dataset.range;if(prop in l)el.value=Math.round(l[prop]*Number(el.dataset.multiplier)*100)/100;}
  }
  for(const el of document.querySelectorAll('[data-scope=bg]')){const prop=el.dataset.number||el.dataset.range;el.value=Math.round(project.bg[prop]*Number(el.dataset.multiplier)*100)/100;el.disabled=!project.photo;}
  $('photoName').textContent=assets[project.photo]?.name||'No photo imported';$('aspect').value=project.aspect;$('snap').checked=project.snap;$('gridSize').value=project.gridSize;$('canvasColor').value=project.color;$('projectName').value=project.name;
}
function layerAction(l,act){const i=project.layers.indexOf(l);
  if(act==='select'){selectedId=l.id;$('panPhoto').checked=false;view.clean=false;sync();return;}
  if(act==='up'&&i<project.layers.length-1)[project.layers[i],project.layers[i+1]]=[project.layers[i+1],project.layers[i]];
  if(act==='down'&&i>0)[project.layers[i],project.layers[i-1]]=[project.layers[i-1],project.layers[i]];
  if(act==='lock')l.locked=!l.locked;if(act==='visible')l.visible=!l.visible;
  remember();sync();
}
function syncLayers(){$('layers').replaceChildren();$('layerCount').textContent=project.layers.length;
  for(const l of [...project.layers].reverse()){
    const row=document.createElement('div');row.className='layer-row'+(l.id===selectedId?' selected':'')+(!l.visible?' muted':'');row.dataset.id=l.id;
    const button=document.createElement('button');button.className='layer-select';button.setAttribute('aria-pressed',String(l.id===selectedId));button.setAttribute('aria-label',`Select ${l.name}`);
    const badge=document.createElement('small');badge.textContent=l.type==='text'?'TXT':l.type==='image'?'IMG':'BOX';const name=document.createElement('span');name.textContent=l.type==='text'?(l.text.replace(/\n/g,' ')||l.name):l.name;button.append(badge,name);button.addEventListener('click',()=>layerAction(l,'select'));
    const actions=document.createElement('div');actions.className='layer-actions';
    for(const [act,glyph,label] of [['up','↑','Move forward'],['down','↓','Move backward'],['lock',l.locked?'◆':'◇',l.locked?'Unlock layer':'Lock layer'],['visible',l.visible?'●':'○',l.visible?'Hide layer':'Show layer']]){const b=document.createElement('button');b.textContent=glyph;b.title=label;b.setAttribute('aria-label',`${label}: ${l.name}`);b.dataset.act=act;if(act==='lock'||act==='visible')b.setAttribute('aria-pressed',String(act==='lock'?l.locked:l.visible));if(act==='up')b.disabled=l===project.layers.at(-1);if(act==='down')b.disabled=l===project.layers[0];b.addEventListener('click',()=>layerAction(l,act));actions.append(b);}
    row.append(button,actions);$('layers').append(row);
  }
}
function sync(){selectedOrTop();syncLayers();syncFields();syncHistory();$('editView').classList.toggle('active',!view.clean);$('cleanView').classList.toggle('active',view.clean);$('duplicate').disabled=!selected()||project.layers.length>=100;$('delete').disabled=!selected()||selected().locked;render();}
function add(type){if(project.layers.length>=100){status('This project already has 100 layers.',true);return;}const l=newLayer(type,project);project.layers.push(l);selectedId=l.id;view.clean=false;remember();sync();status(type==='text'?'Text added. Edit the words, font, size and color below.':'Shape added. Set its color and opacity below.');}
$('addText').onclick=()=>add('text');$('addShape').onclick=()=>add('shape');
$('undo').onclick=()=>restoreHistory('undo');$('redo').onclick=()=>restoreHistory('redo');
$('duplicate').onclick=()=>{const l=selected();if(!l||project.layers.length>=100)return;const copy={...structuredClone(l),id:uid(),name:(l.name+' copy').slice(0,100),x:clamp(l.x+30,-10000,10000),y:clamp(l.y+30,-10000,10000),locked:false};project.layers.splice(project.layers.indexOf(l)+1,0,copy);selectedId=copy.id;remember();sync();};
$('delete').onclick=()=>{const l=selected();if(!l||l.locked)return;project.layers=project.layers.filter(x=>x.id!==l.id);selectedId=null;remember();sync();};
for(const el of document.querySelectorAll('[data-prop]')){
  el.addEventListener('input',()=>{const l=selected();if(!l||l.locked)return;const prop=el.dataset.prop;
    if(el.type==='number'){if(el.value===''||!Number.isFinite(Number(el.value)))return;l[prop]=clamp(Number(el.value),-10000,10000);}else l[prop]=el.type==='checkbox'?el.checked:el.value;
    render();});
  el.addEventListener('change',()=>{remember();syncLayers();syncFields();render();});
}
$('aspect').onchange=()=>{changeAspect(project,$('aspect').value);remember();sync();fit();};
$('snap').onchange=()=>{project.snap=$('snap').checked;remember();status(project.snap?'Grid snapping on. Switch it off for free placement.':'Free placement on. Numeric positions and nudges stay exact.');};
$('grid').onchange=()=>{view.grid=$('grid').checked;render();};$('safe').onchange=()=>{view.safe=$('safe').checked;render();};
$('gridSize').onchange=()=>{project.gridSize=clamp(Number($('gridSize').value)||60,5,240);remember();syncFields();render();};
$('canvasColor').oninput=()=>{project.color=$('canvasColor').value;render();};$('canvasColor').onchange=remember;
$('projectName').oninput=()=>{project.name=$('projectName').value;};$('projectName').onchange=remember;
$('resetPhoto').onclick=()=>{project.bg=freshProject().bg;remember();syncFields();render();};
$('panPhoto').onchange=()=>{if(!project.photo){$('panPhoto').checked=false;status('Import a photo before reframing it.',true);}else status('Drag the photo on the preview. Turn this off to move layers.');render();};
for(const b of document.querySelectorAll('[data-align]'))b.onclick=()=>{const l=selected();if(!l||l.locked)return;const [w,h]=FORMATS[project.aspect],r=bounds(ctx,l),margin=Math.min(w,h)*.05;
  const positions={left:()=>l.x=margin+r.width/2,center:()=>l.x=w/2,right:()=>l.x=w-margin-r.width/2,top:()=>l.y=margin+r.height/2,middle:()=>l.y=h/2,bottom:()=>l.y=h-margin-r.height/2};positions[b.dataset.align]();remember();syncFields();render();};
function nudge(dx,dy){const l=selected();if(!l||l.locked)return;l.x=clamp(l.x+dx,-10000,10000);l.y=clamp(l.y+dy,-10000,10000);remember();syncFields();render();}
for(const b of document.querySelectorAll('[data-nudge]'))b.onclick=()=>{const [x,y]=b.dataset.nudge.split(',').map(Number),step=Number($('nudgeStep').value);nudge(x*step,y*step);};
function setView(clean){view.clean=clean;sync();}
$('cleanView').onclick=()=>setView(true);$('editView').onclick=()=>setView(false);$('fitView').onclick=fit;
$('focusBtn').onclick=()=>{const expanded=document.body.classList.toggle('viewing');$('focusBtn').textContent=expanded?'Return to editor':'Expand view';$('focusBtn').setAttribute('aria-pressed',String(expanded));if(expanded)setView(true);fit();};
function point(e){const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)*canvas.width/r.width,y:(e.clientY-r.top)*canvas.height/r.height};}
canvas.addEventListener('pointerdown',e=>{if(e.button!==0||view.clean)return;const pt=point(e);let l=selected(),mode='move';
  if($('panPhoto').checked&&project.photo){mode='photo';l=null;}
  else if(l?.visible&&!l.locked){const b=bounds(ctx,l);if(Math.hypot(pt.x-b.left-b.width,pt.y-b.top-b.height)<22/scale())mode='resize';}
  if(mode==='move'){l=[...project.layers].reverse().find(l=>{if(!l.visible||l.locked||l.opacity===0)return false;const b=bounds(ctx,l);return pt.x>=b.left&&pt.x<=b.left+b.width&&pt.y>=b.top&&pt.y<=b.top+b.height;});if(!l){selectedId=null;syncFields();syncLayers();render();return;}selectedId=l.id;}
  drag={pointerId:e.pointerId,mode,pt,start:l?structuredClone(l):{...project.bg},id:l?.id};canvas.setPointerCapture(e.pointerId);e.preventDefault();syncFields();syncLayers();render();
});
canvas.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.pointerId)return;const pt=point(e),dx=pt.x-drag.pt.x,dy=pt.y-drag.pt.y;
  if(drag.mode==='photo'){project.bg.panX=clamp(drag.start.panX+dx,-3000,3000);project.bg.panY=clamp(drag.start.panY+dy,-3000,3000);render();return;}
  const l=project.layers.find(l=>l.id===drag.id);if(!l)return;
  if(drag.mode==='resize'){
    l.width=clamp(drag.start.width+dx*2,20,8000);
    if(l.type==='text'){l.size=clamp(drag.start.size*l.width/drag.start.width,8,900);}
    else if(l.type==='image'&&l.keepRatio){l.height=clamp(l.width/l.ratio,20,8000);}
    else l.height=clamp(drag.start.height+dy*2,20,8000);
  }else{let x=drag.start.x+dx,y=drag.start.y+dy;if(project.snap&&!e.altKey){x=Math.round(x/project.gridSize)*project.gridSize;y=Math.round(y/project.gridSize)*project.gridSize;}l.x=clamp(x,-10000,10000);l.y=clamp(y,-10000,10000);}
  render();
});
function finishDrag(e){if(!drag||e.pointerId!==drag.pointerId)return;drag=null;remember();syncFields();render();}
canvas.addEventListener('pointerup',finishDrag);canvas.addEventListener('pointercancel',finishDrag);canvas.addEventListener('lostpointercapture',finishDrag);
window.addEventListener('keydown',e=>{if(['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))return;
  if(e.key==='Escape'&&document.body.classList.contains('viewing')){$('focusBtn').click();return;}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();restoreHistory(e.shiftKey?'redo':'undo');return;}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();$('saveProject').click();return;}
  if(e.key==='Delete'||e.key==='Backspace'){if(selected()){e.preventDefault();$('delete').click();}return;}
  const moves={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};if(moves[e.key]&&selected()&&!view.clean){e.preventDefault();const [dx,dy]=moves[e.key],step=e.shiftKey?10:1;nudge(dx*step,dy*step);}
});
function readFile(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('Could not read this file.'));r.readAsDataURL(file);});}
function decode(src){return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>{if(img.width*img.height>80000000||!img.width||!img.height)reject(Error('Choose an image smaller than 80 megapixels.'));else resolve(img);};img.onerror=()=>reject(Error('This image could not be opened. Try PNG, JPG or WebP.'));img.src=src;});}
async function digest(file){const data=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());return [...new Uint8Array(data)].map(b=>b.toString(16).padStart(2,'0')).join('');}
async function importImage(file,asGraphic=false){if(!file)return;const generation=revision;
  try{if(!/^image\/(png|jpeg|webp|gif|avif)$/.test(file.type))throw Error('Use a PNG, JPG, WebP, GIF or AVIF image.');if(file.size>30*1024*1024)throw Error('Choose an image smaller than 30 MB.');
    status('Opening image…');const src=await readFile(file),img=await decode(src),hash=await digest(file);if(generation!==revision){status('The project changed while the image opened. Choose the image again.',true);return;}
    if(asGraphic&&project.layers.length>=100)throw Error('This project already has 100 layers.');const id=uid();assets[id]={name:file.name.slice(0,255),src,sha256:hash};images.set(id,img);
    if(asGraphic){const l=newLayer('image',project),[w,h]=FORMATS[project.aspect],size=Math.min(w,h)*.4,ratio=img.width/img.height;l.asset=id;l.name=file.name.replace(/\.[^.]+$/,'').slice(0,100);l.ratio=ratio;l.width=ratio>=1?size:size*ratio;l.height=ratio>=1?size/ratio:size;l.y=h*.3;project.layers.push(l);selectedId=l.id;}
    else{project.photo=id;project.bg=freshProject().bg;}
    view.clean=false;remember();sync();status(asGraphic?'Graphic added. Drag it, resize it, or set its opacity.':'Photo imported. Add text or graphics; open Photo framing to reframe.');
  }catch(e){status(e.message,true);}
}
for(const [id,graphic] of [['photoFile',false],['graphicFile',true]])$(id).onchange=e=>{importImage(e.target.files[0],graphic);e.target.value='';};
$('emptyImport').onclick=()=>$('photoFile').click();
let dragCount=0;const stage=$('stage');stage.addEventListener('dragenter',e=>{e.preventDefault();dragCount++;$('dropHint').hidden=false;$('dropHint').textContent=project.photo?'Drop as graphic · Shift to replace photo':'Drop a photo here';});stage.addEventListener('dragover',e=>e.preventDefault());stage.addEventListener('dragleave',e=>{e.preventDefault();if(--dragCount<=0){dragCount=0;$('dropHint').hidden=true;}});stage.addEventListener('drop',e=>{e.preventDefault();dragCount=0;$('dropHint').hidden=true;importImage(e.dataTransfer?.files?.[0],Boolean(project.photo)&&!e.shiftKey);});
window.addEventListener('paste',e=>{if(['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))return;const item=[...(e.clipboardData?.items||[])].find(i=>i.type.startsWith('image/'));if(item){e.preventDefault();importImage(item.getAsFile(),Boolean(project.photo));}});
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
const basename=()=>project.name.trim().replace(/[^a-z0-9_-]+/gi,'_').slice(0,90)||'Thumbnail';
function outputCanvas(){const out=document.createElement('canvas');[out.width,out.height]=FORMATS[project.aspect];drawProject(out.getContext('2d'),project,images);return out;}
async function loadFonts(){await Promise.all(FONTS.slice(0,3).map(f=>document.fonts.load(`${f==='Barlow Condensed'?'italic 900':'400'} 100px "${f}"`)));await document.fonts.ready;}
async function exportImage(type){try{await loadFonts();const out=outputCanvas(),blob=await new Promise(resolve=>out.toBlob(resolve,type,type==='image/jpeg'?.95:undefined));if(!blob)throw Error('The image could not be exported.');download(blob,basename()+'.'+(type==='image/png'?'png':'jpg'));status(`Exported ${out.width} × ${out.height} ${type==='image/png'?'PNG':'JPG'}.`);}catch(e){status(e.message,true);}}
$('exportPng').onclick=()=>exportImage('image/png');$('exportJpg').onclick=()=>exportImage('image/jpeg');
$('saveProject').onclick=()=>{try{validateProject(pack());download(new Blob([JSON.stringify(pack())],{type:'application/json'}),basename()+'.thumbnail.json');status('Project exported with the original images and editable layers.');}catch(e){status(e.message,true);}};
async function openProject(data){const generation=revision,{project:p,assets:a}=validateProject(data),decoded=new Map();await Promise.all(Object.entries(a).map(async([id,asset])=>decoded.set(id,await decode(asset.src))));await loadFonts();if(generation!==revision)throw Error('The project changed while the file opened. Open it again.');if(db)await dbPut('archive-'+Date.now(),{data:pack(),selectedId,at:new Date().toISOString()});project=p;assets={...assets,...a};for(const [k,v] of decoded)images.set(k,v);selectedId=p.layers.at(-1)?.id||null;$('panPhoto').checked=false;remember();sync();fit();}
$('projectFile').onchange=async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;try{if(file.size>150*1024*1024)throw Error('This project is too large to open.');await openProject(JSON.parse(await file.text()));status('Project opened. Its image assets and editable layers are restored.');}catch(e){status(e.message||'Could not open this project.',true);}};
$('newProject').onclick=async()=>{try{if(db)await dbPut('archive-'+Date.now(),{data:pack(),selectedId,at:new Date().toISOString()});project=freshProject();selectedId=null;$('panPhoto').checked=false;remember();sync();fit();status('Blank project ready. Undo restores the previous edit.');}catch{status('Could not preserve the current recovery. Save project before starting again.',true);}};
$('reviewBtn').onclick=async()=>{try{await loadFonts();const out=outputCanvas();$('reviewFull').src=out.toDataURL('image/png');$('cropPreviews').replaceChildren();
    for(const [label,aspect] of [['Small thumbnail',out.width/out.height],['Square center crop',1],['4:5 center crop',.8]]){const figure=document.createElement('figure'),c=document.createElement('canvas'),caption=document.createElement('figcaption');c.width=320;c.height=Math.round(320/aspect);let sw=out.width,sh=out.height;if(sw/sh>aspect)sw=sh*aspect;else sh=sw/aspect;c.getContext('2d').drawImage(out,(out.width-sw)/2,(out.height-sh)/2,sw,sh,0,0,c.width,c.height);c.setAttribute('aria-label',label);caption.textContent=label;figure.append(c,caption);$('cropPreviews').append(figure);}
    $('reviewDialog').showModal();
  }catch(e){status(e.message,true);}};
$('closeReview').onclick=()=>$('reviewDialog').close();
new ResizeObserver(fit).observe($('stage'));window.addEventListener('resize',fit);
async function start(){try{await loadFonts();}catch{status('Some headline fonts could not load. Check the connection before exporting.',true);}
  try{db=await openDB();const saved=await dbGet('current');if(saved){const p=validateProject(saved.data),decoded=await Promise.all(Object.entries(p.assets).map(async([k,a])=>[k,await decode(a.src)]));project=p.project;assets=p.assets;images=new Map(decoded);selectedId=saved.selectedId;status('Recovered your last edit from this browser.');}}
  catch{$('recoveryStatus').textContent='Browser recovery is unavailable. Save project to keep a portable copy.';}
  remember();sync();fit();document.body.dataset.ready='true';}
start();
