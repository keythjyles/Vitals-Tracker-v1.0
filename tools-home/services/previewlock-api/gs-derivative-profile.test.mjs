import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {hostedVideoDecision,hostedImageDecision,readHostedImageProfile} from './gs-derivative-profile.mjs';
const fiveTA={width:1080,height:1920,fps:25,duration:62.28,packetCount:1557,frameCount:1557,codec:'h264',pixelFormat:'yuv420p',container:'mov,mp4,m4a,3gp,3g2,mj2'};
test('exact 5TA fits the bounded hosted profile; larger raster, frame rate, duration, frame count and slow presets do not',()=>{
 assert.equal(hostedVideoDecision(fiveTA,{preset:'medium'}).supported,true);for(const patch of [{width:3840,height:2160},{fps:60},{duration:1000},{packetCount:100000},{codec:'hevc'},{pixelFormat:'yuv420p10le'}])assert.equal(hostedVideoDecision({...fiveTA,...patch}).supported,false,JSON.stringify(patch));assert.equal(hostedVideoDecision(fiveTA,{preset:'slow'}).supported,false);assert.equal(hostedVideoDecision(fiveTA,{preset:'fast'}).supported,true);assert.equal(hostedVideoDecision(fiveTA,{speed_mode:'oscillate',speed_period:.5}).supported,false);
});
test('still-image dimensions are read from bounded headers before any raster decode',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'gs-art-profile-'));t.after(()=>rm(dir,{recursive:true,force:true}));const header=Buffer.alloc(33);Buffer.from('89504e470d0a1a0a','hex').copy(header);header.writeUInt32BE(1080,16);header.writeUInt32BE(1920,20);header[24]=8;const file=join(dir,'portrait.png');await writeFile(file,header);const profile=await readHostedImageProfile(file);assert.equal(hostedImageDecision(profile).supported,true);
 header.writeUInt32BE(30000,16);header.writeUInt32BE(30000,20);await writeFile(file,header);assert.equal(hostedImageDecision(await readHostedImageProfile(file)).supported,false);await writeFile(file,Buffer.from('unrecognized'));assert.equal(hostedImageDecision(await readHostedImageProfile(file)).supported,false);
});
