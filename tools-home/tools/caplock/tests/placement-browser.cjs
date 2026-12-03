const assert=require('node:assert/strict'),fs=require('node:fs/promises');
module.exports=async(browser,base,alphaBytes)=>{
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true}),page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 const id='dad-00bda89167b4f15850aa1c91',root='/Grill Sergeant/JokeLab Productions/'+id,assetId='caption-fixture';let rev=1,session=null,writes=0;
 const caption={id:assetId,role:'caption',name:'original.mp4',path:root+'/captions/'+assetId+'/original.mp4',cuts:{id:'cut-fixture',status:'complete',ranges:[{inFrame:0,outFrame:20},{inFrame:20,outFrame:40},{inFrame:40,outFrame:60}],chroma:{color:'#0a77d4'},clips:[10,2,1].map(number=>({number,frames:20,path:root+'/captions/'+assetId+'/clips/cut-fixture/'+number+'.webm',size:alphaBytes.length}))}};
 const project={id,title:'Pebble fixture',assets:[{id:'bed',role:'bed',name:'source25.mp4',path:root+'/video/source25.mp4'},caption]};
 await page.addInitScript(()=>localStorage.setItem('gs_previewlock_key','disposable-ci-fixture-only'));
 await page.context().route('https://gs-previewlock-api.onrender.com/**',async route=>{const u=new URL(route.request().url()),headers={'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type'};if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});let body,status=200;
  if(u.pathname==='/api/assets')body={entries:project.assets.map(a=>({'.tag':'file',name:a.name,path_display:a.path}))};
  else if(u.pathname==='/api/joke-projects')body={projects:[{id}]};
  else if(u.pathname==='/api/joke-project/caplock'&&route.request().method()==='POST'){const data=JSON.parse(route.request().postData());if(data.rev!==String(rev)){status=409;body={error:'fixture revision conflict'};}else{session=data.session;rev++;writes++;body={rev:String(rev),persisted:true};}}
  else if(u.pathname==='/api/joke-project/caplock')body={project,asset:caption,session,rev:String(rev)};
  else if(u.pathname==='/api/joke-project')body={project,rev:String(rev)};
  else if(u.pathname==='/api/playback')body={url:new URL('/placement-fixture/'+u.searchParams.get('path').split('/').pop(),base).href};
  else{status=400;body={error:'unexpected fixture route '+u.pathname};}
  await route.fulfill({status,headers,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.context().route('**/placement-fixture/**',async route=>{const webm=route.request().url().endsWith('.webm'),bytes=webm?Buffer.from(alphaBytes):await fs.readFile('/tmp/caplock-fixtures/source25.mp4'),match=/bytes=(\d+)-(\d*)/.exec(route.request().headers().range||'');let body=bytes,headers={'accept-ranges':'bytes'},status=200;if(match){const start=+match[1],end=match[2]?Math.min(+match[2],bytes.length-1):bytes.length-1;body=bytes.subarray(start,end+1);headers['content-range']=`bytes ${start}-${end}/${bytes.length}`;status=206;}await route.fulfill({status,headers,contentType:webm?'video/webm':'video/mp4',body});});
 // Explicit saved-project links discover their caption folder; normal launches stay local.
 await page.goto(base+(base.includes('?')?'&':'?')+'project='+id+'&caption='+assetId);await page.waitForFunction(()=>document.querySelector('#editActiveCaption').textContent.includes('1.webm')&&document.querySelectorAll('.media-layer').length===3&&document.querySelector('#video').readyState>=2);
 assert.equal(await page.getByText('Source information',{exact:true}).count(),0);assert.equal(await page.locator('#itemCount').textContent(),'0');assert.equal(await page.locator('#video').evaluate(v=>v.paused),true);
 assert.equal(await page.locator('.media-layer[data-clip-id="cut-fixture-1"]').isVisible(),true);
 const layout=await page.evaluate(()=>{
  const picture=document.querySelector('#viewport').getBoundingClientRect();
  const clock=document.querySelector('.gs-video-reference #clock').getBoundingClientRect();
  const seek=document.querySelector('.gs-player-content>.gs-progress').getBoundingClientRect();
  const rail=document.querySelector('.rail');
  return {clockBelow:clock.top>=picture.bottom,seekGap:seek.top-picture.bottom,seekHeight:seek.height,rail:rail.scrollHeight===rail.clientHeight};
 });
 assert.equal(layout.clockBelow,true);
 assert.ok(layout.seekGap<=2);
 assert.ok(layout.seekHeight<=20);
 assert.equal(layout.rail,true);
 await page.locator('#nextCaption').click();assert.match(await page.locator('#editActiveCaption').textContent(),/2.webm/);assert.equal(await page.locator('#itemCount').textContent(),'0');
 await page.locator('#play').click();await page.waitForTimeout(90);await page.locator('#nextCaption').click();const frozen=await page.locator('#video').evaluate(v=>v.currentTime);await page.waitForTimeout(90);assert.equal(await page.locator('#video').evaluate(v=>v.currentTime),frozen);assert.equal(await page.locator('#video').evaluate(v=>v.paused),true);assert.match(await page.locator('#editActiveCaption').textContent(),/10.webm/);assert.equal(await page.locator('#itemCount').textContent(),'0');
 await page.locator('#previousCaption').click();await page.locator('#previousCaption').click();await page.locator('#editActiveCaption').click();await page.locator('#clipX').fill('37');await page.locator('#applyClip').click();await page.locator('#closeClipProperties').click();await page.locator('#insertCaption').click();await page.waitForFunction(()=>document.querySelector('#placementState').textContent.includes('editable'));
 assert.match(await page.locator('#editActiveCaption').textContent(),/1.webm/);assert.equal(await page.locator('#itemCount').textContent(),'1');assert.equal(await page.locator('#insertCaption').isDisabled(),true);await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('inserted and saved'));
 assert.ok(writes>0);assert.equal(session.clips.find(c=>c.id==='cut-fixture-1').placed,true);assert.equal(session.clips.find(c=>c.id==='cut-fixture-1').x,37);assert.equal(session.clips.filter(c=>c.placed).length,1);
 await page.locator('#nextCaption').click();assert.match(await page.locator('#editActiveCaption').textContent(),/2.webm/);assert.equal(await page.locator('#itemCount').textContent(),'1');await page.waitForFunction(()=>document.querySelector('#saveStatus').textContent.includes('workspace saved in Dropbox'));assert.equal(session.captionSequence.activeId,'cut-fixture-2');
 await page.reload();await page.waitForFunction(()=>document.querySelector('#editActiveCaption').textContent.includes('2.webm')&&document.querySelector('#itemCount').textContent==='1'&&document.querySelector('#playerDock').getAttribute('aria-busy')!=='true'&&document.querySelector('#video').readyState>=2);assert.equal(await page.locator('#video').evaluate(v=>v.paused),true);
 await page.locator('#clipTimeline .item-open').first().click();assert.equal(await page.locator('#clipX').isDisabled(),false);assert.match(await page.locator('#editActiveCaption').textContent(),/1.webm/);assert.equal(await page.locator('.media-layer[data-clip-id="cut-fixture-2"]').isVisible(),false);await page.locator('#clipX').fill('41');await page.locator('#applyClip').click();await page.locator('#closeClipProperties').click();await page.locator('#clearFocus').click();assert.equal(await page.locator('.selected-layer').count(),0);await page.getByRole('button',{name:'Hide 1.webm',exact:true}).click();assert.equal(await page.locator('.media-layer[data-clip-id="cut-fixture-1"]').isVisible(),false);await page.getByRole('button',{name:'Show 1.webm',exact:true}).click();await page.locator('#nextCaption').click();await page.waitForTimeout(1000);assert.equal(session.clips.find(c=>c.id==='cut-fixture-1').x,41);assert.equal(session.clips.find(c=>c.id==='cut-fixture-1').locked,false);if(!await page.locator('#pickerDrawer').isVisible())await page.locator('#dockGrip').click();await page.locator('#railImport').click();
 assert.equal(await page.locator('#savedCaptionControls').evaluate(details=>details.open),false);
 await page.getByText('Saved cloud captions',{exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#captionFolder').textContent.includes('/captions/caption-fixture')&&document.querySelector('#savedCaptionStatus').textContent!=='Loading saved captions…');
 assert.equal(await page.locator('#captionSourcePreview').getAttribute('src'),null);
 await page.getByText('Original animation',{exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#captionSourcePreview').getAttribute('src'));assert.match(await page.locator('#captionFolder').textContent(),/\/captions\/caption-fixture$/);assert.match(await page.locator('#captionComponents').textContent(),/1.webm · 2.webm · 10.webm/);assert.ok(await page.locator('#captionSourcePreview').getAttribute('src'));await page.locator('#closeCaptionImport').click();assert.deepEqual(errors,[]);
 const clipper=await page.context().newPage();await clipper.goto(base.split('?')[0].replace('/caplock/','/previewlock/cloud-test.html')+'?project='+id+'&caption='+assetId);await clipper.waitForFunction(()=>document.querySelector('#launchCaplock')&&!document.querySelector('#launchCaplock').disabled);const popupPromise=clipper.waitForEvent('popup');await clipper.locator('#launchCaplock').click();const popup=await popupPromise;await popup.waitForFunction(()=>document.querySelector('#editActiveCaption')?.textContent.includes('2.webm')&&document.querySelector('#itemCount')?.textContent==='1');assert.match(popup.url(),/v=R9/);assert.match(popup.url(),new RegExp('project='+id));assert.match(popup.url(),new RegExp('caption='+assetId));assert.equal(await popup.locator('#video').evaluate(v=>v.paused),true);await popup.close();await clipper.close();
 console.log(JSON.stringify({captionPlacement:{clipperFinishRestoresMatchingWorkspace:true,defaultFolder:true,sourceAndComponentsLoaded:true,numericOrder:true,firstPreview:true,nextFreezesWithoutInserting:true,reverse:true,explicitInsertPlacesOnlyOne:true,sourceAndPositionsSurviveReload:true,previousRowEditable:true,selectionVisibilityAndPlacementIndependent:true,layout,errors}}));await page.close();
};

