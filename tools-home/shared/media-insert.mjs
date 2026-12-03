// Same-browser transfer into the existing composition editor. This is staging,
// never a cloud-save receipt. Sources and specialist recipes remain separate.
const SCHEMA='GS-MediaInsert-1',DB='gs-media-insert-v1',STORE='handoffs';
const ID=/^[a-zA-Z0-9_-]{16,100}$/;
const text=(v,max)=>typeof v==='string'?v.slice(0,max):'';
const PRIVATE_KEY=/^(?:__proto__|constructor|prototype|key|secret|password|authorization|credential|credentials|api[_-]?key|.*[_-]?token|.*playback.*|url|src)$/i;
function recipe(value){const json=JSON.stringify(value);if(json===undefined)return undefined;if(json.length>1024*1024)throw Error('The specialist checkpoint is too large. Save its project first.');return JSON.parse(json,(key,v)=>PRIVATE_KEY.test(key)?undefined:v);}
const hash=async blob=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))].map(n=>n.toString(16).padStart(2,'0')).join('');
function database(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE,{keyPath:'id'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(Error('Media staging is unavailable. Keep the original editor open.'));});}
async function entry(id,value){if(!ID.test(id))throw Error('Invalid media insertion reference.');const db=await database();try{return await new Promise((resolve,reject)=>{const tx=db.transaction(STORE,value?'readwrite':'readonly'),store=tx.objectStore(STORE),r=value?store.put(value):store.get(id);let result;r.onsuccess=()=>result=r.result;tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error||Error('Media staging failed.'));tx.onabort=()=>reject(tx.error||Error('Media staging was interrupted.'));});}finally{db.close();}}
export function mediaInsertOrigin(value={}){const o=value.origin||{};const origin={tool:text(o.tool,80),toolId:text(o.toolId,80),release:text(o.release,40),sourceName:text(o.sourceName||value.name,200),sourceKind:o.sourceKind==='rendered'?'rendered':'original'};for(const key of ['projectId','note'])if(typeof o[key]==='string')origin[key]=text(o[key],key==='note'?500:160);if(/^[a-f0-9]{64}$/.test(o.sourceSha256||''))origin.sourceSha256=o.sourceSha256;return origin;}
export function validateMediaInsert(value,{blob=true}={}){
 if(value?.schema!==SCHEMA||!ID.test(value.id||''))throw Error('Unsupported media insertion.');
 if(!value.name||value.name.length>200||!Number.isSafeInteger(value.size)||value.size<=0||!/^[a-f0-9]{64}$/.test(value.sha256||''))throw Error('Incomplete media insertion identity.');
 if(!Number.isFinite(value.seconds)||value.seconds<0||!Number.isFinite(value.fps)||value.fps<=0||value.fps>1000||!Number.isInteger(value.frame)||value.frame<0)throw Error('Invalid media insertion position.');
 if(blob&&(!(value.blob instanceof Blob)||value.blob.size!==value.size))throw Error('The staged media bytes are missing. Keep the source editor open.');
 if(value.checkpoint!==undefined&&JSON.stringify(value.checkpoint).length>1024*1024)throw Error('The specialist checkpoint is too large. Save its project first.');
 return value;
}
export async function stageMediaInsert(source){
 if(!(source?.blob instanceof Blob)||!source.blob.size)throw Error('Load a source or prepare a render first.');
 const fps=Number(source.fps)||25,seconds=Math.max(0,Number(source.seconds)||0),sha256=await hash(source.blob);
 if(source.sha256&&source.sha256!==sha256)throw Error('The source changed. Reload it before inserting media.');
 const checkpoint=source.checkpoint===undefined?undefined:recipe(source.checkpoint);
 const value={schema:SCHEMA,id:'media-insert-'+crypto.randomUUID(),createdAt:new Date().toISOString(),blob:source.blob,name:text(source.name||source.blob.name||'Source.mp4',200),mime:source.blob.type||source.mime||'application/octet-stream',size:source.blob.size,sha256,seconds,frame:Number.isInteger(source.frame)?source.frame:Math.round(seconds*fps),fps,origin:mediaInsertOrigin(source),...(checkpoint===undefined?{}:{checkpoint})};
 validateMediaInsert(value);await entry(value.id,value);const saved=await readMediaInsert(value.id);if(saved.sha256!==sha256)throw Error('Media staging readback failed.');return value;
}
export async function readMediaInsert(id){const value=validateMediaInsert(await entry(id));if(await hash(value.blob)!==value.sha256)throw Error('Staged source checksum failed. The original editor is unchanged.');return value;}
export async function acknowledgeMediaInsert(id,receiving={}){const value=await readMediaInsert(id);value.received={at:new Date().toISOString(),toolId:text(receiving.toolId,80),release:text(receiving.release,40)};await entry(id,value);return value.received;}
export const ackMediaInsert=acknowledgeMediaInsert;
export function validateMediaInsertOrigin(record){
 if(!ID.test(record?.id||'')||typeof record.createdAt!=='string'||record.createdAt.length>40||!Number.isFinite(Date.parse(record.createdAt))||!/^[a-f0-9]{64}$/.test(record.sha256||''))throw Error('Invalid media insertion provenance.');
 if(!Number.isFinite(record.seconds)||record.seconds<0||!Number.isSafeInteger(record.frame)||record.frame<0||!Number.isFinite(record.fps)||record.fps<=0||record.fps>1000)throw Error('Invalid media insertion position.');
 return {id:record.id,createdAt:record.createdAt,origin:mediaInsertOrigin(record),sha256:record.sha256,seconds:record.seconds,frame:record.frame,fps:record.fps,...(record.checkpoint===undefined?{}:{checkpoint:recipe(record.checkpoint)})};
}
export function sanitizeMediaInsertOrigin(record){validateMediaInsert(record);return validateMediaInsertOrigin(record);}
export function mediaInsertURL(id){if(!ID.test(id))throw Error('Invalid media insertion reference.');const url=new URL('../tools/caplock/',import.meta.url);url.searchParams.set('mediaInsert',id);return url.href;}

