import {Input,ALL_FORMATS,BlobSource,EncodedPacketSink} from '../sxlock/vendor/mediabunny-1.62.1-gs1.mjs';
import {DEFAULT_CHROMA,detectBackground} from './background.mjs?v=23';
import {packetDuration} from './toolbox-core.mjs?v=39';
import {mediaContainer,mediaType} from '../../shared/production-stages.mjs?v=22';
export async function inspectToolboxFile(blob,name,{autoKey=true}={}){
 if(/\.(png|webp|jpe?g)$/i.test(name)||blob.type.startsWith('image/')){
  const image=await createImageBitmap(blob);try{return {type:'image',frames:1,duration:2,width:image.width,height:image.height,chroma:(autoKey&&detectBackground(image))||{...DEFAULT_CHROMA,enabled:false}};}finally{image.close();}
 }
 const input=new Input({formats:ALL_FORMATS,source:new BlobSource(blob)});let video,url;
 try{
  const track=await input.getPrimaryVideoTrack(),audio=await input.getPrimaryAudioTrack();if(!track){if(!audio)throw Error('No readable picture or sound: '+name);const duration=await audio.computeDuration();if(!(duration>0))throw Error('Empty sound: '+name);return {type:'audio',frames:Math.max(1,Math.ceil(duration*25-1e-6)),duration,hasAudio:true};}
  const times=[];let end=0;for await(const p of new EncodedPacketSink(track).packets(undefined,undefined,{metadataOnly:true})){times.push(p.timestamp);end=Math.max(end,p.timestamp+p.duration);}times.sort((a,b)=>a-b);if(!times.length)throw Error('No video frames: '+name);
  const type=mediaType(mediaContainer(await blob.slice(0,12).arrayBuffer()));url=URL.createObjectURL(blob.slice(0,blob.size,type));video=document.createElement('video');video.muted=true;video.playsInline=true;video.preload='auto';
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Could not read '+name+'. Try selecting this local file again.')),20000);video.onloadeddata=()=>{clearTimeout(timer);resolve();};video.onerror=()=>{clearTimeout(timer);reject(Error('Cannot decode '+name));};video.src=url;});
  return {type:'video',frames:times.length,duration:packetDuration(times,end),width:await track.getDisplayWidth(),height:await track.getDisplayHeight(),
   hasAudio:!!audio,chroma:(autoKey&&detectBackground(video))||{...DEFAULT_CHROMA,enabled:false}};
 }finally{if(video){video.pause();video.removeAttribute('src');video.load();}if(url)URL.revokeObjectURL(url);input.dispose();}
}
