import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newRecipe,newTrack,normalizeRecipe,progression,passageCurve,trackGainAt,duckingCurve,trackWindow} from '../mix-model.mjs';
import {mixLevelAt} from '../../sxlock/mix-cues.mjs';
const near=(a,b)=>assert(Math.abs(a-b)<1e-9,`${a} != ${b}`);
test('Automatic speech ducking is off, and analysis never touches narration buffers',()=>{
 const r=newRecipe();assert.equal(r.automaticDucking.enabled,false);
 near(duckingCurve(r,{has(){throw Error('Analysis should not run');}}).length,0);
});
test('Fixed passage holds throughout narration pauses while master and progression multiply',()=>{
 const r=newRecipe();r.duration=8;r.masters.score=50;
 const tr={...newTrack('s'),volume:50,initialLevel:40,points:[{start:0,target:80,transition:4}],passages:[{start:1,end:6,reduction:40,attack:.2,release:.2}]};r.tracks=[tr];
 for(const [t,want]of [[0,.1],[2,.09],[4,.12],[7,.2]])near(trackGainAt(tr,r,t),want);
 const saved=JSON.stringify(tr.points);r.masters.score=20;near(trackGainAt(tr,r,4),.048);assert.equal(JSON.stringify(tr.points),saved);
});
test('Passage transition boundaries, zero-duration changes and EOF remain exact',()=>{
 const p=passageCurve({start:1,end:6,reduction:40,attack:.2,release:.2},8);
 for(const[t,want]of[[.9,1],[1,1],[1.1,.8],[1.2,.6],[5.7,.6],[5.9,.8],[6,1]])near(mixLevelAt(p,t),want);
 const tr={...newTrack('s'),initialLevel:80,points:[{start:2,target:20,transition:'eof'}]};
 near(mixLevelAt(progression(tr,8),5),.5);near(mixLevelAt(progression(tr,12),5),.62);
 tr.points[0].transition=0;near(mixLevelAt(progression(tr,8),1.99),.8);near(mixLevelAt(progression(tr,8),2),.2);
});
test('Trim/rate never moves timeline progression; source-bound output stops exactly',()=>{
 const tr={...newTrack('s'),startSeconds:1,offset:2,sourceOut:5,rate:2};
 assert.deepEqual(trackWindow(tr,{duration:8},8),{start:1,end:2.5,length:1.5});
 const r=newRecipe();r.duration=8;near(trackGainAt(tr,r,.9,{duration:8}),0);near(trackGainAt(tr,r,1.5,{duration:8}),1);near(trackGainAt(tr,r,2.5,{duration:8}),0);
});
test('v2.8 recipe migration preserves old channel gains, trim and source identity',()=>{
 const r=normalizeRecipe({version:'2.8',video:'original.mp4',videoVolume:40,tracks:[{file:'score.wav',enabled:true,volume:25,startSeconds:1,offset:2,duration:5.08,fadeIn:.2,fadeOut:.3}]});
 assert.equal(r.automaticDucking.enabled,false);assert.equal(r.tracks[0].id,'bed');assert.equal(r.tracks[0].volume,40);assert.equal(r.tracks[1].volume,25);near(r.tracks[1].sourceOut,7.08);assert.equal(r.tracks[1].rate,1);
});
test('Future/duplicate recipe versions are rejected before touching the current mix',()=>{
 assert.throws(()=>normalizeRecipe({schema:'GS-Production-Mixer-4',tracks:[]}),/Unsupported/);
 assert.throws(()=>normalizeRecipe({...newRecipe(),tracks:[newTrack('same'),newTrack('same')]}),/Repeated/);
});
