const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const crypto=require('node:crypto');
const path=require('node:path');

module.exports=async function checkAspectMediaInsertion(browser,caplockURL){
 const fixtures='/tmp/caplock-fixtures',bed=path.join(fixtures,'source25.mp4'),overlay=path.join(fixtures,'green-caption.mp4');
 const digest=async file=>crypto.createHash('sha256').update(await fs.readFile(file)).digest('hex');
 const expected={base:await digest(bed),overlay:await digest(overlay)};
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const page=await context.newPage(),errors=[];
 context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
 const $=id=>page.locator('#'+id);
 try{
  await page.goto(new URL('../aspectlock/?source=device&release=R43',caplockURL).href);
  assert.match(await page.title(),/R43/);
  await page.getByRole('button',{name:'Choose bed',exact:true}).click();await $('deviceVideo').setInputFiles(bed);
  await page.waitForFunction(()=>document.getElementById('status').textContent.startsWith('Loaded from device:'));
  await $('railToolbox').click();await $('toolboxFiles').setInputFiles(overlay);
  await page.getByRole('button',{name:'Overlay green-caption.mp4 at current frame',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('addedName').textContent==='green-caption.mp4');
  // Restore a non-default, source-bound R33 recipe using the native save path.
  await $('aspectExport').evaluate(p=>p.open=true);await $('save').click();
  await page.evaluate(()=>{
   const s=JSON.parse(localStorage.getItem('aspectlock-saved-edit'));
   s.frame=20;
   Object.assign(s.spec,{startFrame:5,outFrame:42,playbackRate:.5,
    portraitPerspective:{x:-13,y:21,width:620,finalOutput:'fixed 9:16 viewport'},
    overlayTransform:{x:47,y:530,width:330,aspectRatio:16/9},
    blueRemoval:'custom',opacity:.73,
    audio:{source:'on',cartoonSfx:'on',bed:{volume:.65,previousVolume:.65,fadeIn:.12,fadeOut:.16},volume:.3,previousVolume:.3,fadeIn:.04,fadeOut:.08},
    picture:{bed:{fadeIn:.08,fadeOut:.12},overlay:{fadeIn:.04,fadeOut:.16}},
    overlayTrim:{inFrame:2,outFrame:22,frameRate:25},
    key:{mode:'custom',enabled:true,color:'#03cc11',similarity:.23,blend:.07,backgroundOpacity:.42,tolerance:61,replacement:{enabled:true,color:'#210f43'}}});
   localStorage.setItem('aspectlock-saved-edit',JSON.stringify(s));
  });
  await $('restoreEdit').click();await page.waitForFunction(()=>document.getElementById('status').textContent==='Saved edit restored.');
  await page.waitForFunction(()=>!document.getElementById('bv').seeking&&!document.getElementById('ov').seeking);
  const nativeRecipe=JSON.parse(await $('spec').textContent()),saved=await page.evaluate(()=>localStorage.getItem('aspectlock-saved-edit'));
  const nativeGeometry=await $('stageNav').evaluate(nav=>[...nav.querySelectorAll('button')].map(b=>({id:b.id,width:b.getBoundingClientRect().width,height:b.getBoundingClientRect().height})));
  const frame=await $('position').evaluate(n=>Number(n.dataset.frame));assert.equal(frame,20);
  const overlaySeconds=await $('ov').evaluate(v=>v.currentTime);
  await $('render').click();
  await page.waitForFunction(()=>/^Render ready|^Render failed/.test(document.getElementById('status').textContent),null,{timeout:45000});
  assert.equal(await $('status').textContent(),'Render ready to download.');
  assert.equal(await $('renderResult').isVisible(),true);
  const afterRenderReadiness=await page.locator('#bv,#ov').evaluateAll(videos=>videos.map(v=>({id:v.id,readyState:v.readyState,seeking:v.seeking,currentTime:v.currentTime,source:!!v.currentSrc,error:v.error?.message||null})));
  const choices=[];
  for(const [id,label] of [['base','Use original bed video'],['overlay','Use original overlay video']]){
   await page.locator('.gs-insert-media').click();const dialog=page.locator('.gs-media-insert-dialog');
   await dialog.waitFor({state:'visible'});assert.equal(await dialog.getByRole('button').count(),3,'two explicit original choices plus Cancel');
   assert.equal(await dialog.getByRole('button',{name:/render/i}).count(),0,'R42 result currentness is unproven and must not be offered');
   if(id==='base'){
    await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
    assert.deepEqual(JSON.parse(await $('spec').textContent()),nativeRecipe,'Cancel preserves exact native edit');
    assert.equal(await $('position').evaluate(n=>Number(n.dataset.frame)),frame);
    await page.locator('.gs-insert-media').click();
   }
   const popupPromise=page.waitForEvent('popup');await dialog.getByRole('button',{name:label,exact:true}).click();const popup=await popupPromise;
   await popup.waitForURL(/mediaInsert=/);
   await popup.waitForFunction(()=>document.getElementById('toolboxDialog')?.open&&JSON.parse(localStorage.getItem(document.documentElement.dataset.caplockDraftKey)||'{}').mediaInsertOrigin,{timeout:45000});
   const result=await popup.evaluate(async()=>{
    const {readMediaInsert}=await import('/tools-home/shared/media-insert.mjs?v=1'),id=new URL(location.href).searchParams.get('mediaInsert'),record=await readMediaInsert(id),draft=JSON.parse(localStorage.getItem(document.documentElement.dataset.caplockDraftKey));
    return {record:{sha256:record.sha256,size:record.size,seconds:record.seconds,frame:record.frame,fps:record.fps,origin:record.origin,checkpoint:record.checkpoint,received:record.received},provenance:draft.mediaInsertOrigin,clock:document.getElementById('clock').textContent};
   });
   assert.equal(result.record.sha256,expected[id]);assert.equal(result.record.origin.sourceKind,'original');
   assert.equal(result.record.origin.toolId,'GS-TOOL-ASPECTLOCK');assert.equal(result.record.origin.release,'R43');
   assert.equal(result.record.received.toolId,'GS-TOOL-CAPLOCK');
   const cp=result.record.checkpoint;assert.equal(cp.schema,'GS-AspectLock-MediaCheckpoint-1');
   assert.equal(cp.nativeRecipeFieldMap.backgroundTreatment,'key');
   assert.equal(cp.nativeRecipeFieldMap.sourceRate,'playbackRate');
   assert.deepEqual({...cp.nativeRecipe,key:cp.backgroundTreatment,playbackRate:cp.sourceRate},nativeRecipe,'complete normalized R33 geometry, timing, background, audio and fades retained');
   assert.equal(cp.paused.compositionFrame,frame);assert.equal(cp.paused.overlaySourceSeconds,overlaySeconds);
   assert.equal(result.record.seconds,id==='base'?frame/25:overlaySeconds);
   assert.match(result.clock,new RegExp('^F'+Math.round(result.record.seconds*25)+' '));
   if(id==='overlay'){assert.equal(result.record.seconds,.38);assert.equal(result.record.frame,9);assert.match(result.clock,/^F10 /,'nearest composition frame may differ from the retained original clock');}
   assert.deepEqual(result.provenance.checkpoint,cp);
   assert.equal(await page.evaluate(()=>localStorage.getItem('aspectlock-saved-edit')),saved,'native saved R33 recipe untouched');
   assert.deepEqual(JSON.parse(await $('spec').textContent()),nativeRecipe,'native live R33 recipe untouched');
   assert.equal(await $('railToolbox').innerText(),'Overlay');
   assert.deepEqual(await $('stageNav').evaluate(nav=>[...nav.querySelectorAll('button')].map(b=>({id:b.id,width:b.getBoundingClientRect().width,height:b.getBoundingClientRect().height}))),nativeGeometry,'native rail geometry preserved');
   choices.push({source:id,...result});await popup.close();
  }
  await $('railToolbox').click();assert.equal(await $('aspectToolbox').evaluate(p=>p.open),true,'native single-overlay Overlay action remains operational');
  assert.deepEqual(errors,[]);
  await fs.writeFile(path.join(fixtures,'aspectlock-r43-handoff.json'),JSON.stringify({status:'pass',afterRenderReadiness,choices,errors},null,2));
  return {status:'pass',choices:choices.map(c=>({source:c.source,sha256:c.record.sha256,bytes:c.record.size,seconds:c.record.seconds,frame:c.record.frame})),nativeInsert:'preserved',protectedRenderer:'unchanged'};
 }finally{await context.close();}
};
