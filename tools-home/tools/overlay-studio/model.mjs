export const IDENTITY={name:'Overlay Studio',toolId:'GS-TOOL-OVERLAY-STUDIO',release:'R2'};
export const FPS=25,MAX_ITEMS=20,RECIPE_SCHEMA='GS-Overlay-Studio-2';
export const DEFAULTS=Object.freeze({
 titleText:'5 LIFE LESSONS FROM DAD',titleAccentLastWord:true,titleEnabled:true,listEnabled:true,
 titleInAnim:'instant',titleInDur:0.45,titleSize:88,
 items:['KEEP YOUR [WORD]',"CRUELTY ISN'T [STRENGTH]",'ASK FOR [HELP]','OWN YOUR [MISTAKES]','MY LOVE IS [UNCONDITIONAL]'],
 itemCount:5,timingMode:'stagger',cueFrames:[4,18,31,45,59],revealFrames:[10,10,10,10,10],
 itemStagger:0.55,itemAnimDur:0.38,holdDuration:1.8,exitDuration:0.5,groupExitAnim:'slideDownFade',
 posX:130,posY:920,blockScale:1,overlayLocked:true,bedLocked:true,snapToGrid:true,gridSize:20,
 bedX:540,bedY:960,bedScale:1,bedSource:null,
 shadowEnabled:true,shadowOpacity:88,shadowBlur:8,shadowX:3,shadowY:4,
 previewBgMode:'checker',exportBgMode:'transparent'
});
const ranges={titleInDur:[0.2,1.2],titleSize:[44,132],itemStagger:[0.04,10],itemAnimDur:[0.04,5],holdDuration:[0.04,3600],exitDuration:[0.04,10],posX:[-2160,2160],posY:[-1920,3840],blockScale:[0.1,3],gridSize:[5,100],bedX:[-2160,3240],bedY:[-3840,5760],bedScale:[0.1,10],shadowOpacity:[0,100],shadowBlur:[0,100],shadowX:[-100,100],shadowY:[-100,100]};
const enums={titleInAnim:['instant','slideUp','wipeRight','popScale','fade'],groupExitAnim:['slideDownFade','slideLeftFade','scaleDownFade','fadeOnly'],previewBgMode:['checker','reference','dark'],exportBgMode:['transparent','greenscreen','bluescreen'],timingMode:['stagger','manual']};
const booleans=['titleAccentLastWord','titleEnabled','listEnabled','overlayLocked','bedLocked','snapToGrid','shadowEnabled'];
export function validateSettings(value){
 if(!value||typeof value!=='object')throw Error('Recipe settings are missing.');const out={};
 if(typeof value.titleText!=='string'||value.titleText.length>100||(value.titleEnabled&&!value.titleText.trim()))throw Error('Use a title of 1–100 characters when the title is enabled.');out.titleText=value.titleText;
 for(const k of booleans){if(typeof value[k]!=='boolean')throw Error('Invalid '+k+'.');out[k]=value[k];}
 if(!Array.isArray(value.items)||!value.items.length||value.items.length>MAX_ITEMS||value.items.some(v=>typeof v!=='string'||v.length>120))throw Error('Use 1–20 list items of up to 120 characters.');
 if(!Number.isInteger(value.itemCount)||value.itemCount<1||value.itemCount>value.items.length)throw Error('Invalid visible list length.');
 if(value.listEnabled&&value.items.slice(0,value.itemCount).some(v=>!v.trim()))throw Error('Fill each enabled list item.');out.items=[...value.items];out.itemCount=value.itemCount;
 for(const k of ['cueFrames','revealFrames']){if(!Array.isArray(value[k])||value[k].length!==value.items.length||value[k].some(n=>!Number.isInteger(n)||n<(k==='cueFrames'?0:1)||n>(k==='cueFrames'?90000:250)))throw Error('Invalid '+k+'.');out[k]=[...value[k]];}
 for(const [k,[min,max]] of Object.entries(ranges)){if(typeof value[k]!=='number'||!Number.isFinite(value[k])||value[k]<min||value[k]>max)throw Error('Invalid '+k+'.');out[k]=value[k];}
 for(const [k,choices] of Object.entries(enums)){if(!choices.includes(value[k]))throw Error('Invalid '+k+'.');out[k]=value[k];}
 const source=value.bedSource;
 if(source!==null&&(!source||typeof source.name!=='string'||source.name.length>300||!Number.isSafeInteger(source.size)||source.size<0||!Number.isFinite(source.lastModified)||!Number.isFinite(source.duration)||source.duration<=0||!Number.isFinite(source.width)||source.width<=0||!Number.isFinite(source.height)||source.height<=0))throw Error('Invalid bed source reference.');
 out.bedSource=source?Object.fromEntries(['name','size','lastModified','duration','width','height'].map(k=>[k,source[k]])):null;return out;
}
export const freshSettings=()=>validateSettings(structuredClone(DEFAULTS));
export function getTimelineMetrics(s){
 const titleStart=0,titleEnd=s.titleEnabled?(s.titleInAnim==='instant'?0:s.titleInDur):0,listStart=Math.max(0.15,titleEnd*0.72);
 const cues=Array.from({length:s.listEnabled?s.itemCount:0},(_,i)=>s.timingMode==='manual'?s.cueFrames[i]/FPS:listStart+i*s.itemStagger),reveals=cues.map((_,i)=>s.timingMode==='manual'?s.revealFrames[i]/FPS:s.itemAnimDur);
 const listCompleteTime=Math.max(titleEnd,...cues.map((v,i)=>v+reveals[i])),exitStartTime=listCompleteTime+s.holdDuration,animationEnd=exitStartTime+s.exitDuration,frameCount=Math.ceil(animationEnd*FPS)+3;
 return {titleStart,titleEnd,listStart:cues.length?Math.min(...cues):titleEnd,listCompleteTime,exitStartTime,animationEnd,frameCount,totalDuration:frameCount/FPS,cues,reveals};
}
export function toRecipe(settings){return {schema:RECIPE_SCHEMA,tool:IDENTITY,frame:{width:1080,height:1920,fps:FPS},settings:validateSettings(settings)};}
export function fromRecipe(r){
 if(![RECIPE_SCHEMA,'GS-Overlay-Studio-1'].includes(r?.schema)||r.frame?.width!==1080||r.frame?.height!==1920||r.frame?.fps!==FPS)throw Error('Open an Overlay Studio recipe (1080×1920, 25 fps).');
 if(r.schema===RECIPE_SCHEMA)return validateSettings(r.settings);const old=r.settings;if(!old||!Array.isArray(old.items)||old.items.length!==5)throw Error('Invalid R1 recipe.');
 return validateSettings({...structuredClone(DEFAULTS),...old,itemCount:5,posX:(1080-820*old.blockScale)/2});
}
export function setItemCount(s,count){
 if(!Number.isInteger(count)||count<1||count>MAX_ITEMS)throw Error('Choose 1–20 list items.');const m=getTimelineMetrics(s);
 while(s.items.length<count){const i=s.items.length;s.items.push('LIST ITEM '+(i+1));s.cueFrames.push(Math.round((m.listStart+i*s.itemStagger)*FPS));s.revealFrames.push(Math.max(1,Math.round(s.itemAnimDur*FPS)));}s.itemCount=count;
}
export const snap=(value,s)=>s.snapToGrid?Math.round(value/s.gridSize)*s.gridSize:value;
export const clamp01=v=>Math.max(0,Math.min(1,v));
export const easeOutCubic=t=>1-(1-t)**3;
export const easeInCubic=t=>t**3;
export const easeOutBack=t=>1+2.45*(t-1)**3+1.45*(t-1)**2;
export function parseLineSegments(raw){const text=raw.toUpperCase(),m=text.match(/^(.*?)\[(.*?)\](.*)$/);return m?[{text:m[1],highlight:false},{text:m[2],highlight:true},{text:m[3],highlight:false}].filter(s=>s.text):[{text,highlight:false}];}
