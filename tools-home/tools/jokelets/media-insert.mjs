// Composition handoffs preserve a selected source; library and wizard choices
// are checkpoints, never proof that a source has been mixed or rendered.
export const ASSEMBLY_ID='GS-TOOL-JOKELET-ASSEMBLY';
export const FACTORY_ID='GS-TOOL-FACTORY';
export const INSERT_RELEASE='R1';
const str=(value,max=200)=>typeof value==='string'?value.slice(0,max):'';
const finite=value=>Number.isFinite(value)?value:null;
const digest=value=>/^[a-f0-9]{64}$/.test(value||'')?value:undefined;
export function assetCheckpoint(item){
 if(!item?.id)throw Error('Choose a media asset first.');
 return {id:str(item.id),name:str(item.title||item.originalName),version:str(item.version,60),
  kind:str(item.kind||item.role||(item.audio?'audio':item.image?'image':'video'),60),
  duration:finite(item.duration),fps:finite(item.fps),status:str(item.status,60),
  ...(digest(item.sha256)?{sha256:item.sha256}:{})};
}
export function assemblyCheckpoint(state,sequence,{chapter=-1,seconds=0}={}){
 let at=0;
 return {schema:'GS-Assembly-Insert-1',name:str(state?.name),chapter,seconds,
  selectedIds:(state?.selected||[]).map(id=>str(id)),
  sequence:sequence.map(item=>{const start=at;at+=Math.max(0,Number(item.duration)||0);return {...assetCheckpoint(item),timelineStartSeconds:start,timelineEndSeconds:at};}),
  rendered:false};
}
export function wizardCheckpoint(factory={}){
 const result={schema:'GS-Wizard-Insert-1',stage:finite(factory.stage),name:str(factory.title),rendered:false};
 for(const key of ['audio','performance','reaction'])result[key]=str(factory[key]);
 for(const key of ['performanceIn','performanceOut','reactionIn','reactionOut'])result[key]=finite(factory[key]);
 result.keepReactionAudio=!!factory.keepReactionAudio;
 return result;
}
const extension=mime=>({'video/mp4':'mp4','video/webm':'webm','video/quicktime':'mov','audio/mpeg':'mp3','audio/mp4':'m4a','audio/wav':'wav','audio/x-wav':'wav','audio/ogg':'ogg','audio/webm':'webm','audio/aac':'aac','image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif'})[mime?.split(';')[0]];
export function assetFilename(item,blob){
 const path=str(item.src,1000).split('?')[0],base=path.split('/').pop();
 if(path.startsWith('media/')&&/\.[a-z0-9]{2,5}$/i.test(base||''))return base;
 const known=extension(blob?.type)||extension(item.mimeType),original=str(item.originalName);
 if(original&&(!known||original.toLowerCase().endsWith('.'+known)))return original;
 const title=str(item.title||'GS asset').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').replace(/\.(mp4|webm|mov|mp3|m4a|wav|aac|ogg|jpe?g|png|webp|gif)$/i,'');
 return (title||'GS asset')+'.'+(known||(item.audio?'wav':item.image?'png':'mp4'));
}
export function assetInsertChoice(item,{origin,checkpoint,seconds=0,resolve=src=>src,readBlob,baseURL=globalThis.location?.href}={}){
 const snapshot=assetCheckpoint(item),captured=structuredClone(item),source=resolve(item.src),url=source?new URL(source,baseURL).href:null;
 const fps=Number(item.fps)>0?Number(item.fps):25,capturedSeconds=Math.max(0,Number(seconds)||0);
 const savedCheckpoint=structuredClone(checkpoint),knownHash=digest(item.sha256);
 return {label:'Source · '+snapshot.name,description:'Exact selected asset. Assembly and wizard edits remain in their separate recipe.',disabled:!url,
  source:async()=>{
   if(!url)throw Error('This source is missing on this device. Restore its original or project backup.');
   const blob=await readBlob(url);
   if(!(blob instanceof Blob)||!blob.size)throw Error('The selected source could not be read.');
   const name=assetFilename(captured,blob);
   return {blob,name,seconds:capturedSeconds,frame:Math.round(capturedSeconds*fps),fps,
    ...(knownHash?{sha256:knownHash}:{}),origin:{...origin,sourceName:name,sourceKind:'original',note:'Selected library source; native assembly and wizard edits are preserved separately.'},
    checkpoint:{...savedCheckpoint,selectedAsset:snapshot}};
  }};
}
export function renderedInsertChoice(blob,{name,origin,checkpoint,seconds=0,fps=25}={}){
 if(!(blob instanceof Blob)||!blob.size)return null;
 const saved=structuredClone(checkpoint),capturedSeconds=Math.max(0,Number(seconds)||0);
 return {label:'Completed render · '+name,description:'Actual current rendered file. Its recipe and original assets stay in this editor.',
  source:{blob,name,seconds:capturedSeconds,frame:Math.round(capturedSeconds*fps),fps,
   origin:{...origin,sourceName:name,sourceKind:'rendered',note:'Actual in-memory current render; playback and final release review remain separate.'},
   checkpoint:{...saved,rendered:true}}};
}
