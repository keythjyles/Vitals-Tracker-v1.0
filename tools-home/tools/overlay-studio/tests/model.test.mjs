import {test} from 'node:test';
import assert from 'node:assert/strict';
import {freshSettings,getTimelineMetrics,toRecipe,fromRecipe,parseLineSegments,FPS} from '../model.mjs';
test('portable recipe roundtrip preserves all creative and timing settings',()=>{
 const s=freshSettings();Object.assign(s,{titleText:'FIVE THINGS TO KEEP',titleSize:112,titleInAnim:'wipeRight',itemStagger:0.95,posY:880,blockScale:0.94,groupExitAnim:'slideLeftFade'});s.items[0]='ALWAYS [LISTEN]';
 assert.deepEqual(fromRecipe(JSON.parse(JSON.stringify(toRecipe(s)))),s);
});
test('recipe validation is atomic and rejects corrupt or incompatible settings',()=>{
 const original=toRecipe(freshSettings());for(const mutate of [r=>r.frame.width=720,r=>r.settings.titleText='',r=>r.settings.items.pop(),r=>r.settings.items[2]='',r=>r.settings.titleSize=1000,r=>r.settings.groupExitAnim='javascript:bad']){
  const bad=structuredClone(original);mutate(bad);assert.throws(()=>fromRecipe(bad));
 }assert.deepEqual(toRecipe(fromRecipe(original)),original);
});
test('five reveals, a full hold and one group exit end before a complete clear frame',()=>{
 for(const entrance of ['instant','slideUp']){const s=freshSettings();s.titleInAnim=entrance;const m=getTimelineMetrics(s);assert.ok(m.listCompleteTime>m.listStart+4*s.itemStagger);assert.ok(Math.abs(m.exitStartTime-m.listCompleteTime-s.holdDuration)<1e-10);assert.ok((m.frameCount-1)/FPS>=m.animationEnd);assert.equal(m.totalDuration,m.frameCount/FPS);assert.equal(m.titleEnd,entrance==='instant'?0:s.titleInDur);}
});
test('highlights retain exact lesson wording and punctuation',()=>{
 assert.deepEqual(parseLineSegments("Cruelty isn't [strength]"),[{text:"CRUELTY ISN'T ",highlight:false},{text:'STRENGTH',highlight:true}]);
});
