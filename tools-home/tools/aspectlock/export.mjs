import {mixClipAudio, savedFades, scheduleClipGain, validClipGain} from '../../shared/clip-audio.mjs?v=3';
import {Input,ALL_FORMATS,BlobSource,CanvasSink} from '../sxlock/vendor/mediabunny-1.62.1-gs1.mjs';
import {exportVideo,inspectVideo} from '../sxlock/export-engine.mjs?v=46';
import {readSourceAudio} from '../caplock/source-audio.mjs?v=36';
import {Composition,WIDTH,HEIGHT,FPS,placementAt,pictureOpacityAt} from './composition.mjs?v=41';

async function* animationCanvases(video, timestamps) {
 // Colour and alpha can have different key-frame boundaries. The sparse sink
 // flushes at colour keys and may restart on an alpha delta, making a clear
 // frame opaque. Decode continuously and retain only the current/next canvas.
 const decoded = new CanvasSink(video,{alpha:true,poolSize:2}).canvases();
 try {
  let current = (await decoded.next()).value;
  if (!current) throw Error('The selected animation has no readable picture.');
  let next = (await decoded.next()).value;
  for (const timestamp of timestamps) {
   while (next && next.timestamp <= timestamp) {
    current = next;
    next = (await decoded.next()).value;
   }
   // Like native video, hold the first/last picture outside its packet span.
   yield current;
  }
 } finally {
  await decoded.return();
 }
}

export async function renderAspect({bed, animation, scene, key, range, audio, picture, onPhase, onProgress}) {
 const inputs = [];
 const track = async blob => {
  const input = new Input({source:new BlobSource(blob),formats:ALL_FORMATS});
  inputs.push(input);
  const video = await input.getPrimaryVideoTrack();
  if (!video) throw Error('The selected file has no readable picture.');
  return {input,video};
 };
 const painter = new Composition();
 let baseFrames, overlays, animationAudio;
 const bedSound = {...savedFades(audio.bed), volume:validClipGain(audio.bed?.volume) ? audio.bed.volume : Number(audio.source === 'on')};
 const volume = validClipGain(audio.volume) ? audio.volume : Number(audio.cartoonSfx === 'on');
 try {
  const {video:bedVideo} = await track(bed);
  const {timestamps:bedTimestamps,end} = await inspectVideo(bedVideo);
  // Native video holds its first picture before a positive track PTS. The
  // offline sink returns null there instead; keep the composition/audio clock
  // unchanged and request that same first picture at the leading boundary.
  const firstBedTime = bedTimestamps[0];
  const total = Math.ceil((end - .000002) * FPS);
  if (animation && range.outFrame > range.inFrame) {
   const {input,video} = await track(animation);
   const firstAnimationTime = await video.getFirstTimestamp();
   const duration = await video.computeDuration();
   range = {...range,trimOut:Math.min(range.trimOut,duration),outFrame:Math.min(range.outFrame,total)};
   const frames = function*() {
    for (let frame = range.inFrame; frame < range.outFrame; frame++) {
     const target = placementAt(frame / FPS, range);
     if (target) yield Math.max(firstAnimationTime,target.time + .0000001);
    }
   };
   overlays = animationCanvases(video,frames());
   if (volume > 0) {
    const sound = await input.getPrimaryAudioTrack();
    if (sound) {
     const {trimIn:start,trimOut:out} = range;
     const end = Math.min(out,await sound.computeDuration());
     if (end > start) animationAudio = await readSourceAudio(sound,undefined,{start,end});
    }
   }
  }
  const timestamps = function*() {
   for (let frame = 0; frame < total; frame++) yield Math.max(firstBedTime,Math.min(frame / FPS + .0000001,end - .000002));
  };
  baseFrames = new CanvasSink(bedVideo,{alpha:false,poolSize:1}).canvasesAtTimestamps(timestamps());
  return await exportVideo({
   file:bed, format:'webm', fps:FPS, soundtrackGain:bedSound.volume,
   soundtrackEnvelope:bedSound.volume>0 && (bedSound.fadeIn || bedSound.fadeOut)
    ? (gain,from,to)=>scheduleClipGain(gain,bedSound,0,total/FPS,from,to)
    : undefined,
   hasEffects:!!animationAudio,onPhase,onProgress,
   placeEffects(ctx,from,to) {
    if (!animationAudio) return;
    mixClipAudio(ctx,animationAudio,{
     start:range.inFrame/FPS, end:range.outFrame/FPS, rate:range.rate, volume, ...savedFades(audio),
    },from,to);
   },
   visual:{width:WIDTH,height:HEIGHT,durationFrames:total,independent:true,async draw(canvas,unused,timestamp) {
    const bed = (await baseFrames.next()).value?.canvas;
    if (!bed) throw Error('Missing bed picture at ' + timestamp.toFixed(3) + ' seconds.');
    let overlay = null;
    if (overlays && placementAt(timestamp,range)) {
     const source = (await overlays.next()).value?.canvas;
     if (!source) throw Error('Missing animation picture at ' + timestamp.toFixed(3) + ' seconds.');
     overlay = painter.overlayFrame(source,key,WIDTH);
    }
    const ctx = canvas.getContext('2d',{alpha:false,colorSpace:'srgb'});
    ctx.fillStyle = '#000';
    ctx.fillRect(0,0,WIDTH,HEIGHT);
    const frame = Math.round(timestamp * FPS);
    painter.draw(ctx,{
     ...scene,bed,overlay,
     bedOpacity:pictureOpacityAt(picture?.bed,0,total,frame),
     opacity:overlay ? scene.opacity * pictureOpacityAt(picture?.overlay,range.inFrame,range.outFrame,frame) : scene.opacity,
    });
   }},
  });
 } finally {
  await overlays?.return();
  await baseFrames?.return();
  for (const input of inputs) input.dispose();
 }
}