// getChoices is evaluated at the click, after pause. A render can be offered only
// when the native tool still considers it current. Never flatten by implication.
export function mountMediaInsert({host,getChoices,pause=()=>{},status=()=>{},label='Insert media'}){
 if(!host)return null;
 const button=document.createElement('button');button.type='button';button.className='gs-insert-media';button.textContent=label;button.title='Insert an image, video or sound on the shared composition timeline';button.setAttribute('aria-label','Insert image, video or sound');host.append(button);
 const dialog=document.createElement('dialog');dialog.className='gs-media-insert-dialog';dialog.setAttribute('aria-label','Insert media');
 const title=document.createElement('h2');title.textContent='Insert image, video or sound';const info=document.createElement('p');info.textContent='Continue on the shared composition timeline. This editor and its original files stay open.';
 const choices=document.createElement('div'),message=document.createElement('p');message.setAttribute('role','status');const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancel';cancel.onclick=()=>dialog.close();dialog.append(title,info,choices,message,cancel);document.body.append(dialog);
 const style=document.createElement('style');style.textContent='.gs-media-insert-dialog{box-sizing:border-box;width:min(94vw,420px);max-height:90dvh;overflow:auto;border:1px solid #687b91;border-radius:10px;padding:14px;background:#132131;color:#eef5ff;font:14px/1.4 system-ui}.gs-media-insert-dialog h2{font:600 18px system-ui;margin:0 0 8px}.gs-media-insert-dialog button{display:block;width:100%;min-height:36px;margin:8px 0;padding:7px;border:1px solid #647a91;border-radius:7px;background:#28445f;color:#fff;font:600 14px system-ui}.gs-media-insert-dialog small{display:block;font:12px/1.4 system-ui;color:#c3d3e4}.gs-media-insert-dialog::backdrop{background:#0009}';document.head.append(style);
 button.onclick=async()=>{try{await pause();const options=await getChoices();if(!options?.length)throw Error('Load a source first.');choices.replaceChildren();message.textContent='';for(const choice of options){const pick=document.createElement('button'),hint=document.createElement('small');pick.type='button';pick.textContent=choice.label;pick.disabled=choice.disabled===true;hint.textContent=choice.description||'';choices.append(pick,hint);pick.onclick=async()=>{const tab=window.open('about:blank','_blank');const disabled=new Map([...dialog.querySelectorAll('button')].map(b=>[b,b.disabled]));for(const b of disabled.keys())b.disabled=true;message.textContent='Preparing the source and edit checkpoint…';try{const source=typeof choice.source==='function'?await choice.source():choice.source,value=await stageMediaInsert(source),url=mediaInsertURL(value.id);if(tab){tab.location.href=url;tab.opener=null;dialog.close();status('Composition opened at '+value.seconds.toFixed(3)+'s. Original editor and recipe retained.');}else{message.textContent='Source ready. Open the composition timeline:';const link=document.createElement('a');link.href=url;link.target='_blank';link.rel='noopener';link.textContent='Open Insert media';message.append(' ',link);}}catch(e){try{tab?.close();}catch{}message.textContent=e.message;status(e.message);}finally{for(const [b,state] of disabled)b.disabled=state;}};}dialog.showModal();}catch(e){status(e.message);}};
 return {button,dialog};
}
