import {mixCurve, mixLevelAt, scheduleMixGain} from '../sxlock/mix-cues.mjs?v=51';
import {fadeGainAt, scheduleClipGain} from '../../shared/clip-audio.mjs?v=3';

export const VERSION = '3.0';
export const ROLES = ['narration', 'score', 'effects'];
export const clamp = (n, low=0, high=100) => Math.max(low, Math.min(high, Number(n)||0));
const time = n => clamp(n, 0, 86400);
export const newTrack = (id, role='score') => ({id, file:'', role, enabled:true, volume:100,
  startSeconds:0, offset:0, sourceOut:null, rate:1, initialLevel:100,
  points:[], passages:[], fadeIn:0, fadeOut:0});
export function newRecipe() { return {schema:'GS-Production-Mixer-3', tool:'Audio Mixer',
  toolId:'GS-TOOL-MIXER', version:VERSION, duration:0, fps:null, video:null, notes:'',
  masters:{narration:100, score:100, effects:100},
  automaticDucking:{enabled:false, reduction:30, threshold:.02, attack:.1, release:.35}, tracks:[]}; }

// Legacy v2.x levels are retained as track masters, never baked into a new curve.
export function normalizeRecipe(saved) {
  if (!saved || (!Array.isArray(saved.tracks))) throw Error('Choose an Audio Mixer settings file.');
  const recipe = newRecipe(), modern=saved.schema===recipe.schema;
  if (saved.schema && !modern) throw Error('Unsupported mixer settings version.');
  recipe.video = saved.video || null; recipe.duration = time(saved.duration);
  recipe.fps = Number(saved.fps)>0 ? Number(saved.fps) : null;
  recipe.notes = String(saved.notes||'');
  for (const role of ROLES) recipe.masters[role]=clamp(saved.masters?.[role]??100);
  if (modern) recipe.automaticDucking = {...recipe.automaticDucking, ...saved.automaticDucking,
    enabled:saved.automaticDucking?.enabled===true};
  recipe.automaticDucking.reduction=clamp(recipe.automaticDucking.reduction);
  recipe.automaticDucking.threshold=clamp(recipe.automaticDucking.threshold,.0001,1);
  recipe.automaticDucking.attack=time(recipe.automaticDucking.attack);
  recipe.automaticDucking.release=time(recipe.automaticDucking.release);
  const ids=new Set();
  for (const [i,raw] of saved.tracks.entries()) {
    const id=String(raw.id||'track-'+i);
    if(ids.has(id))throw Error('Repeated track identity.');ids.add(id);
    const tr={...newTrack(id), ...raw, id};
    tr.role=ROLES.includes(raw.role)?raw.role:'score'; tr.enabled=raw.enabled!==false;
    tr.volume=clamp(raw.volume??100);tr.initialLevel=clamp(raw.initialLevel??100);
    tr.startSeconds=clamp(raw.startSeconds,-86400,86400);tr.offset=time(raw.offset);
    tr.rate=clamp(raw.rate??1,.25,4);
    tr.sourceOut=raw.sourceOut==null ? null : time(raw.sourceOut);
    if(!modern && Number(raw.duration)>0)tr.sourceOut=tr.offset+Number(raw.duration)*tr.rate;
    tr.fadeIn=time(raw.fadeIn);tr.fadeOut=time(raw.fadeOut);
    tr.points=(raw.points||[]).map(p=>({start:time(p.start),target:clamp(p.target),
      transition:p.transition==='eof'?'eof':time(p.transition)})).sort((a,b)=>a.start-b.start);
    tr.passages=(raw.passages||[]).map(p=>({start:time(p.start),end:p.end==null?null:time(p.end),
      reduction:clamp(p.reduction),attack:time(p.attack),release:time(p.release)}));
    recipe.tracks.push(tr);
  }
  if(!modern && recipe.video && !ids.has('bed'))recipe.tracks.unshift({...newTrack('bed','narration'),
    file:recipe.video,volume:clamp(saved.videoVolume??100)});
  return recipe;
}

export function progression(track, end) {
  return mixCurve(track.points.map((p,i)=>({id:String(i),start:p.start,bed:p.target,
    transition:p.transition==='eof'?Math.max(0,end-p.start):p.transition})), 'bed', track.initialLevel/100);
}
export function passageCurve(p, end) {
  const stop=p.end==null?end:Math.min(end,p.end), length=Math.max(0,stop-p.start);
  if(!length)return mixCurve([], 'bed', 1);
  const attack=Math.min(p.attack,length/2), release=Math.min(p.release,length/2), level=100-p.reduction;
  return mixCurve([
    {id:'in',start:p.start,transition:attack,bed:level},
    {id:'out',start:stop-release,transition:release,bed:100},
  ],'bed',1);
}
export function trackWindow(track, buffer, end) {
  const sourceEnd=Math.min(track.sourceOut??buffer.duration, buffer.duration);
  const length=Math.max(0,(sourceEnd-track.offset)/track.rate);
  return {start:track.startSeconds,end:Math.min(end,track.startSeconds+length),length};
}
export function trackGainAt(track, recipe, at, buffer, duck=[]) {
  if(!track.enabled)return 0;
  if(buffer){const w=trackWindow(track,buffer,recipe.duration);if(at<Math.max(0,w.start)||at>=w.end)return 0;}
  let gain=track.volume/100*recipe.masters[track.role]/100*mixLevelAt(progression(track,recipe.duration),at);
  for(const p of track.passages)gain*=mixLevelAt(passageCurve(p,recipe.duration),at);
  if(buffer){const w=trackWindow(track,buffer,recipe.duration);gain*=fadeGainAt({volume:1,fadeIn:track.fadeIn,fadeOut:track.fadeOut},w.start,w.end,at);}
  if(recipe.automaticDucking.enabled&&track.role==='score'&&duck.length)gain*=mixLevelAt(duck,at);
  return gain;
}

