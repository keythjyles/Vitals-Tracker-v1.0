import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,validateProject} from '../core.mjs';
import {makeToolboxPlacement,editPlacementOut,setPlacementSpeed,fitVideoPlacement} from '../toolbox-core.mjs';
import {clipTime} from '../clip-time.mjs';

const sound=()=>({id:'sound-original',name:'Narration.wav',type:'audio',ref:{kind:'local',name:'Narration.wav',size:8000},duration:4,frames:100});
test('shortening a new sound does not stretch its pitch or consume source trim; extending can reuse the retained original',()=>{
 const c=makeToolboxPlacement(sound(),25,'placed-sound');
 editPlacementOut(c,50);
 assert.equal(c.playbackRate,1);
 assert.equal(c.trimOutFrame,100);
 assert.equal(clipTime(c,49,4).target,.96);
 assert.equal(clipTime(c,50,4).shown,false);
 editPlacementOut(c,100);
 assert.equal(c.playbackRate,1);
 assert.throws(()=>editPlacementOut(c,126),/exceeds/);
 c.outMode='fit';editPlacementOut(c,75);
 assert.equal(c.playbackRate,2);
 c.trimInFrame=25;c.trimOutFrame=75;setPlacementSpeed(c,1);
 assert.equal(c.outFrame,75);
 assert.equal(clipTime(c,25,4).target,1);
});
test('new sound OUT mode and specialist provenance survive project save while older projects keep their existing fit behavior',()=>{
 const p=createProject(),c=makeToolboxPlacement(sound(),10,'sound-placement');
 p.clips=[c];p.toolbox=[sound()];
 p.mediaInsertOrigin={id:'media-insert-20261203-checkpoint',createdAt:'2026-12-03T16:00:00Z',sha256:'a'.repeat(64),seconds:1.25,frame:30,fps:24,
  origin:{tool:'WavLock',toolId:'GS-TOOL-WAVLOCK',release:'R1.7',sourceKind:'original',sourceName:'Narration.wav'},
  checkpoint:{trim:{in:1,out:3},Authorization:'private',url:'https://private.invalid/secret'}};
 const next=validateProject(JSON.parse(JSON.stringify(p)));
 assert.equal(next.version,11);
 assert.equal(next.clips[0].outMode,'trim');
 assert.equal(next.mediaInsertOrigin.seconds,1.25);
 assert.deepEqual(next.mediaInsertOrigin.checkpoint,{trim:{in:1,out:3}});
 for(const version of [1,2,3,4,5,6,7,8,9,10]){
  const legacy=structuredClone(p);legacy.version=version;delete legacy.mediaInsertOrigin;delete legacy.clips[0].outMode;
  const restored=validateProject(legacy);
  assert.equal(restored.clips[0].outMode,undefined);
  editPlacementOut(restored.clips[0],60);
  assert.equal(restored.clips[0].playbackRate,2);
 }
 assert.throws(()=>validateProject({...next,version:12}),/Unsupported/);
 assert.throws(()=>validateProject({...next,mediaInsertOrigin:{...next.mediaInsertOrigin,sha256:'bad'}}),/provenance/i);
});
test('a still image fits the portrait without changing its source size or treating it as timed video',()=>{
 const a={id:'still',name:'Portrait.png',type:'image',ref:{kind:'local',name:'Portrait.png',size:123},frames:1,duration:2,width:2000,height:1000};
 const c=fitVideoPlacement(makeToolboxPlacement(a,50,'image-placement'),a,{width:540,height:960});
 assert.deepEqual([c.x,c.y,c.width,c.inFrame,c.outFrame],[50,50,100,50,100]);
 assert.equal(c.sourceDuration,undefined);
 assert.equal(c.volume,0);
 assert.equal(a.width,2000);
 editPlacementOut(c,125);
 assert.equal(c.outFrame,125);
 assert.equal(c.playbackRate,1);
});
