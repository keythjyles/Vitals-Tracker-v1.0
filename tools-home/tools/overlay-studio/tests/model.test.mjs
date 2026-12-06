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
test('R1 migration preserves placement, typography and timeline exactly',()=>{
 const s=freshSettings(),legacy={};for(const k of ['titleText','titleAccentLastWord','titleInAnim','titleInDur','titleSize','items','itemStagger','itemAnimDur','holdDuration','exitDuration','groupExitAnim','posY','blockScale','previewBgMode','exportBgMode'])legacy[k]=s[k];legacy.blockScale=1.24;
 const migrated=fromRecipe({schema:'GS-Overlay-Studio-1',frame:{width:1080,height:1920,fps:25},settings:legacy});assert.equal(migrated.posX,(1080-820*1.24)/2);assert.equal(migrated.itemCount,5);assert.equal(getTimelineMetrics(migrated).totalDuration,5.16);
});
test('manual cues can be unordered and hold starts after the latest completed line',()=>{
 const s=freshSettings();s.timingMode='manual';s.cueFrames=[250,0,50,125,75];s.revealFrames=[25,10,5,20,10];const m=getTimelineMetrics(fromRecipe(toRecipe(s)));
 assert.equal(m.cues[0],10);assert.equal(m.cues[1],0);assert.equal(m.listCompleteTime,11);assert.equal(m.exitStartTime,12.8);assert.ok((m.frameCount-1)/25>=m.animationEnd);
});
test('title-only, list-only and hidden rows survive portable recipes',async()=>{
 const {setItemCount}=await import('../model.mjs');const s=freshSettings();setItemCount(s,20);s.items[19]='LAST [LINE]';s.cueFrames[19]=2500;setItemCount(s,1);assert.equal(s.items.length,20);assert.equal(s.items[19],'LAST [LINE]');assert.equal(getTimelineMetrics(s).cues.length,1);setItemCount(s,20);assert.equal(s.cueFrames[19],2500);
 s.listEnabled=false;assert.equal(getTimelineMetrics(s).listCompleteTime,0);s.titleEnabled=false;assert.equal(getTimelineMetrics(s).cues.length,0);s.listEnabled=true;s.titleText='';assert.doesNotThrow(()=>toRecipe(s));s.titleEnabled=true;assert.throws(()=>toRecipe(s));
});
test('bad cue frames, invalid source metadata and incomplete R2 files reject atomically',()=>{
 const s=toRecipe(freshSettings());for(const change of [r=>r.settings.cueFrames[0]=-1,r=>r.settings.cueFrames[0]=0.5,r=>r.settings.revealFrames[0]=0,r=>r.settings.itemCount=21,r=>delete r.settings.shadowBlur,r=>r.settings.bedSource={name:'bad'},r=>r.settings.bedScale=Infinity]){const r=structuredClone(s);change(r);assert.throws(()=>fromRecipe(r));}assert.deepEqual(toRecipe(fromRecipe(s)),s);
});
