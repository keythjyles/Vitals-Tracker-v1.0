const assert=require('node:assert/strict'),fs=require('node:fs/promises'),{createHash}=require('node:crypto');

module.exports=async(browser,base)=>{
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true}),page=await context.newPage(),errors=[];
 const id='dad-media-insert-fixture',folder='/Grill Sergeant/JokeLab Productions/'+id,hash=bytes=>createHash('sha256').update(bytes).digest('hex');
 const bedBytes=await fs.readFile('/tmp/caplock-fixtures/source25.mp4'),videoBytes=await fs.readFile('/tmp/caplock-fixtures/blue-caption.mp4'),soundBytes=await fs.readFile('/tmp/caplock-fixtures/goat.wav');
 let rev=1,uploads=0,workspaceWrites=0;
 const bed={id:'saved-bed',role:'bed',name:'saved-bed.mp4',path:folder+'/video/saved-bed.mp4',size:bedBytes.length,sha256:hash(bedBytes)},project={id,title:'Saved insert fixture',text:'Saved original project.',assets:[bed]},bytesByName=new Map([[bed.name,bedBytes]]);
 page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
 await context.addInitScript(()=>localStorage.setItem('gs_previewlock_key','disposable-media-insert-fixture'));
 await context.route('https://gs-previewlock-api.onrender.com/**',async route=>{
  const request=route.request(),url=new URL(request.url()),headers={'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type'};
  if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
  let body,status=200;
  if(url.pathname==='/api/joke-project')body={project,rev:String(rev)};
  else if(url.pathname==='/api/joke-project/asset'){
   assert.equal(url.searchParams.get('id'),id);const bytes=request.postDataBuffer(),name=url.searchParams.get('name'),role=url.searchParams.get('role');
   assert.ok(bytes.length);assert.ok(['voice','animation'].includes(role));uploads++;bytesByName.set(name,bytes);
   const asset={id:'inserted-'+uploads,name,role,path:folder+'/'+role+'/'+name,size:bytes.length,sha256:hash(bytes)};project.assets.push(asset);body={project,asset,rev:String(++rev)};
  }else if(url.pathname==='/api/joke-project/caplock'&&request.method()==='POST'){
   const data=request.postDataJSON();assert.equal(data.rev,String(rev));assert.equal(data.session.workspace.id,id);project.caplock=data.session;workspaceWrites++;body={project,rev:String(++rev),persisted:true};
  }else if(url.pathname==='/api/playback')body={url:new URL('/cloud-insert-fixture/'+encodeURIComponent(url.searchParams.get('path').split('/').pop()),base).href};
  else if(url.pathname==='/api/assets')body={entries:[],has_more:false};
  else if(url.pathname==='/api/joke-projects')body={projects:[{id,title:project.title}],has_more:false};
  else{status=400;body={error:'Unexpected saved-project fixture route '+url.pathname};}
  await route.fulfill({status,headers,contentType:'application/json',body:JSON.stringify(body)});
 });
 await context.route('**/cloud-insert-fixture/**',async route=>{
  const name=decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop()),bytes=bytesByName.get(name);assert.ok(bytes,'Saved asset must retain its exact uploaded bytes');
  await route.fulfill({contentType:name.endsWith('.png')?'image/png':name.endsWith('.wav')?'audio/wav':'video/mp4',body:bytes});
 });
 try{
  await page.goto(base+'?project='+id);await page.waitForFunction(()=>document.querySelector('#bedName').textContent==='saved-bed.mp4'&&!document.querySelector('#play').disabled);
  assert.equal(uploads,0);await page.locator('#insertCaption').click();assert.equal(uploads,0,'Opening Insert cannot create assets');
  const png=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=80;canvas.height=40;canvas.getContext('2d').fillRect(0,0,40,40);return canvas.toDataURL();});
  await page.locator('#toolboxFiles').setInputFiles([{name:'saved-image.png',mimeType:'image/png',buffer:Buffer.from(png.split(',')[1],'base64')},{name:'saved-video.mp4',mimeType:'video/mp4',buffer:videoBytes},{name:'saved-sound.wav',mimeType:'audio/wav',buffer:soundBytes}]);
  await page.waitForFunction(()=>document.querySelector('#toolboxStatus').textContent.includes('3 files in'));
  assert.equal(uploads,3);
  for(const [index,name]of ['saved-image.png','saved-video.mp4','saved-sound.wav'].entries()){
   if(index)await page.locator('#insertCaption').click();await page.getByRole('button',{name:'Insert '+name,exact:true}).click();await page.waitForFunction(count=>document.querySelector('#itemCount').textContent===String(count),index+1);
  }
  await page.waitForFunction(()=>document.querySelector('#saveStatus').textContent.includes('workspace saved in Dropbox'));
  assert.ok(workspaceWrites>0);assert.equal(project.caplock.version,11);assert.deepEqual(project.caplock.clips.map(c=>c.type),['image','video','audio']);
  assert.ok(project.caplock.clips.every(c=>c.ref.kind==='previewlock'&&c.ref.path.startsWith(folder+'/')));assert.ok(project.caplock.toolbox.every(asset=>asset.sha256===hash(bytesByName.get(asset.ref.name))));
  const before=JSON.stringify(project.caplock.clips);await page.reload();await page.waitForFunction(()=>document.querySelector('#itemCount').textContent==='3'&&document.querySelectorAll('.media-layer').length===3&&document.querySelector('#video').readyState>=2);assert.equal(uploads,3);assert.equal(JSON.stringify(project.caplock.clips),before);
  assert.deepEqual(errors,[]);console.log(JSON.stringify({cloudInsertR39:{sameProject:id,imageVideoSound:true,openingInsertUploads:0,explicitAssetUploads:uploads,workspaceWrites,reloadPreserved:true,errors}}));
 }finally{await context.close();}
};
