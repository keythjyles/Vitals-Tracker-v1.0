import {read,sha256} from './store.mjs';
const memo=new Map();
export async function inventory(p,a,{decode=false}={}){
 if(!a?.complete||a.source_sha256!==p.source_sha256||a.frames!==p.frames||!Number.isInteger(a.aw)||!Number.isInteger(a.ah)||a.aw<16||a.ah<16||a.aw>8192||a.ah>8192||Math.abs(a.ah-a.aw*p.height/p.width)>1.1)throw Error('Analysis identity or dimensions do not match the locked source.');
 const result={frames:[],scene:{}};let sw,sh;
 for(const k of ['plate','farplate','midplate','middle','near']){const b=a.scene?.[k];if(!(b instanceof Blob))throw Error('Missing scene layer: '+k);result.scene[k]=await sha256(b);const image=await createImageBitmap(b);try{if(!sw){sw=image.width;sh=image.height;}if(image.width!==sw||image.height!==sh||Math.abs(sh-sw*p.height/p.width)>1.1)throw Error('Scene layers have mismatched dimensions or aspect.');}finally{image.close();}}
 if(a.scene.matrices)result.scene.matrices=await sha256(new Uint8Array(a.scene.matrices.buffer,a.scene.matrices.byteOffset,a.scene.matrices.byteLength));
 for(let i=0;i<p.frames;i++){const b=await read('frames',a.key+':'+i);if(!(b instanceof Blob))throw Error('Missing cached subject mask at source frame '+i+'.');result.frames.push(await sha256(b));if(decode){const image=await createImageBitmap(b);try{if(image.width!==a.aw||image.height!==a.ah)throw Error('Subject mask dimensions differ at source frame '+i+'.');}finally{image.close();}}}
 return result;
}
export async function seal(p,a){const data=await inventory(p,a,{decode:true});a.inventory=data;a.cache_data_sha256=await sha256(new TextEncoder().encode(JSON.stringify(data)));return a;}
export async function verify(p,a){
 if(!a?.inventory||!a.cache_data_sha256||a.source_sha256!==p.source_sha256||a.frames!==p.frames||!Number.isInteger(a.aw)||!Number.isInteger(a.ah)||Math.abs(a.ah-a.aw*p.height/p.width)>1.1)return false;if(await sha256(new TextEncoder().encode(JSON.stringify(a.inventory)))!==a.cache_data_sha256)return false;const key=a.key+':'+a.cache_data_sha256;if(memo.get(p.id)===key)return true;
 try{const data=await inventory(p,a);if(JSON.stringify(data)!==JSON.stringify(a.inventory)||await sha256(new TextEncoder().encode(JSON.stringify(data)))!==a.cache_data_sha256)return false;memo.set(p.id,key);return true;}catch{return false;}
}
export async function checkedMask(p,a,frame){const b=await read('frames',a.key+':'+frame);if(!(b instanceof Blob)||await sha256(b)!==a.inventory.frames[frame])throw Error('The cached subject mask changed at source frame '+frame+'. Retry analysis or import the verified cache.');return b;}

export async function checkedScene(a){for(const k of ['plate','farplate','midplate','middle','near'])if(await sha256(a.scene[k])!==a.inventory.scene[k])throw Error('Cached scene layer changed: '+k+'. Retry analysis or import the verified cache.');if(a.scene.matrices&&await sha256(new Uint8Array(a.scene.matrices.buffer,a.scene.matrices.byteOffset,a.scene.matrices.byteLength))!==a.inventory.scene.matrices)throw Error('Cached camera registration changed.');}
