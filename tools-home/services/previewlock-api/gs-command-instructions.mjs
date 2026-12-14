import {readFile} from 'node:fs/promises';
// The owner-controlled canonical branch is fixed; no request can choose a URL.
export const INSTRUCTIONS_URL='https://raw.githubusercontent.com/keythjyles/Vitals-Tracker-v1.0/gs-command-center-r1/tools-home/tools/command-center/OPERATING_INSTRUCTIONS.md';
export function createInstructionReader({fetchImpl=fetch,now=Date.now,ttlMs=60000,readBundled=()=>readFile(new URL('../../tools/command-center/OPERATING_INSTRUCTIONS.md',import.meta.url),'utf8')}={}){
 let cache=null,inflight=null;
 return async function readInstructions(){
  const time=now();
  if(cache&&time-cache.fetchedAt<ttlMs)return {...cache.document,state:'CANONICAL_CACHED'};
  if(inflight)return inflight;
  inflight=(async()=>{
   try{
    const response=await fetchImpl(INSTRUCTIONS_URL,{signal:AbortSignal.timeout(4000),headers:{accept:'text/plain','cache-control':'no-cache'}});
    if(!response.ok)throw Error('canonical_fetch_failed');
    const text=await response.text();
    if(!text.trim()||Buffer.byteLength(text)>250000)throw Error('canonical_content_invalid');
    const document={text,source:INSTRUCTIONS_URL,state:'CANONICAL',observedAt:new Date(now()).toISOString()};
    cache={fetchedAt:now(),document};return document;
   }catch{
    if(cache)return {...cache.document,state:'STALE_CANONICAL',refreshFailure:'canonical_refresh_unavailable'};
    return {text:await readBundled(),source:'bundled:tools-home/tools/command-center/OPERATING_INSTRUCTIONS.md',state:'BUNDLED_FALLBACK',observedAt:null,refreshFailure:'canonical_refresh_unavailable'};
   }finally{inflight=null;}
  })();return inflight;
 };
}
