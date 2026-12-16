// Bounded, local capacity accounting. No provider calls, credentials or request bodies.
import {readDerivativeMemory} from './gs-derivative-memory.mjs';
const MiB=1048576;
export const CAPACITY_LIMIT=512*MiB;
export const PERFORMANCE_RESERVE=192*MiB;
export class CapacityError extends Error {
 constructor(code='capacity_protection'){super(code);this.status=503;this.retryAfterSeconds=30;}
}
export function createCapacityMonitor({probe=readDerivativeMemory,clock=Date.now,gc=global.gc,log=console.warn,maxQueue=4}={}){
 const boot=clock(),samples=[],events=[],traffic=new Map();
 let latest=null,pending=null,tail=Promise.resolve(),queued=0,active=null,timer=null,lastGc=-Infinity,peak=0,deferrals=0,recoveries=0,lastLevel=null,lastDeferral=null;
 const counters={upstreamReads:0,upstreamBytes:0,largestStateBytes:0,cacheHits:0,cacheMisses:0,staleResponses:0,largestResponseBytes:0};
 const known=n=>Number.isFinite(n)&&n>=0;
 async function sample(){
  if(pending)return pending;
  pending=(async()=>{
   const raw=await probe(),rss=raw.processRssBytes,current=raw.cgroupCurrentBytes;
   const limit=known(raw.cgroupLimitBytes)&&raw.cgroupLimitBytes>0?Math.min(CAPACITY_LIMIT,raw.cgroupLimitBytes):CAPACITY_LIMIT;
   // No file-cache credit: dirty/shared/mapped cache or other processes must
   // never be discounted to make a risky history load appear safe.
   const used=known(current)&&known(rss)?Math.max(rss,current):null;
   const available=known(used)&&known(rss)&&raw.cgroupLimitKnown===1&&known(current);
   const fraction=available?used/limit:null,level=!available?'UNKNOWN':fraction>=.85?'CRITICAL':fraction>=.70?'WARNING':'NORMAL';
   latest={observedAtUtc:new Date(clock()).toISOString(),level,accountingAvailable:available,limitBytes:limit,usedBytes:known(used)?used:null,processRssBytes:known(rss)?rss:null,cgroupCurrentBytes:known(current)?current:null,percent:fraction===null?null:Math.round(fraction*1000)/10};
   peak=Math.max(peak,latest.usedBytes||0);samples.push(latest);if(samples.length>120)samples.shift();
   if(level!==lastLevel){lastLevel=level;const event={atUtc:latest.observedAtUtc,level,usedBytes:latest.usedBytes};events.push(event);if(events.length>30)events.shift();if(level!=='NORMAL')log('GS_CAPACITY '+JSON.stringify(event));}
   return latest;
  })();
  try{return await pending;}finally{pending=null;}
 }
 async function admission(reserve){
  let s=await sample();
  const fits=()=>s.accountingAvailable&&s.usedBytes+reserve+32*MiB<=s.limitBytes;
  if(!fits()&&typeof gc==='function'&&clock()-lastGc>=30000){lastGc=clock();gc();await new Promise(setImmediate);s=await sample();if(fits())recoveries++;}
  if(!fits()){deferrals++;lastDeferral=new Date(clock()).toISOString();throw new CapacityError();}
 }
 function run(label,reserve,operation){
  if(queued>=maxQueue){deferrals++;lastDeferral=new Date(clock()).toISOString();return Promise.reject(new CapacityError('capacity_queue_full'));}
  queued++;
  const run=tail.then(async()=>{queued--;await admission(reserve);active=label;try{return await operation();}finally{active=null;}});
  tail=run.then(()=>undefined,()=>undefined);return run;
 }
 function record(name,value=1){if(Object.hasOwn(counters,name)&&known(value)){if(name.startsWith('largest'))counters[name]=Math.max(counters[name],value);else counters[name]+=value;}}
 function track(req,res){
  // Fixed groups, never paths/queries/tokens/user-agent/client addresses.
  const pathname=String(req.url||'').split('?')[0],group=pathname.startsWith('/api/gs-performance')?'performance':pathname.startsWith('/api/gs-command')?'command':pathname==='/api/service-health'?'health':'other';
  let bytes=0;const write=res.write,end=res.end;
  const size=(chunk,encoding)=>chunk==null||typeof chunk==='function'?0:typeof chunk==='string'?Buffer.byteLength(chunk,typeof encoding==='string'?encoding:undefined):chunk.byteLength||0;
  res.write=function(chunk,...args){bytes+=size(chunk,args[0]);return write.call(this,chunk,...args);};
  res.end=function(chunk,...args){bytes+=size(chunk,args[0]);return end.call(this,chunk,...args);};
  res.once('finish',()=>{const minute=Math.floor(clock()/60000),key=minute+':'+group,b=traffic.get(key)||{minute,group,requests:0,responseBytes:0,errors:0};b.requests++;b.responseBytes+=bytes;if(res.statusCode>=500)b.errors++;traffic.set(key,b);for(const [k,v] of traffic)if(v.minute<minute-59)traffic.delete(k);});
 }
 async function status(){await sample();return {schema:'GS-Service-Capacity-1',observedAtUtc:latest.observedAtUtc,bootedAtUtc:new Date(boot).toISOString(),memory:{...latest,peakUsedBytes:peak},protection:{activeOperation:active,queued,deferrals,lastDeferralAtUtc:lastDeferral,recentlyDeferred:lastDeferral!==null&&clock()-Date.parse(lastDeferral)<300000,gcRecoveryCount:recoveries,reserveBytes:64*MiB,archiveBootstrapReserveBytes:PERFORMANCE_RESERVE,safetyBytes:32*MiB},counters:{...counters},traffic:[...traffic.values()],events:[...events],samples:[...samples],limits:'Local process/container and observed response bodies only. Render account bandwidth quotas and ChatGPT work credits are not exposed here.'};}
 return {sample,run,requireHeadroom:admission,record,track,status,start(){if(!timer){void sample().catch(()=>{});timer=setInterval(()=>void sample().catch(()=>{}),15000);timer.unref?.();}},stop(){if(timer)clearInterval(timer);timer=null;}};
}
