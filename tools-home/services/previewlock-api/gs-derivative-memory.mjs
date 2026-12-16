// Sanitized resource accounting. Conditional capacity support; no environment values or plan mutation.
import {readFile} from 'node:fs/promises';
export const DERIVATIVE_MEMORY_BUDGET=512*1024*1024;
export const DERIVATIVE_MEMORY_MAX_BUDGET=2*1024*1024*1024;
// Bundled 6.0 retained maxima: FFmpeg 221671424 B; Python 14774272 B. Retain both 32 MiB margins.
export const DERIVATIVE_RENDER_RESERVE=Object.freeze({ffmpegBytes:224*1024*1024,pythonBytes:16*1024*1024,safetyBytes:32*1024*1024,nodeAllocationBytes:32*1024*1024});
const number=value=>{if(typeof value==='string'&&/^\d+$/.test(value.trim()))value=Number(value.trim());return Number.isSafeInteger(value)&&value>=0?value:null;};
function statValues(text){const result={};for(const line of String(text).split('\n')){const m=line.match(/^([a-z_]+)\s+(\d+)$/);if(m)result[m[1]]=number(m[2]);}return result;}
export async function readDerivativeMemory({read=readFile,rss=()=>process.memoryUsage().rss,now=Date.now}={}){
 const attempt=async path=>{try{return String(await read(path,'utf8'));}catch{return null;}};
 let [limit,current,stats]=await Promise.all([attempt('/sys/fs/cgroup/memory.max'),attempt('/sys/fs/cgroup/memory.current'),attempt('/sys/fs/cgroup/memory.stat')]),version=2;
 if(current===null||stats===null){[limit,current,stats]=await Promise.all([attempt('/sys/fs/cgroup/memory/memory.limit_in_bytes'),attempt('/sys/fs/cgroup/memory/memory.usage_in_bytes'),attempt('/sys/fs/cgroup/memory/memory.stat')]);version=1;}
 const s=statValues(stats||''),limitValue=number(limit),currentValue=number(current),anon=number(version===2?s.anon:s.total_rss??s.rss),file=number(version===2?s.file:s.total_cache??s.cache);
 const limitUnlimited=limit?.trim()==='max'||version===1&&/^\d+$/.test(limit?.trim()||'')&&BigInt(limit.trim())>=BigInt(Number.MAX_SAFE_INTEGER),limitKnown=limitUnlimited||limitValue!==null&&limitValue>0;
 return {observedAtMs:now(),accountingVersion:currentValue!==null?version:0,processRssBytes:number(rss()),cgroupLimitKnown:limitKnown?1:0,cgroupLimitUnlimited:limitUnlimited?1:0,cgroupLimitBytes:limitValue!==null&&limitValue<2**53-1?limitValue:null,cgroupCurrentBytes:currentValue,anonBytes:anon,fileBytes:file,fileMappedBytes:number(version===2?s.file_mapped:s.total_mapped_file??s.mapped_file),shmemBytes:number(version===2?s.shmem:s.total_shmem??s.shmem),inactiveFileBytes:number(s.inactive_file??s.total_inactive_file)??0,activeFileBytes:number(s.active_file??s.total_active_file)??0,fileDirtyBytes:number(s.file_dirty??s.total_dirty),fileWritebackBytes:number(s.file_writeback??s.total_writeback),slabReclaimableBytes:number(s.slab_reclaimable)??0,kernelBytes:number(s.kernel),kernelStackBytes:number(s.kernel_stack)??0,pageTablesBytes:number(s.pagetables)??0,socketBytes:number(s.sock)??0,slabUnreclaimableBytes:number(s.slab_unreclaimable)??0,unevictableBytes:number(version===2?s.unevictable:s.total_unevictable??s.unevictable)};
}
export function assessDerivativeHeadroom(raw){
 const n=(key,fallback=0)=>number(raw?.[key])??fallback,limit=number(raw?.cgroupLimitBytes),budgetBytes=Math.min(DERIVATIVE_MEMORY_MAX_BUDGET,limit??DERIVATIVE_MEMORY_BUDGET);
 const current=number(raw?.cgroupCurrentBytes),anon=number(raw?.anonBytes),file=number(raw?.fileBytes),processRss=number(raw?.processRssBytes),limitKnown=limit!==null&&limit>0||raw?.cgroupLimitKnown===1&&raw?.cgroupLimitUnlimited===1,accountingAvailable=limitKnown&&current!==null&&anon!==null&&file!==null&&processRss!==null&&budgetBytes>0;
 const exclusionsKnown=['shmemBytes','fileDirtyBytes','fileWritebackBytes','unevictableBytes'].every(key=>number(raw?.[key])!==null),mapped=number(raw?.fileMappedBytes);
 const protectedFileBytes=n('shmemBytes')+n('fileDirtyBytes')+n('fileWritebackBytes')+n('unevictableBytes');
 // file is a type counter, while active/inactive are LRU states. Do not add them to file.
 // Mapped/swap-backed/dirty/writeback/unevictable exclusions may overlap; retaining each is conservative.
 const fileCandidate=accountingAvailable&&exclusionsKnown?Math.max(0,(mapped!==null?file:n('inactiveFileBytes'))-protectedFileBytes-(mapped??0)):0;
 const cleanFileCacheBytes=accountingAvailable?Math.min(current,file,mapped!==null?n('activeFileBytes')+n('inactiveFileBytes'):n('inactiveFileBytes'),fileCandidate):null;
 const reclaimableBytes=accountingAvailable?Math.min(current,cleanFileCacheBytes+n('slabReclaimableBytes')):null;
 const kernel=n('kernelBytes',null),kernelNonReclaimableBytes=kernel===null?n('kernelStackBytes')+n('pageTablesBytes')+n('socketBytes')+n('slabUnreclaimableBytes'):Math.max(0,kernel-n('slabReclaimableBytes'));
 // All three resident/anonymous/kernel floors remain independent of cache credit.
 const nonReclaimableEstimateBytes=accountingAvailable?Math.max(processRss,anon+n('shmemBytes')+kernelNonReclaimableBytes,current-reclaimableBytes):null;
 const reserveBytes=Object.values(DERIVATIVE_RENDER_RESERVE).reduce((a,b)=>a+b,0),projectedBytes=nonReclaimableEstimateBytes===null?null:nonReclaimableEstimateBytes+reserveBytes;
 const headroomBytes=nonReclaimableEstimateBytes===null?null:budgetBytes-nonReclaimableEstimateBytes-reserveBytes;
 const canStartRender=accountingAvailable&&headroomBytes>=0;
 return {...raw,accountingAvailable,budgetBytes,cleanFileCacheBytes,activeFileCacheCreditEnabled:exclusionsKnown&&mapped!==null?1:0,reclaimableBytes,kernelNonReclaimableBytes,nonReclaimableEstimateBytes,reserve:{...DERIVATIVE_RENDER_RESERVE,totalBytes:reserveBytes},projectedBytes,headroomBytes,canStartRender};
}
export function memoryBlockReason(diagnostic){if(!diagnostic.accountingAvailable)return 'Rendering paused: reliable cgroup memory accounting is unavailable. The original and saved job are preserved.';const mib=n=>Math.ceil(n/1048576);return `Rendering paused: estimated non-reclaimable memory ${mib(diagnostic.nonReclaimableEstimateBytes)} MiB plus renderer reserve ${mib(diagnostic.reserve.totalBytes)} MiB exceeds the ${mib(diagnostic.budgetBytes)} MiB service budget. The original and saved job are preserved; recheck memory before resuming.`;}
