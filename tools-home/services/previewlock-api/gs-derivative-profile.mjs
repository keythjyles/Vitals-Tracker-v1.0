// Hosted capacity bounds match the measured source family; the local CLI remains broader.
import {open} from 'node:fs/promises';
export const HOSTED_VIDEO_LIMITS=Object.freeze({maxPixels:1080*1920,maxDimension:1920,maxFps:25,maxDuration:65,maxFrames:1625,maxSpeedSegments:256});
export const HOSTED_IMAGE_LIMITS=Object.freeze({maxPixels:4*1024*1024,maxDimension:4096,maxBitDepth:8});
const finite=value=>Number.isFinite(value)&&value>0;
export function hostedVideoDecision(profile,recipe={}){
 const p=profile||{},l=HOSTED_VIDEO_LIMITS;
 let reason=null;
 if(![p.width,p.height,p.fps,p.duration,p.packetCount].every(finite))reason='The original does not expose a complete lightweight video profile.';
 else if(p.width*p.height>l.maxPixels||Math.max(p.width,p.height)>l.maxDimension||p.fps>l.maxFps||p.duration>l.maxDuration||Math.max(p.packetCount,p.frameCount||0,Math.ceil(p.duration*p.fps))>l.maxFrames)reason='This original exceeds the measured hosted source profile.';
 else if(p.codec!=='h264'||p.pixelFormat!=='yuv420p'||!String(p.container||'').split(',').includes('mp4'))reason='This original uses an unmeasured hosted decoder profile.';
 else if(!['ultrafast','superfast','veryfast','faster','fast','medium'].includes(recipe.preset||'medium'))reason='This encode preset needs more memory than the measured hosted profile.';
 const mode=recipe.speed_mode||'constant',chunk=Math.min(Number(recipe.speed_chunk_seconds)||.5,mode==='oscillate'?(Number(recipe.speed_period)||4)/16:.5),segments=mode==='constant'?1:Math.ceil(p.duration/chunk);
 if(!reason&&segments>l.maxSpeedSegments)reason='This speed curve exceeds the bounded hosted segment count; increase its period or chunk duration.';
 return {supported:!reason,profile:p,limits:{...l},estimatedSpeedSegments:Number.isFinite(segments)?segments:null,reason:reason?reason+' Hosted originals must be H.264 MP4 / 8-bit 4:2:0, at most 2,073,600 pixels (maximum dimension 1920), 25 fps, 65 seconds and 1,625 frames; use medium or a faster preset. The saved original is unchanged. The supplied local runner retains broader support.':null};
}
export function hostedImageDecision(profile){const p=profile||{},l=HOSTED_IMAGE_LIMITS;const supported=finite(p.width)&&finite(p.height)&&p.width*p.height<=l.maxPixels&&Math.max(p.width,p.height)<=l.maxDimension&&p.bitDepth<=l.maxBitDepth&&p.animated!==true;return {supported,profile:p,limits:{...l},reason:supported?null:'Hosted cover artwork must be a still PNG, JPEG or WebP of at most 4 megapixels, maximum dimension 4096, and 8-bit channels. Compose the 1080×1920 cover in the builder; the original artwork remains preserved.'};}
/** Read bounded image headers without decoding a possibly enormous compressed raster. */
export async function readHostedImageProfile(file){const handle=await open(file,'r');try{const b=Buffer.alloc(256*1024),{bytesRead}=await handle.read(b,0,b.length,0),data=b.subarray(0,bytesRead);
 if(data.length>=29&&data.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))return {width:data.readUInt32BE(16),height:data.readUInt32BE(20),bitDepth:data[24],codec:'png',animated:false};
 if(data.length>=4&&data[0]===0xff&&data[1]===0xd8){let at=2;const sof=new Set([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf]);while(at+4<=data.length){if(data[at]!==0xff)break;while(data[at]===0xff)at++;const marker=data[at++];if(marker===0xd9||marker===0xda)break;if(marker===0x01||marker>=0xd0&&marker<=0xd7)continue;const length=data.readUInt16BE(at);if(length<2||at+length>data.length)break;if(sof.has(marker)&&length>=8)return {width:data.readUInt16BE(at+5),height:data.readUInt16BE(at+3),bitDepth:data[at+2],codec:'jpeg',animated:false};at+=length;}}
 if(data.length>=30&&data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP'){const type=data.toString('ascii',12,16);if(type==='VP8X')return {width:1+data.readUIntLE(24,3),height:1+data.readUIntLE(27,3),bitDepth:8,codec:'webp',animated:Boolean(data[20]&2)};if(type==='VP8 '&&data.subarray(23,26).equals(Buffer.from('9d012a','hex')))return {width:data.readUInt16LE(26)&0x3fff,height:data.readUInt16LE(28)&0x3fff,bitDepth:8,codec:'webp',animated:false};if(type==='VP8L'&&data[20]===0x2f){const bits=data.readUInt32LE(21);return {width:(bits&0x3fff)+1,height:((bits>>>14)&0x3fff)+1,bitDepth:8,codec:'webp',animated:false};}}
 return {width:null,height:null,bitDepth:null,codec:null,animated:null};
 }finally{await handle.close();}}
