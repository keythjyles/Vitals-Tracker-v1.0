import test from 'node:test';
import assert from 'node:assert/strict';
import {createSong, createBlock, applyChange, getCurrentVersion, exportLyrics, analyse, replaySong, validateSong} from '../core.mjs';

// Synthetic material only: these are not Bent Nails lyrics or an approved master.
const lineA = '“He” kept His promise — I’d call him Father.';
const lineB = 'Leave my spellingg, punctuation… and   spacing alone.';
function songFixture() {
 return createSong({title:'Independent fixture', blocks:[createBlock('Verse', lineA + '\n\n' + lineB), createBlock('Chorus','Repeat the useful words.') ]});
}
const change = (song, action, i = song.journal.length + 1) => applyChange(song, action, {at:new Date(Date.UTC(2026,11,3,18,0,i)).toISOString()});

test('independent: all changing text inputs survive serialization and historical replay exactly', () => {
 let song = songFixture(); const blockId = getCurrentVersion(song).blocks[0].id;
 const texts = [lineA + '\n\n' + lineB + 'x', lineA + '\n\n' + lineB, 'PASTED\n' + lineA + '\n\n' + lineB, 'Speech replaced this line.\n' + lineA + '\n\n' + lineB];
 const inputs = ['insertText','deleteContentBackward','insertFromPaste','insertReplacementText'];
 texts.forEach((text,index) => { song = applyChange(song,{type:'editText',blockId,text},{at:new Date(Date.UTC(2026,11,3,18,0,index)).toISOString(),inputType:inputs[index],data:index===2?'PASTED':null}); });
 song = JSON.parse(JSON.stringify(song)); validateSong(song);
 assert.deepEqual(song.journal.map(x=>x.inputType),inputs);
 texts.forEach((text,index)=>assert.equal(getCurrentVersion(replaySong(song,index+1)).blocks[0].text,text));
 assert.equal(getCurrentVersion(song).blocks[0].text,texts.at(-1));
 assert.ok(song.journal.every(x=>x.at && x.id && x.changes.length));
});

test('independent: collapse is workspace-only while explicit exclusion changes clean export and active totals', () => {
 let song=songFixture(); const block=getCurrentVersion(song).blocks[0];
 const clean=exportLyrics(song), counts=analyse(song);
 song=change(song,{type:'updateBlock',blockId:block.id,changes:{collapsed:true}});
 assert.equal(exportLyrics(song),clean); assert.deepEqual(analyse(song).active,counts.active);
 song=change(song,{type:'updateBlock',blockId:block.id,changes:{included:false}});
 assert.ok(!exportLyrics(song).includes(lineA)); assert.ok(exportLyrics(song).includes('Repeat the useful words.'));
 assert.deepEqual(analyse(song).all,counts.all); assert.ok(analyse(song).active.words<counts.active.words);
 song=change(song,{type:'updateBlock',blockId:block.id,changes:{included:true}});
 assert.equal(exportLyrics(song),clean);
});

test('independent: stable block, recording and manual line counts survive reordering and renaming', () => {
 let song=songFixture(); const b=getCurrentVersion(song).blocks[0], lineId=b.lines[0].id;
 song=change(song,{type:'lineOverride',blockId:b.id,lineId,syllables:7});
 song=change(song,{type:'lineAnnotation',blockId:b.id,lineId,annotation:'Triplet; hold final syllable'});
 song=change(song,{type:'attachRecording',blockId:b.id,recording:{id:'take-independent',name:'Soft delivery',sha256:'fixture-only'}});
 song=change(song,{type:'moveBlock',blockId:b.id,position:1});
 song=change(song,{type:'updateBlock',blockId:b.id,changes:{name:'Opening memory',type:'Intro'}});
 const result=getCurrentVersion(song).blocks[1];
 assert.equal(result.id,b.id); assert.equal(result.lines[0].id,lineId);
 assert.equal(result.recordings[0].blockId,b.id); assert.equal(result.recordings[0].id,'take-independent');
 assert.equal(analyse(song).perBlock[b.id].linesDetail[0].syllables,7);
 assert.equal(analyse(song).perBlock[b.id].linesDetail[0].confirmed,true);
 assert.ok(!exportLyrics(song).includes('Triplet')); assert.ok(exportLyrics(song,{performance:true}).includes('Triplet'));
 assert.equal(result.text,b.text);
});

test('independent: locked master stays identical through branch metadata, arrangement, undo, redo and history restoration', () => {
 let song=songFixture();
 song=change(song,{type:'lockVersion',name:'FINAL / LOCKED'});
 const masterId=song.masterVersionId, master=structuredClone(getCurrentVersion(song));
 for(const action of [{type:'editText',blockId:master.blocks[0].id,text:'Forbidden'}, {type:'moveBlock',blockId:master.blocks[0].id,position:1}, {type:'updateMetadata',changes:{author:'Forbidden'}}, {type:'undo'}, {type:'redo'}]) assert.throws(()=>change(song,action),/locked/i);
 song=change(song,{type:'createVersion',label:'v1.1',name:'Experimental Arrangement',kind:'arrangement'});
 assert.equal(getCurrentVersion(song).provenance.sourceVersionId,masterId);
 song=change(song,{type:'updateMetadata',changes:{title:'Working title',artist:'Other artist',author:'Other author'}});
 song=change(song,{type:'updateBlock',blockId:master.blocks[0].id,changes:{included:false}});
 song=change(song,{type:'undo'}); song=change(song,{type:'redo'});
 const journalLength=song.journal.length;
 song=change(song,{type:'restorePoint',seq:0,label:'v1.2'});
 assert.ok(song.journal.length>journalLength); assert.equal(getCurrentVersion(song).provenance.historySeq,0);
 assert.deepEqual(song.versions.find(x=>x.id===masterId),master);
 const masterExport=exportLyrics(song,{versionId:masterId,version:true});
 assert.ok(masterExport.includes('Artist: Glasco')); assert.ok(!masterExport.includes('Working title')); assert.ok(masterExport.includes(lineA));
});

test('independent: deleting, recovering and JSON interruption recovery retain prior and later edits', () => {
 let song=songFixture(); const original=getCurrentVersion(song).blocks[0];
 song=change(song,{type:'archiveBlock',blockId:original.id});
 assert.equal(getCurrentVersion(song).archivedBlocks[0].text,original.text);
 song=JSON.parse(JSON.stringify(song));
 song=change(song,{type:'recoverBlock',blockId:original.id});
 assert.equal(getCurrentVersion(song).blocks[0].id,original.id);
 song=change(song,{type:'editText',blockId:original.id,text:'Another revision.'});
 song=JSON.parse(JSON.stringify(song)); song=change(song,{type:'undo'});
 assert.equal(getCurrentVersion(song).blocks[0].text,original.text);
 song=JSON.parse(JSON.stringify(song)); song=change(song,{type:'redo'});
 assert.equal(getCurrentVersion(song).blocks[0].text,'Another revision.');
 assert.equal(song.journal.filter(x=>x.type==='editText').length,1);
 assert.equal(song.journal.at(-1).type,'redo');
});
