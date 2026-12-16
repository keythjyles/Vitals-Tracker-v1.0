// Device-local cache. A successful transaction is required before reporting saved.
let opened;
export function db(){return opened ||= new Promise((resolve,reject)=>{
 const r=indexedDB.open('gs-cinematic-browser-r2',1);
 r.onupgradeneeded=()=>{for(const s of ['projects','sources','analysis','frames','jobs','presets'])r.result.createObjectStore(s);};
 r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
});}
export async function read(store,key){const d=await db();return new Promise((resolve,reject)=>{const r=d.transaction(store).objectStore(store).get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
export async function all(store){const d=await db();return new Promise((resolve,reject)=>{const r=d.transaction(store).objectStore(store).getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
export async function write(store,key,value){const d=await db();return new Promise((resolve,reject)=>{const t=d.transaction(store,'readwrite');t.objectStore(store).put(value,key);t.oncomplete=()=>resolve();t.onabort=()=>reject(t.error||Error('Device cache could not be saved. Keep the original and exported project.'));t.onerror=()=>{};});}
export async function sha256(bytes){const b=bytes instanceof Blob?await bytes.arrayBuffer():bytes;return [...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');}
export const copy=x=>structuredClone(x);
export const sleep=()=>new Promise(r=>setTimeout(r,0));
export function download(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);}
