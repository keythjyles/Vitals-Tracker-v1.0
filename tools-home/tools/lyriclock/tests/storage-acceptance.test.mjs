import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import {createSong,createBlock,applyChange,getCurrentVersion} from '../core.mjs';
import {contentHash} from '../../../services/previewlock-api/audio-store.mjs';
import {saveLyricSong,readLyricSong,saveLyricRecording,readLyricRecording,createLyricLock} from '../../../services/previewlock-api/lyriclock-store.mjs';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
function storage() {
 const files=new Map();let seq=0;
 const actual=path=>path.startsWith('id:')?path.slice(3):path;
 const meta=path=>{path=actual(path);const file=files.get(path);return file?{id:'id:'+path,rev:file.rev,size:file.bytes.length,content_hash:contentHash(file.bytes),path_display:path}:null;};
 return {files,
  async folder(){return {};}, async meta(path){return meta(path);},
  async read(path){const file=files.get(actual(path));return file?{rev:file.rev,data:JSON.parse(file.bytes.toString())}:null;},
  async readBinary(path){return files.get(actual(path))?.bytes;},
  async list(folder){return {entries:[...files.keys()].filter(path=>path.startsWith(folder+'/')&&!path.slice(folder.length+1).includes('/')).map(path=>({'.tag':'file',name:path.split('/').at(-1)}))};},
  async write(path,bytes,revision){
   // Every caller can observe the same preceding read; only the atomic commit wins.
   await Promise.resolve();
   const prior=files.get(path);
   if((prior?.rev||undefined)!==revision)throw Object.assign(Error('fixture revision conflict'),{status:409});
   files.set(path,{bytes:Buffer.from(bytes),rev:'rev-'+(++seq)});return meta(path);
  },
 };
}
const songFixture=()=>createSong({title:'Private independent fixture',blocks:[createBlock('Vocal tag','A movable idea.') ]});
const input=(song,requestId,revision=null)=>({song,requestId,expectedRevision:revision});

test('independent: concurrent edits cannot silently overwrite either device state',async()=>{
 const db=storage();const original=songFixture();
 const saved=await saveLyricSong(db,input(original,'independent-initial-save-0001'));
 const blockId=getCurrentVersion(original).blocks[0].id;
 const left=applyChange(original,{type:'editText',blockId,text:'Device left revision.'});
 const right=applyChange(original,{type:'editText',blockId,text:'Device right revision.'});
 const writes=await Promise.allSettled([saveLyricSong(db,input(left,'independent-left-device-0001',saved.revision)),saveLyricSong(db,input(right,'independent-right-device-0001',saved.revision))]);
 assert.equal(writes.filter(x=>x.status==='fulfilled').length,1);
 const rejected=writes.find(x=>x.status==='rejected');assert.equal(rejected.reason.status,409);
 const durable=(await readLyricSong(db,original.id)).song;
 assert.ok(['Device left revision.','Device right revision.'].includes(getCurrentVersion(durable).blocks[0].text));
 assert.equal(durable.journal.length,1);
 assert.equal(getCurrentVersion(left).blocks[0].text,'Device left revision.');assert.equal(getCurrentVersion(right).blocks[0].text,'Device right revision.');
});

test('independent: server rejects forged locked-master overwrite and journal truncation',async()=>{
 const db=storage();let song=songFixture();song=applyChange(song,{type:'lockVersion'});
 const saved=await saveLyricSong(db,input(song,'independent-lock-save-0001'));
 const forged=structuredClone(song);forged.versions[0].name='Forged master';
 const event=structuredClone(forged.journal.at(-1));event.id='forged-extra-event';event.seq++;forged.journal.push(event);
 await assert.rejects(saveLyricSong(db,input(forged,'independent-lock-forgery-0001',saved.revision)),error=>error.status===409&&/locked/.test(error.message));
 const truncated=structuredClone(song);truncated.journal=[];
 await assert.rejects(saveLyricSong(db,input(truncated,'independent-truncate-0001',saved.revision)),error=>error.status===409);
 assert.deepEqual((await readLyricSong(db,song.id)).song,song);
});

test('independent: partial backup retry retains save identity, song and journal, and stops after verification',async()=>{
 const db=storage(),song=songFixture(),request=input(song,'independent-partial-save-0001');
 const saved=await saveLyricSong(db,request);
 assert.equal(saved.storage.drive.verified,false);assert.equal(saved.storage.status,'partial');
 let mirrors=0;const drive={async mirror(info){mirrors++;return {verified:true,id:'fixture-private-drive',sha256:hash(info.bytes),bytes:info.bytes.length};}};
 const recovered=await saveLyricSong(db,request,drive);
 assert.equal(recovered.storage.drive.verified,true);assert.equal(recovered.storage.status,'verified');assert.deepEqual(recovered.song,song);assert.equal(mirrors,1);
 const repeated=await saveLyricSong(db,request,drive);
 assert.equal(mirrors,1);assert.deepEqual(repeated.song,song);
});