// One graph definition is used for live audition and offline render. Independent
// gains multiply; changing a master cannot rewrite a progression or a passage.
export function scheduleTrack(context, buffer, track, recipe, from, to, destination=context.destination, anchor=0, duck=[]) {
  const w=trackWindow(track,buffer,recipe.duration), begin=Math.max(from,0,w.start), stop=Math.min(to,w.end);
  if(!track.enabled||stop<=begin)return null;
  const source=context.createBufferSource(), nodes=[];
  source.buffer=buffer;source.playbackRate.value=track.rate;
  let last=source;
  const link=()=>{const g=context.createGain();last.connect(g);last=g;nodes.push(g);return g.gain;};
  const master=link();master.value=track.volume/100*recipe.masters[track.role]/100;
  const curves=[progression(track,recipe.duration),...track.passages.map(p=>passageCurve(p,recipe.duration))];
  if(recipe.automaticDucking.enabled&&track.role==='score'&&duck.length)curves.push(duck);
  for(const curve of curves)scheduleMixGain(link(),curve,from,to,anchor);
  scheduleClipGain(link(),{volume:1,fadeIn:track.fadeIn,fadeOut:track.fadeOut},w.start,w.end,from,to,anchor);
  last.connect(destination);
  const sourceAt=track.offset+(begin-w.start)*track.rate;
  source.start(anchor+(begin-from),sourceAt);
  source.stop(anchor+(stop-from));
  return {source,master,nodes,disconnect(){try{source.stop()}catch{};source.disconnect();for(const node of nodes)node.disconnect();}};
}

// Explicit opt-in only. No speech analysis runs while the feature is disabled.
export function duckingCurve(recipe, sources) {
  if(!recipe.automaticDucking.enabled)return [];
  const d=recipe.automaticDucking, curves=[{start:0,transition:0,target:1}];let active=false;
  const voice=recipe.tracks.filter(t=>t.enabled&&t.role==='narration'&&sources.has(t.id));
  for(let at=0;at<recipe.duration;at+=.02){let power=0;
    for(const tr of voice){const b=sources.get(tr.id),w=trackWindow(tr,b,recipe.duration);if(at<w.start||at>=w.end)continue;
      const data=b.getChannelData(0),first=Math.floor((tr.offset+(at-tr.startSeconds)*tr.rate)*b.sampleRate);
      let sum=0,count=0;for(let j=0;j<Math.ceil(.02*b.sampleRate);j+=16){const x=data[first+j];if(Number.isFinite(x)){sum+=x*x;count++;}}
      power+=Math.sqrt(sum/Math.max(1,count))*trackGainAt(tr,recipe,at,b);
    }
    const now=power>=d.threshold;if(now!==active){active=now;
      const previous=mixLevelAt(curves,at);curves.push({start:at,from:previous,target:active?1-d.reduction/100:1,transition:active?d.attack:d.release});}
  }
  return curves;
}

export function inspectPCM(buffer) {
  let peak=0,clipped=0;
  for(let c=0;c<buffer.numberOfChannels;c++)for(const x of buffer.getChannelData(c)){
    if(!Number.isFinite(x))throw Error('Mix contains a nonfinite sample.');
    peak=Math.max(peak,Math.abs(x));if(Math.abs(x)>1)clipped++;
  }
  return {peak,clipped};
}
export function wavBlob(buffer) {
  const check=inspectPCM(buffer);if(check.clipped)throw Error('Mix exceeds full scale. Lower overlapping levels; no normalization was applied.');
  const channels=buffer.numberOfChannels,bytes=buffer.length*channels*2,out=new ArrayBuffer(44+bytes),v=new DataView(out);
  const word=(at,str)=>{for(let i=0;i<str.length;i++)v.setUint8(at+i,str.charCodeAt(i));};
  word(0,'RIFF');v.setUint32(4,36+bytes,true);word(8,'WAVE');word(12,'fmt ');v.setUint32(16,16,true);
  v.setUint16(20,1,true);v.setUint16(22,channels,true);v.setUint32(24,buffer.sampleRate,true);v.setUint32(28,buffer.sampleRate*channels*2,true);
  v.setUint16(32,channels*2,true);v.setUint16(34,16,true);word(36,'data');v.setUint32(40,bytes,true);
  for(let i=0;i<buffer.length;i++)for(let c=0;c<channels;c++){const x=buffer.getChannelData(c)[i];v.setInt16(44+(i*channels+c)*2,Math.round(x*(x<0?32768:32767)),true);}
  return new Blob([out],{type:'audio/wav'});
}
