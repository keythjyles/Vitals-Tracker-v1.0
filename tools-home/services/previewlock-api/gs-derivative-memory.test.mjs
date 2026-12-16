import test from 'node:test';
import assert from 'node:assert/strict';
import {readDerivativeMemory,assessDerivativeHeadroom,DERIVATIVE_MEMORY_BUDGET,memoryBlockReason} from './gs-derivative-memory.mjs';
const MiB=1048576;
test('cgroup v2 diagnostic contains numeric memory accounting without configuration or environment',async()=>{
 const reads=new Map([['/sys/fs/cgroup/memory.max',String(512*MiB)],['/sys/fs/cgroup/memory.current',String(300*MiB)],['/sys/fs/cgroup/memory.stat',`anon ${100*MiB}\nfile ${170*MiB}\ninactive_file ${140*MiB}\nactive_file ${30*MiB}\nkernel ${30*MiB}\nslab_reclaimable ${10*MiB}\nshmem 0\nfile_dirty 0\nfile_writeback 0\nunevictable 0\n`]]);
 const d=await readDerivativeMemory({read:async path=>{assert.ok(reads.has(path));return reads.get(path);},rss:()=>110*MiB,now:()=>1000});assert.equal(d.observedAtMs,1000);assert.equal(d.accountingVersion,2);assert.equal(d.anonBytes,100*MiB);assert.equal(d.fileBytes,170*MiB);assert.ok(Object.values(d).every(x=>x===null||typeof x==='number'));
 const a=assessDerivativeHeadroom(d);assert.equal(a.reclaimableBytes,150*MiB);assert.equal(a.nonReclaimableEstimateBytes,150*MiB);assert.equal(a.budgetBytes,512*MiB);assert.equal(a.canStartRender,true);
});
test('high non-reclaimable usage blocks despite a large file-cache total; no optimistic whole-cache subtraction',()=>{
 const d=assessDerivativeHeadroom({processRssBytes:210*MiB,cgroupLimitBytes:512*MiB,cgroupCurrentBytes:367*MiB,anonBytes:220*MiB,fileBytes:120*MiB,inactiveFileBytes:10*MiB,slabReclaimableBytes:2*MiB,kernelBytes:27*MiB,shmemBytes:0,fileDirtyBytes:0,fileWritebackBytes:0,unevictableBytes:0});assert.equal(d.canStartRender,false);assert.equal(d.nonReclaimableEstimateBytes,355*MiB);assert.match(memoryBlockReason(d),/original and saved job are preserved/);assert.ok(d.projectedBytes>d.budgetBytes);
});
test('dirty and writeback pages are retained in the conservative baseline',()=>{
 const d=assessDerivativeHeadroom({processRssBytes:70*MiB,cgroupLimitBytes:512*MiB,cgroupCurrentBytes:200*MiB,anonBytes:70*MiB,fileBytes:130*MiB,inactiveFileBytes:100*MiB,fileDirtyBytes:40*MiB,fileWritebackBytes:20*MiB,shmemBytes:0,unevictableBytes:0});assert.equal(d.reclaimableBytes,40*MiB);assert.equal(d.nonReclaimableEstimateBytes,160*MiB);
});
test('unavailable cgroup accounting fails closed and a smaller actual limit is retained',async()=>{
 const d=await readDerivativeMemory({read:async()=>{throw Error('not present');},rss:()=>40*MiB});const a=assessDerivativeHeadroom(d);assert.equal(a.accountingAvailable,false);assert.equal(a.canStartRender,false);assert.match(memoryBlockReason(a),/accounting is unavailable/);
 const small=assessDerivativeHeadroom({processRssBytes:20*MiB,cgroupLimitBytes:256*MiB,cgroupCurrentBytes:30*MiB,anonBytes:20*MiB,fileBytes:10*MiB,inactiveFileBytes:10*MiB});assert.equal(small.budgetBytes,256*MiB);assert.equal(small.canStartRender,false);
 const large=assessDerivativeHeadroom({processRssBytes:20*MiB,cgroupLimitBytes:2048*MiB,cgroupCurrentBytes:30*MiB,anonBytes:20*MiB,fileBytes:10*MiB,inactiveFileBytes:10*MiB});assert.equal(large.budgetBytes,2048*MiB,'conditional support requires an observed numeric capacity limit');
});
test('a missing or malformed limit fails closed even when current/stat succeed; literal max is known unlimited',async()=>{
 const probe=async limit=>readDerivativeMemory({read:async path=>{if(path.endsWith('memory.max')){if(limit===null)throw Error('limit unavailable');return limit;}if(path.endsWith('memory.current'))return String(80*MiB);if(path.endsWith('memory.stat'))return `anon ${40*MiB}\nfile ${40*MiB}\ninactive_file ${40*MiB}\n`;throw Error('unexpected path');},rss:()=>40*MiB});
 for(const value of [null,'malformed','0']){const raw=await probe(value),d=assessDerivativeHeadroom(raw);assert.equal(raw.cgroupLimitKnown,0);assert.equal(d.accountingAvailable,false);assert.equal(d.canStartRender,false);}
 const known=await probe('max');assert.equal(known.cgroupLimitKnown,1);assert.equal(known.cgroupLimitUnlimited,1);assert.equal(assessDerivativeHeadroom(known).canStartRender,true);
});
const liveObserved={processRssBytes:176664576,cgroupLimitBytes:512*MiB,cgroupCurrentBytes:307757056,anonBytes:140804096,fileBytes:148439040,inactiveFileBytes:42278912,activeFileBytes:106160128,fileDirtyBytes:0,fileWritebackBytes:0,shmemBytes:0,unevictableBytes:0,slabReclaimableBytes:13739120,kernelBytes:17465344};
test('observed live cache accounting retains inactive fallback until mapped classification is known',()=>{
 const unknown=assessDerivativeHeadroom(liveObserved);assert.equal(unknown.activeFileCacheCreditEnabled,0);assert.equal(unknown.reclaimableBytes,56018032);assert.equal(unknown.nonReclaimableEstimateBytes,251739024);assert.equal(unknown.canStartRender,false);
 // The original live response had no mapped counter. This explicit-zero projection is a conditional case.
 const classified=assessDerivativeHeadroom({...liveObserved,fileMappedBytes:0});assert.equal(classified.activeFileCacheCreditEnabled,1);assert.equal(classified.cleanFileCacheBytes,148439040);assert.equal(classified.nonReclaimableEstimateBytes,176664576);assert.equal(classified.projectedBytes,495431680);assert.equal(classified.headroomBytes,41439232);assert.equal(classified.canStartRender,true);
 const mapped=assessDerivativeHeadroom({...liveObserved,fileMappedBytes:64*MiB});assert.ok(mapped.cleanFileCacheBytes<=liveObserved.fileBytes-64*MiB);assert.ok(mapped.nonReclaimableEstimateBytes>=liveObserved.processRssBytes);
});
test('mapped, shared, dirty, writeback and unevictable pages receive no clean-cache credit',()=>{
 const d=assessDerivativeHeadroom({...liveObserved,fileMappedBytes:20*MiB,shmemBytes:50*MiB,fileDirtyBytes:30*MiB,fileWritebackBytes:20*MiB,unevictableBytes:10*MiB});assert.equal(d.cleanFileCacheBytes,liveObserved.fileBytes-130*MiB);assert.equal(d.canStartRender,false);assert.ok(d.nonReclaimableEstimateBytes>=liveObserved.anonBytes+50*MiB+d.kernelNonReclaimableBytes);
 for(const key of ['shmemBytes','fileDirtyBytes','fileWritebackBytes','unevictableBytes'])for(const value of [undefined,null,'malformed']){const missing=assessDerivativeHeadroom({...liveObserved,fileMappedBytes:0,[key]:value});assert.equal(missing.activeFileCacheCreditEnabled,0,key);assert.equal(missing.cleanFileCacheBytes,0,key);}
});
test('RSS and anonymous/kernel floors survive clean cache credit and reclaim never exceeds current usage',()=>{
 const classified={cgroupLimitBytes:512*MiB,cgroupCurrentBytes:450*MiB,anonBytes:30*MiB,fileBytes:400*MiB,inactiveFileBytes:150*MiB,activeFileBytes:250*MiB,fileMappedBytes:0,shmemBytes:0,fileDirtyBytes:0,fileWritebackBytes:0,unevictableBytes:0,kernelBytes:20*MiB};
 const rss=assessDerivativeHeadroom({...classified,processRssBytes:220*MiB});assert.equal(rss.nonReclaimableEstimateBytes,220*MiB);assert.equal(rss.canStartRender,false);
 const anon=assessDerivativeHeadroom({...classified,processRssBytes:50*MiB,anonBytes:200*MiB,shmemBytes:10*MiB});assert.equal(anon.nonReclaimableEstimateBytes,230*MiB);
 const bounded=assessDerivativeHeadroom({...classified,processRssBytes:10*MiB,cgroupCurrentBytes:80*MiB,anonBytes:10*MiB,slabReclaimableBytes:90*MiB});assert.ok(bounded.cleanFileCacheBytes<=80*MiB);assert.ok(bounded.reclaimableBytes<=80*MiB);assert.ok(bounded.nonReclaimableEstimateBytes>=10*MiB);
});
test('conditional 2 GiB support preserves 512 MiB admission and never promotes unknown or unlimited budgets',()=>{
 const observed={processRssBytes:239*MiB,cgroupLimitBytes:512*MiB,cgroupCurrentBytes:239*MiB,anonBytes:239*MiB,fileBytes:0};
 const unchanged=assessDerivativeHeadroom(observed);assert.equal(unchanged.budgetBytes,DERIVATIVE_MEMORY_BUDGET);assert.equal(unchanged.nonReclaimableEstimateBytes,239*MiB);assert.equal(unchanged.reserve.totalBytes,304*MiB);assert.equal(unchanged.projectedBytes,543*MiB);assert.equal(unchanged.headroomBytes,-31*MiB);assert.equal(unchanged.canStartRender,false);
 const numeric=assessDerivativeHeadroom({...observed,cgroupLimitBytes:2048*MiB});assert.equal(numeric.budgetBytes,2048*MiB);assert.equal(numeric.nonReclaimableEstimateBytes,unchanged.nonReclaimableEstimateBytes);assert.deepEqual(numeric.reserve,unchanged.reserve);assert.equal(numeric.headroomBytes,1505*MiB);assert.equal(numeric.canStartRender,true);
 const capped=assessDerivativeHeadroom({...observed,cgroupLimitBytes:4096*MiB});assert.equal(capped.budgetBytes,2048*MiB);assert.equal(capped.headroomBytes,numeric.headroomBytes);
 const unlimited=assessDerivativeHeadroom({...observed,cgroupLimitBytes:null,cgroupLimitKnown:1,cgroupLimitUnlimited:1});assert.equal(unlimited.budgetBytes,512*MiB);assert.equal(unlimited.headroomBytes,unchanged.headroomBytes);assert.equal(unlimited.canStartRender,false);
 const unknown=assessDerivativeHeadroom({...observed,cgroupLimitBytes:null,cgroupLimitKnown:0,cgroupLimitUnlimited:0});assert.equal(unknown.budgetBytes,512*MiB);assert.equal(unknown.accountingAvailable,false);assert.equal(unknown.canStartRender,false);
});