test('independent: saved initial replay source cannot be rewritten behind an unchanged journal prefix',async()=>{
 const db=storage();let song=songFixture();const saved=await saveLyricSong(db,input(song,'independent-history-base-0001'));
 song=applyChange(song,{type:'editText',blockId:getCurrentVersion(song).blocks[0].id,text:'A legitimate later draft.'});
 song.historyBase.title='Silently replaced initial source';
 await assert.rejects(saveLyricSong(db,input(song,'independent-history-forgery-0001',saved.revision)),error=>error.status===409);
});

test('independent: actual recording bytes reopen only against their immutable song/version/block target',async()=>{
 const db=storage();let song=songFixture();const version=getCurrentVersion(song);
 const bytes=Buffer.alloc(48);bytes.write('RIFF');bytes.writeUInt32LE(40,4);bytes.write('WAVEfmt ',8);bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);bytes.writeUInt32LE(8000,24);bytes.writeUInt32LE(16000,28);bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);bytes.write('data',36);bytes.writeUInt32LE(4,40);bytes.writeInt16LE(900,44);bytes.writeInt16LE(-900,46);
 const recording={songId:song.id,id:'independent-recording-id',versionId:version.id,blockId:version.blocks[0].id,name:'Guide take',mimeType:'audio/wav',bytes,sha256:hash(bytes)};
 song=applyChange(song,{type:'attachRecording',blockId:recording.blockId,recording:{...recording,bytes:bytes.length}});
 await saveLyricSong(db,input(song,'independent-audio-song-0001'));
 const saved=await saveLyricRecording(db,recording);assert.equal(saved.persisted,true);
 assert.deepEqual((await readLyricRecording(db,{songId:song.id,id:recording.id})).bytes,bytes);
 await assert.rejects(saveLyricRecording(db,{...recording,blockId:null}),error=>error.status===409);
 const corrupt=Buffer.from(bytes);corrupt[44]=1;
 await assert.rejects(saveLyricRecording(db,{...recording,bytes:corrupt,sha256:hash(corrupt)}),error=>error.status===409);
 assert.deepEqual((await readLyricRecording(db,{songId:song.id,id:recording.id})).bytes,bytes);
});

test('independent: exact declared recordings can finish backup after master lock and block archival',async()=>{
 for(const archived of [false,true]){
  const db=storage();let song=songFixture();const version=getCurrentVersion(song),blockId=version.blocks[0].id;
  const bytes=Buffer.alloc(48);bytes.write('RIFF');bytes.writeUInt32LE(40,4);bytes.write('WAVEfmt ',8);bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);bytes.writeUInt32LE(8000,24);bytes.writeUInt32LE(16000,28);bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);bytes.write('data',36);bytes.writeUInt32LE(4,40);bytes.writeInt16LE(900,44);bytes.writeInt16LE(-900,46);
  const recording={songId:song.id,id:'independent-offline-take',versionId:version.id,blockId,name:'Original offline guide',mimeType:'audio/wav',sha256:hash(bytes),bytes:bytes.length};
  song=applyChange(song,{type:'attachRecording',blockId,recording});
  if(archived)song=applyChange(song,{type:'archiveBlock',blockId});
  song=applyChange(song,{type:'lockVersion'});
  await saveLyricSong(db,input(song,'independent-offline-lock-0001'));
  const before=structuredClone(song);
  assert.equal((await saveLyricRecording(db,{...recording,bytes})).persisted,true);
  assert.deepEqual((await readLyricSong(db,song.id)).song,before,'Finishing declared audio must not mutate locked master');
  assert.deepEqual((await readLyricRecording(db,{songId:song.id,id:recording.id})).bytes,bytes);
  await assert.rejects(saveLyricRecording(db,{...recording,id:'undeclared-late-recording',bytes}),error=>error.status===409);
  await assert.rejects(saveLyricRecording(db,{...recording,name:'Changed locked name',bytes}),error=>error.status===409);
 }
});

test('independent: actual API handler rejects anonymous, support-worker and cross-origin song access before storage',async()=>{
 let tokens=0;
 const api=createLyricLock({authenticate:req=>req.headers.authorization==='fixture-owner'?{kind:'owner'}:req.headers.authorization?{kind:'worker'}:null,getToken:async()=>{tokens++;return 'fixture';},storeFactory:()=>storage()});
 async function call(path,headers={}){const req=Readable.from([]);req.method='GET';req.headers=headers;const res={writeHead(status,values){this.status=status;this.headers=values;},end(bytes){this.body=bytes;}};assert.equal(await api.route(req,res,new URL(path,'https://gs-previewlock-api.onrender.com')),true);return res;}
 assert.equal((await call('/api/lyriclock/songs')).status,401);
 assert.equal((await call('/api/lyriclock/songs',{authorization:'fixture-support'})).status,401);
 assert.equal((await call('/api/lyriclock/songs',{authorization:'fixture-owner',origin:'https://unrelated.invalid'})).status,403);
 assert.equal(tokens,0);
 const valid=await call('/api/lyriclock/songs',{authorization:'fixture-owner',origin:'https://gs-previewlock-api.onrender.com'});
 assert.equal(valid.status,200);assert.equal(valid.headers['cache-control'],'private, no-store');assert.equal(valid.headers['access-control-allow-origin'],undefined);assert.equal(tokens,1);
});
