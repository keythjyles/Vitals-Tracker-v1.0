/* Independent runtime acceptance. Run in existing GitHub Actions browser worker.
 * The managed Work executor must use its documented CUA/preview route instead.
 * All song/audio material here is synthetic; provider requests are isolated fixtures.
 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const {createHash}=require('node:crypto');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
function wavFixture(){const b=Buffer.alloc(48);b.write('RIFF');b.writeUInt32LE(40,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(4,40);b.writeInt16LE(900,44);b.writeInt16LE(-900,46);return b;}
const root=path.resolve(__dirname,'../../../..');
const evidence=process.env.LYRICLOCK_EVIDENCE_DIR||'/tmp/lyriclock-evidence';
const output={schema:'GS-LyricLock-Independent-QC-1',at:new Date().toISOString(),mode:'real browser; isolated provider fixture',checks:[],defects:[],limits:['No real provider uploads, original Bent Nails text or physical-phone/microphone claim.']};
const passed=(name,details={})=>{output.checks.push({name,status:'PASS',...details});console.log('PASS '+name);};
async function serve(){
 const server=http.createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,'http://fixture'),relative=decodeURIComponent(u.pathname).replace(/^\//,'');
   const filename=path.resolve(root,relative+(u.pathname.endsWith('/')?'index.html':''));
   if(!filename.startsWith(root+path.sep)){res.writeHead(403);res.end();return;}
   const bytes=await fs.readFile(filename),ext=path.extname(filename);
   res.writeHead(200,{'content-type':({'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json'})[ext]||'application/octet-stream','cache-control':'no-store'});res.end(bytes);
  }catch{res.writeHead(404);res.end('Fixture source unavailable');}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 return {server,url:'http://127.0.0.1:'+server.address().port};
}
function cloudFixture(){return {songs:new Map(),recordings:new Map(),writes:[],errors:[],sequence:0,dropNextSave:false,available:true};}
async function wireCloud(context,cloud){
 await context.route('**/api/lyriclock/**',async route=>{
  try{
  const request=route.request(),url=new URL(request.url()),method=request.method();
  const reply=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  if(!cloud.available)return route.abort('failed');
  if(url.pathname.endsWith('/status'))return reply({connected:true,driveAvailable:true,version:1,connect:'/command/'});
  if(url.pathname.endsWith('/songs'))return reply({songs:[...cloud.songs.values()].map(({song,revision})=>({id:song.id,title:song.title,artist:song.artist,author:song.author,collection:song.collection,version:song.versions.find(v=>v.id===song.currentVersionId).label,archived:!!song.archivedAt,revision}))});
  if(url.pathname.endsWith('/song')){
   if(method==='GET'){const stored=cloud.songs.get(url.searchParams.get('id'));return stored?reply({...stored,persisted:true}):reply({error:'Fixture song missing'},404);}
   const input=request.postDataJSON(),old=cloud.songs.get(input.song.id);
   cloud.writes.push({id:input.song.id,requestId:input.requestId,expectedRevision:input.expectedRevision,events:input.song.journal.length});
   if(old?.requestId===input.requestId){assert.deepEqual(input.song,old.song);return reply({...old,persisted:true});}
   if((input.expectedRevision??input.rev??null)!==(old?.revision??null))return reply({error:'Fixture optimistic-concurrency conflict'},409);
   const bytes=Buffer.from(JSON.stringify(input.song));
   const storage={primary:'drive',status:'verified',drive:{verified:true,id:'fixture-private-drive',bytes:bytes.length,sha256:hash(bytes)},dropbox:{verified:true,id:'fixture-private-backup',bytes:bytes.length,sha256:hash(bytes)}};
   const stored={song:structuredClone(input.song),revision:'fixture-rev-'+(++cloud.sequence),storage,requestId:input.requestId};stored.rev=stored.revision;
   cloud.songs.set(input.song.id,stored);
   if(cloud.dropNextSave){cloud.dropNextSave=false;return route.abort('failed');}
   return reply({...stored,persisted:true});
  }
  if(url.pathname.endsWith('/recording')){
   const key=url.searchParams.get('songId')+'/'+url.searchParams.get('id');
   if(method==='GET'){const saved=cloud.recordings.get(key);return saved?route.fulfill({contentType:saved.mimeType,body:saved.bytes}):reply({error:'Fixture audio missing'},404);}
   const info=JSON.parse(decodeURIComponent(request.headers()['x-lyriclock-info']||'%7B%7D')),bytes=request.postDataBuffer();
   assert.equal(hash(bytes),info.sha256,'Uploaded recording is not byte-identical to declared original');
   const song=cloud.songs.get(url.searchParams.get('songId'))?.song,selected=song?.versions.find(v=>v.id===info.versionId),target=info.blockId?[...(selected?.blocks||[]),...(selected?.archivedBlocks||[])].find(b=>b.id===info.blockId):selected;
   const reference=target?.recordings.find(r=>[r.id,r.assetId,r.sourceRecordingId].includes(url.searchParams.get('id'))&&r.sha256===info.sha256&&r.bytes===bytes.length);
   assert.ok(reference,'Browser uploaded audio before declaring its exact target and bytes');
   if(selected.status==='LOCKED'&&reference.name!==info.name)return reply({error:'Locked reference name must remain exact'},409);
   const recording={...info,id:url.searchParams.get('id'),songId:url.searchParams.get('songId'),mimeType:request.headers()['content-type'],bytes:bytes.length,storage:{primary:'drive',status:'verified',drive:{verified:true},dropbox:{verified:true}}};
   cloud.recordings.set(key,{...recording,bytes});
   return reply({persisted:true,recording});
  }
  if(url.pathname.endsWith('/recording-info')){const stored=cloud.recordings.get(url.searchParams.get('songId')+'/'+url.searchParams.get('id'));return stored?reply({recording:{...stored,bytes:stored.bytes.length},persisted:true}):reply({error:'Fixture audio missing'},404);}
  return reply({error:'Unexpected fixture API '+url.pathname},404);
  }catch(error){cloud.errors.push({message:error.message,stack:error.stack});return route.fulfill({status:500,contentType:'application/json',body:JSON.stringify({error:'Independent fixture assertion: '+error.message})});}
 });
}
async function readLocal(page){
 await page.waitForFunction(()=>window.lyriclockDiagnostics?.().pendingLocal===0);
 return page.evaluate(()=>new Promise((resolve,reject)=>{const request=indexedDB.open('gs-lyriclock-r1',1);request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,r=db.transaction('songs').objectStore('songs').get(window.lyriclockDiagnostics().songId);r.onerror=()=>reject(r.error);r.onsuccess=()=>{resolve(r.result);db.close();};};}));
}
async function readAllLocal(page){return page.evaluate(()=>new Promise((resolve,reject)=>{const request=indexedDB.open('gs-lyriclock-r1',1);request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,r=db.transaction('songs').objectStore('songs').getAll();r.onerror=()=>reject(r.error);r.onsuccess=()=>{resolve(r.result);db.close();};};}));}
const version=record=>record.song.versions.find(v=>v.id===record.song.currentVersionId);
const block=(page,id)=>page.locator('.block[data-block-id="'+id+'"]');
async function detail(page,id){const summary=page.locator('#'+id+'>summary');if(!await page.locator('#'+id).evaluate(el=>el.open))await summary.click();}
async function settings(row){const details=row.locator('details').first();if(!await details.evaluate(el=>el.open))await details.locator('summary').click();}
async function form(page,values){await page.locator('#formSheet').waitFor({state:'visible'});for(const[name,value]of Object.entries(values)){const field=page.locator('#actionForm [name="'+name+'"]');if(await field.evaluate(el=>el.tagName==='SELECT'))await field.selectOption(value);else await field.fill(String(value));}await page.locator('#actionForm button[type=submit]').click();await page.locator('#formSheet').waitFor({state:'hidden'});}
async function clean(page){await page.locator('#previewButton').click();const text=await page.locator('#cleanLyrics').inputValue();await page.locator('[data-close=previewSheet]').click();return text;}
async function saved(page){await page.waitForFunction(()=>{const d=window.lyriclockDiagnostics?.();return d&&!d.cloudPending&&!d.pendingLocal;},null,{timeout:20000});}
async function layout(page,width){await page.setViewportSize({width,height:900});const result=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,targets:[...document.querySelectorAll('.primary-actions button,.block-controls button')].filter(el=>el.getClientRects().length).map(el=>({name:el.getAttribute('aria-label')||el.textContent,height:el.getBoundingClientRect().height,width:el.getBoundingClientRect().width})),unlabelled:[...document.querySelectorAll('input:not([type=hidden]),select,textarea')].filter(el=>el.getClientRects().length&&!el.getAttribute('aria-label')&&!el.labels?.length).map(el=>el.id)}));assert.ok(result.scroll<=width+1,'Horizontal page scrolling at '+width+': '+result.scroll);assert.ok(result.targets.every(t=>t.height>=44&&t.width>=44),'Undersized primary touch target at '+width);assert.deepEqual(result.unlabelled,[]);return result;}

(async()=>{
 await fs.mkdir(evidence,{recursive:true});
 const source=await serve(),cloud=cloudFixture();let browser,context,page;
 try{
  browser=await chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']});
  context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
  await context.grantPermissions(['microphone','clipboard-read','clipboard-write'],{origin:source.url});
  await wireCloud(context,cloud);page=await context.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(source.url+'/tools-home/tools/lyriclock/');await page.locator('body[data-ready=true]').waitFor();
  assert.match(await page.title(),/LyricLock.*GS-TOOL-LYRICLOCK.*R1/);assert.equal(await page.locator('#artist').inputValue(),'Glasco');assert.equal(await page.locator('#author').inputValue(),'Glasco');
  await detail(page,'songDetails');await page.locator('#songTitle').fill('Independent acceptance song');
  const initial=await readLocal(page),songId=initial.id,firstId=version(initial).blocks[0].id;
  const text='“He” kept His promise.\n\nI’d call him Father — spellingg stays.';
  const editor=block(page,firstId).locator('textarea.lyric-editor');await editor.fill(text);await editor.press('Control+End');await editor.pressSequentially('Z');await editor.press('Backspace');
  await page.evaluate(()=>navigator.clipboard.writeText('\nPasted exact words.'));await editor.press('Control+V');
  const afterInput=await readLocal(page);assert.equal(version(afterInput).blocks[0].text,text+'\nPasted exact words.');
  const inputTypes=afterInput.song.journal.filter(e=>e.type==='editText').map(e=>e.inputType);assert.ok(inputTypes.includes('deleteContentBackward'));assert.ok(inputTypes.includes('insertFromPaste'));
  passed('Actual typing, deletion, paste and exact Unicode text journal',{events:afterInput.song.journal.length,inputTypes});
  await page.locator('#viewButton').click();await page.locator('#showAnalysis').check();
  const line=block(page,firstId).locator('.line-metrics li').first();await line.locator('[data-syllables]').fill('9');await line.locator('[data-annotation]').fill('Triplet; sustain the final syllable.');
  const overridden=await readLocal(page);assert.equal(version(overridden).blocks[0].lines[0].syllables,9);assert.equal(version(overridden).blocks[0].text,text+'\nPasted exact words.');
  assert.ok(!(await clean(page)).includes('Triplet'));
  await page.locator('#previewButton').click();const copiedLyric=await page.locator('#cleanLyrics').inputValue();await page.locator('#copyLyrics').click();assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),copiedLyric);await page.locator('#exportFormat').selectOption('performance');assert.ok((await page.locator('#cleanLyrics').inputValue()).includes('Triplet; sustain'));await page.locator('#exportFormat').selectOption('plain');await page.locator('[data-close=previewSheet]').click();
  passed('Manual count and phrasing preserve lyric and stay out of clean export');
  const row=block(page,firstId);await row.getByRole('button',{name:'Record guide',exact:true}).click();await page.locator('#recordName').fill('Independent vocal guide');await page.locator('#startRecorder').click();
  await page.waitForFunction(()=>/^Recording\./.test(document.querySelector('#recordStatus').textContent));await page.waitForTimeout(1300);await page.locator('#stopRecorder').click();await page.waitForFunction(()=>window.lyriclockDiagnostics().recorder==='idle'&&document.querySelector('#recordStatus').textContent.includes('captured'));await page.locator('#closeRecorder').click();
  const recorded=await readLocal(page);assert.equal(version(recorded).blocks[0].recordings.length,1);let take=version(recorded).blocks[0].recordings[0];assert.equal(take.blockId,firstId);assert.ok(take.bytes>0&&take.sha256);
  passed('Real browser MediaRecorder encodes, stops and retains stable block recording',{bytes:take.bytes,mimeType:take.mimeType});
  await row.getByText('Performance notes & recordings',{exact:true}).click();let fileChooser=page.waitForEvent('filechooser');await row.locator('.recording').first().getByRole('button',{name:'Replace',exact:true}).click();await(await fileChooser).setFiles({name:'Independent replacement.wav',mimeType:'audio/wav',buffer:wavFixture()});
  await page.waitForFunction(id=>document.querySelector('.block[data-block-id="'+id+'"] .recording strong')?.textContent==='Independent replacement.wav',firstId);let audioState=await readLocal(page);const oldTake=take;take=version(audioState).blocks[0].recordings[0];assert.notEqual(take.id,oldTake.id);assert.equal(take.previous.id,oldTake.id);assert.equal(take.sha256,hash(wavFixture()));
  fileChooser=page.waitForEvent('filechooser');await row.getByRole('button',{name:'Attach audio',exact:true}).click();await(await fileChooser).setFiles({name:'Independent alternate.wav',mimeType:'audio/wav',buffer:wavFixture()});
  await page.waitForFunction(id=>document.querySelector('.block[data-block-id="'+id+'"]')?.querySelectorAll('.recording').length===2,firstId);audioState=await readLocal(page);assert.equal(version(audioState).blocks[0].recordings.length,2);await row.getByText('Performance notes & recordings',{exact:true}).click();await row.locator('.recording').last().getByRole('button',{name:'Rename',exact:true}).click();await form(page,{name:'Renamed harmony idea'});
  await row.getByText('Performance notes & recordings',{exact:true}).click();await row.locator('.recording').last().getByRole('button',{name:'Remove',exact:true}).click();audioState=await readLocal(page);assert.equal(version(audioState).blocks[0].recordings.length,1);await page.locator('#undo').click();audioState=await readLocal(page);assert.equal(version(audioState).blocks[0].recordings.length,2);assert.equal(version(audioState).blocks[0].recordings[1].name,'Renamed harmony idea');
  passed('Actual recording replacement, multiple attachments, rename, remove and undo retain media identity');
  await page.locator('#addBlock').click();await form(page,{type:'Chorus',name:'Closing chorus'});
  let rec=await readLocal(page);const secondId=version(rec).blocks.find(b=>b.id!==firstId).id;await block(page,secondId).locator('textarea.lyric-editor').fill('This chorus stays optional.');
  await block(page,firstId).locator('[data-action=down]').click();rec=await readLocal(page);assert.equal(version(rec).blocks[1].id,firstId);assert.equal(version(rec).blocks[1].recordings[0].id,take.id);
  await block(page,firstId).locator('.block-name').click();await block(page,secondId).locator('.block-name').click();
  await page.evaluate(()=>{window.__lyriclockDragEvents=[];for(const type of ['dragstart','drop','dragend'])document.addEventListener(type,event=>window.__lyriclockDragEvents.push({type,target:event.target?.className,blockId:event.target?.closest('.block')?.dataset.blockId,payload:event.dataTransfer?.getData('text/x-lyriclock-block'),types:[...(event.dataTransfer?.types||[])]}),true);});
  await block(page,firstId).locator('.block-drag').dragTo(block(page,secondId).locator('.block-name'));await page.waitForFunction(id=>document.querySelector('#blocks .block')?.dataset.blockId===id,firstId,{timeout:5000});rec=await readLocal(page);assert.equal(version(rec).blocks[0].id,firstId);
  await block(page,firstId).locator('.block-name').click();await block(page,secondId).locator('.block-name').click();passed('Accessible reorder and actual drag/drop preserve stable recordings');
  const beforeCollapse=await clean(page);await block(page,firstId).locator('.block-name').click();assert.equal(await clean(page),beforeCollapse);await block(page,firstId).locator('.block-name').click();
  await block(page,secondId).locator('[data-action=hide]').click();assert.ok(!(await clean(page)).includes('This chorus stays optional.'));rec=await readLocal(page);assert.equal(version(rec).blocks.find(b=>b.id===secondId).included,false);
  await block(page,secondId).locator('[data-action=hide]').click();passed('Collapse retains export; Hide from Arrangement excludes and recovers');
  await page.locator('#previewButton').click();await page.locator('#previewSheet details>summary').click();await page.locator('#exportBlocks input[value="'+firstId+'"]').check();const selectedLyric=await page.locator('#cleanLyrics').inputValue();assert.ok(selectedLyric.includes('“He” kept His promise.'));assert.ok(!selectedLyric.includes('This chorus stays optional.'));await page.locator('[data-close=previewSheet]').click();passed('One-touch clipboard, performance mode and selected-block clean export are accurate');
  await settings(block(page,firstId));await block(page,firstId).locator('[data-action=duplicate]').click();rec=await readLocal(page);const copyId=version(rec).blocks[1].id;assert.notEqual(copyId,firstId);
  const copy=block(page,copyId);await copy.locator('textarea.lyric-editor').fill('First split line.\nSecond split line.');await copy.locator('textarea.lyric-editor').evaluate(el=>{el.focus();el.setSelectionRange(18,18);});await settings(copy);await copy.locator('[data-action=split]').click();rec=await readLocal(page);assert.equal(version(rec).blocks.length,4);
  await settings(block(page,copyId));await block(page,copyId).locator('[data-action=merge]').click();rec=await readLocal(page);assert.equal(version(rec).blocks.length,3);assert.ok(version(rec).blocks.find(b=>b.id===copyId).text.includes('Second split line.'));
  await settings(block(page,copyId));await block(page,copyId).locator('[data-action=delete]').click();rec=await readLocal(page);assert.equal(version(rec).blocks.length,2);await detail(page,'recoveryPanel');await page.locator('#archivedBlocks').getByRole('button',{name:'Recover block'}).last().click();rec=await readLocal(page);assert.ok(version(rec).blocks.some(b=>b.id===copyId));
  passed('Duplicate, cursor split, merge, archive and recovery execute in actual UI');
  await saved(page);const journalBeforeReload=rec.song.journal.length;await page.reload();await page.locator('body[data-ready=true]').waitFor();rec=await readLocal(page);assert.equal(rec.id,songId);assert.ok(rec.song.journal.length>=journalBeforeReload);assert.equal(version(rec).blocks.find(b=>b.id===firstId).text,text+'\nPasted exact words.');
  const restoredBlockIds=version(rec).blocks.map(b=>b.id);await page.locator('#undo').click();const undone=await readLocal(page);assert.ok(!version(undone).blocks.some(b=>b.id===copyId));await page.locator('#redo').click();rec=await readLocal(page);assert.deepEqual(version(rec).blocks.map(b=>b.id),restoredBlockIds);
  passed('Reload recovers exact song/history and durable undo/redo remains usable');
  await detail(page,'versionsPanel');await page.locator('#lockMaster').click();await form(page,{name:'FINAL / LOCKED'});rec=await readLocal(page);const masterId=rec.song.masterVersionId,master=structuredClone(version(rec));assert.equal(master.status,'LOCKED');assert.equal(await block(page,firstId).locator('textarea.lyric-editor').getAttribute('readonly'),'');assert.equal(await page.locator('#addBlock').isDisabled(),true);
  await page.locator('#newVersion').click();await form(page,{label:'v1.1',name:'Experimental arrangement',kind:'arrangement'});await block(page,secondId).locator('[data-action=hide]').click();rec=await readLocal(page);assert.deepEqual(rec.song.versions.find(v=>v.id===masterId),master);assert.equal(version(rec).provenance.sourceVersionId,masterId);
  await page.locator('#versionSelect').selectOption(masterId);await detail(page,'songDetails');await page.locator('#saveAs').click();await form(page,{title:'Independent locked-master copy'});rec=await readLocal(page);assert.notEqual(rec.id,songId);assert.equal(version(rec).title,'Independent locked-master copy');assert.equal(version(rec).status,'DRAFT');assert.deepEqual(rec.song.versions.find(v=>v.id===masterId),master);
  passed('Locked master protection, separate experiment and Save As preserve source exactly');
  // A successful write with a lost response must retry the same durable request.
  await saved(page);cloud.dropNextSave=true;await block(page,firstId).locator('textarea.lyric-editor').fill('A later copied draft with an uncertain save response.');await page.locator('#saveSong').click();await page.waitForFunction(()=>window.lyriclockDiagnostics().cloudPending===true);await page.locator('#saveSong').click();await saved(page);rec=await readLocal(page);assert.equal(rec.conflict,false);const writes=cloud.writes.filter(w=>w.id===rec.id);assert.ok(writes.some((w,i)=>i>0&&w.requestId===writes[i-1].requestId),'Uncertain save did not retain its request identity');
  passed('Uncertain successful cloud save retries idempotently without false conflict');
  const copySongId=rec.id;const secondContext=await browser.newContext({viewport:{width:430,height:900},hasTouch:true});await wireCloud(secondContext,cloud);const secondPage=await secondContext.newPage();await secondPage.goto(source.url+'/tools-home/tools/lyriclock/?song='+encodeURIComponent(copySongId));await secondPage.locator('body[data-ready=true]').waitFor();assert.equal((await readLocal(secondPage)).id,copySongId,'A direct song URL did not select its requested cloud song');await secondPage.locator('#libraryButton').click();await secondPage.locator('#songList').getByRole('button',{name:'Independent locked-master copy',exact:true}).click();
  await block(secondPage,firstId).locator('textarea.lyric-editor').fill('New cloud edit from a second device.');await secondPage.locator('#saveSong').click();await saved(secondPage);
  await page.locator('#libraryButton').click();await page.locator('#songList').getByRole('button',{name:'Independent acceptance song',exact:true}).click();await page.waitForFunction(id=>window.lyriclockDiagnostics?.().songId===id,songId);assert.equal((await readLocal(page)).id,songId);await page.goto(source.url+'/tools-home/tools/lyriclock/?song='+encodeURIComponent(copySongId));await page.locator('body[data-ready=true]').waitFor();rec=await readLocal(page);assert.equal(rec.id,copySongId,'Direct song URL lost precedence to an unrelated cached selection');assert.equal(version(rec).blocks.find(b=>b.id===firstId).text,'New cloud edit from a second device.');assert.deepEqual(rec.song.versions.find(v=>v.id===masterId),master);
  passed('Clean phone/browser reopen receives the newer exact cloud revision from another device');
  const offline=route=>route.abort('failed');await context.route('**/api/lyriclock/**',offline);const pendingText='Unsent local revision must never be discarded.';await block(page,firstId).locator('textarea.lyric-editor').fill(pendingText);await page.locator('#saveSong').click();await readLocal(page);
  await block(secondPage,firstId).locator('textarea.lyric-editor').fill('A newer remote revision while the phone was offline.');await secondPage.locator('#saveSong').click();await saved(secondPage);
  await context.unroute('**/api/lyriclock/**',offline);await page.locator('#libraryButton').click();await page.locator('#refreshSongs').click();await page.waitForFunction(()=>/conflict|newer|changed/i.test(document.querySelector('#saveStatus').textContent+' '+document.querySelector('#notice').textContent));const conflicted=await readLocal(page);assert.equal(version(conflicted).blocks.find(b=>b.id===firstId).text,pendingText);
  const conflictSongId=conflicted.id;await page.locator('#songList').getByRole('button',{name:'Independent locked-master copy',exact:true}).click();await page.waitForFunction(({id,text})=>document.querySelector('.block[data-block-id="'+id+'"] textarea.lyric-editor')?.value===text,{id:firstId,text:'A newer remote revision while the phone was offline.'});rec=await readLocal(page);assert.equal(rec.id,conflictSongId);const preserved=await readAllLocal(page);assert.ok(preserved.some(r=>r.id!==conflictSongId&&r.song.versions.some(v=>v.blocks.some(b=>b.text===pendingText))),'Opening newer cloud work discarded the pending local edit');
  await secondContext.close();passed('Pending local/cloud conflict preserves a separate recovery song before reopening newer remote work');
  await detail(page,'recoveryPanel');await page.locator('#openHistory').click();assert.ok(await page.locator('#historyList li').count()>5);await page.locator('#historyList li[data-seq="0"]').getByRole('button',{name:'Restore this point'}).click();rec=await readLocal(page);assert.equal(version(rec).status,'DRAFT');assert.equal(version(rec).provenance.historySeq,0);assert.deepEqual(rec.song.versions.find(v=>v.id===masterId),master);
  passed('Visible complete journal restores an earlier point as a separate draft');
  const layouts=[];for(const width of [320,390,430,1280]){layouts.push(await layout(page,width));await page.screenshot({path:path.join(evidence,'lyriclock-'+width+'.png'),fullPage:true});}
  await page.locator('#viewButton').click();await page.locator('#textSize').selectOption('200');layouts.push(await layout(page,320));
  await page.keyboard.press('Tab');assert.ok(await page.evaluate(()=>document.activeElement!==document.body));passed('Mobile/desktop high-contrast layout, labels, text scaling and primary touch targets',{layouts});
  assert.deepEqual(errors,[]);assert.deepEqual(cloud.errors,[]);passed('Application executes without uncaught browser script errors');
  output.result='PASS';output.appHashes={};for(const name of ['index.html','app.mjs','core.mjs','local.mjs','recorder.mjs','lyriclock.css'])output.appHashes[name]=hash(await fs.readFile(path.join(root,'tools-home/tools/lyriclock',name)));
 }catch(error){output.result='FAIL';output.defects.push({message:error.message,stack:error.stack,...(cloud.errors.length?{fixtureErrors:cloud.errors}:{})});output.cloudWrites=cloud.writes;output.browserPages=[];if(browser)for(const ctx of browser.contexts())for(const activePage of ctx.pages())output.browserPages.push(await activePage.evaluate(()=>({url:location.href,diagnostics:window.lyriclockDiagnostics?.(),notice:document.querySelector('#notice')?.textContent,saveStatus:document.querySelector('#saveStatus')?.textContent,cloudDetails:document.querySelector('#cloudDetails')?.textContent})).catch(()=>null));if(page){output.dragDiagnostics=await page.evaluate(()=>({events:window.__lyriclockDragEvents||[],order:[...document.querySelectorAll('#blocks .block')].map(el=>el.dataset.blockId),notice:document.querySelector('#notice')?.textContent,saveStatus:document.querySelector('#saveStatus')?.textContent})).catch(()=>null);await page.screenshot({path:path.join(evidence,'failure.png'),fullPage:true}).catch(()=>{});}console.error(error);if(cloud.errors.length)console.error(JSON.stringify(cloud.errors));console.error(JSON.stringify({drag:output.dragDiagnostics,pages:output.browserPages,writes:output.cloudWrites.slice(-8)}));process.exitCode=1;}
 finally{await fs.writeFile(path.join(evidence,'independent-browser.json'),JSON.stringify(output,null,2));await context?.close().catch(()=>{});await browser?.close().catch(()=>{});await new Promise(resolve=>source.server.close(resolve));}
})();
