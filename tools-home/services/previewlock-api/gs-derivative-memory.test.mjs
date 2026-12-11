import test from 'node:test';
import assert from 'node:assert/strict';
import {readDerivativeMemory,assessDerivativeHeadroom,DERIVATIVE_MEMORY_BUDGET,memoryBlockReason} from './gs-derivative-memory.mjs';
const MiB=1048576;
test('cgroup v2 diagnostic contains numeric memory accounting without configuration or environment',async()=>{
 const reads=new Map([['/sys/fs/cgroup/memory.max',String(512*MiB)],['/sys/fs/cgroup/memory.current',String(300*MiB)],['/sys/fs/cgroup/memory.stat',`anon ${100*MiB}\nfile ${170*MiB}\ninactive_file ${140*MiB}\nactive_file ${30*MiB}\nkernel ${30*MiB}\nslab_reclaimable ${10*MiB}\nshmem 0\n`]]);
 const d=await readDerivativeMemory({read:async path=>{assert.ok(reads.has(path));return reads.get(path);},rss:()=>110*MiB,now:()=>1000});assert.equal(d.observedAtMs,1000);assert.equal(d.accountingVersion,2);assert.equal(d.anonBytes,100*MiB);assert.equal(d.fileBytes,170*MiB);assert.ok(Object.values(d).every(x=>x===null||typeof x==='number'));
 const a=assessDerivativeHeadroom(d);assert.equal(a.reclaimableBytes,150*MiB);assert.equal(a.nonReclaimableEstimateBytes,150*MiB);assert.equal(a.budgetBytes,512*MiB);assert.equal(a.canStartRender,true);
});
test('high non-reclaimable usage blocks despite a large file-cache total; no optimistic whole-cache subtraction',()=>{
 const d=assessDerivativeHeadroom({processRssBytes:210*MiB,cgroupLimitBytes:512*MiB,cgroupCurrentBytes:367*MiB,anonBytes:220*MiB,fileBytes:120*MiB,inactiveFileBytes:10*MiB,slabReclaimableBytes:2*MiB,kernelBytes:27*MiB});assert.equal(d.canStartRender,false);assert.equal(d.nonReclaimableEstimateBytes,355*MiB);assert.match(memoryBlockReason(d),/original and saved job are preserved/);assert.ok(d.projectedBytes>d.budgetBytes);
});
test('dirty and writeback pages are retained in the conservative baseline',()=>{
 const d=assessDerivativeHeadroom({processRssBytes:70*MiB,cgroupLimitBytes:512*MiB,cgroupCurrentBytes:200*MiB,anonBytes:70*MiB,fileBytes:130*MiB,inactiveFileBytes:100*MiB,fileDirtyBytes:40*MiB,fileWritebackBytes:20*MiB});assert.equal(d.reclaimableBytes,40*MiB);assert.equal(d.nonReclaimableEstimateBytes,160*MiB);
});
test('unavailable cgroup accounting fails closed and a smaller actual limit is retained',async()=>{
 const d=await readDerivativeMemory({read:async()=>{throw Error('not present');},rss:()=>40*MiB});const a=assessDerivativeHeadroom(d);assert.equal(a.accountingAvailable,false);assert.equal(a.canStartRender,false);assert.match(memoryBlockReason(a),/accounting is unavailable/);
 const small=assessDerivativeHeadroom({processRssBytes:20*MiB,cgroupLimitBytes:256*MiB,cgroupCurrentBytes:30*MiB,anonBytes:20*MiB,fileBytes:10*MiB,inactiveFileBytes:10*MiB});assert.equal(small.budgetBytes,256*MiB);assert.equal(small.canStartRender,false);
 const large=assessDerivativeHeadroom({processRssBytes:20*MiB,cgroupLimitBytes:2048*MiB,cgroupCurrentBytes:30*MiB,anonBytes:20*MiB,fileBytes:10*MiB,inactiveFileBytes:10*MiB});assert.equal(large.budgetBytes,DERIVATIVE_MEMORY_BUDGET,'existing plan budget cannot silently expand');
});
test('a missing or malformed limit fails closed even when current/stat succeed; literal max is known unlimited',async()=>{
 const probe=async limit=>readDerivativeMemory({read:async path=>{if(path.endsWith('memory.max')){if(limit===null)throw Error('limit unavailable');return limit;}if(path.endsWith('memory.current'))return String(80*MiB);if(path.endsWith('memory.stat'))return `anon ${40*MiB}\nfile ${40*MiB}\ninactive_file ${40*MiB}\n`;throw Error('unexpected path');},rss:()=>40*MiB});
 for(const value of [null,'malformed','0']){const raw=await probe(value),d=assessDerivativeHeadroom(raw);assert.equal(raw.cgroupLimitKnown,0);assert.equal(d.accountingAvailable,false);assert.equal(d.canStartRender,false);}
 const known=await probe('max');assert.equal(known.cgroupLimitKnown,1);assert.equal(known.cgroupLimitUnlimited,1);assert.equal(assessDerivativeHeadroom(known).canStartRender,true);
});
