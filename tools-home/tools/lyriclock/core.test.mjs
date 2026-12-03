import test from 'node:test';
import assert from 'node:assert/strict';
import {createSong,createBlock,cloneSong,applyChange,getCurrentVersion,exportLyrics,analyse,replaySong,compareVersions,validateSong,blockLabel,estimateSyllables,documentState} from './core.mjs';

function setup(text = 'Keep this line.\nAnd this one.') {
 const block = createBlock('Verse', text), song = createSong({title:'Synthetic acceptance song',blocks:[block]});
 return {song, block};
}
const current = getCurrentVersion;

test('per-input history preserves typing, deletion, paste, autocorrection and voice changes exactly',()=>{
 let {song,block}=setup('');
 const values=['I','I wou','I would','I would sing','I would','I’d sing','I’d sing\nVoice text'];
 const inputs=['insertText','insertText','insertText','insertFromPaste','deleteContentBackward','insertReplacementText','insertFromDictation'];
 values.forEach((text,index)=>{song=applyChange(song,{type:'editText',blockId:block.id,text},{inputType:inputs[index],data:text,at:new Date(1796310000000+index).toISOString()});});
 assert.equal(song.journal.length,values.length);
 values.forEach((text,index)=>assert.equal(current(replaySong(song,index+1)).blocks[0].text,text));
 assert.equal(song.journal[5].inputType,'insertReplacementText');
 const serialized=JSON.parse(JSON.stringify(song));
 validateSong(serialized);
 assert.deepEqual(documentState(replaySong(serialized)),documentState(serialized));
});

test('reorder, rename and duplicate preserve original stable identity and recordings',()=>{
 let {song,block}=setup();
 song=applyChange(song,{type:'attachRecording',blockId:block.id,recording:{id:'recording-guide',name:'Melody idea',assetId:'cloud-byte-id'}});
 song=applyChange(song,{type:'addBlock',block:createBlock('Chorus','Synthetic refrain')});
 song=applyChange(song,{type:'moveBlock',blockId:block.id,position:1});
 song=applyChange(song,{type:'updateBlock',blockId:block.id,changes:{name:'Childhood memory'}});
 assert.equal(current(song).blocks[1].id,block.id);
 assert.equal(current(song).blocks[1].recordings[0].id,'recording-guide');
 song=applyChange(song,{type:'duplicateBlock',blockId:block.id});
 const copy=current(song).blocks[2];
 assert.notEqual(copy.id,block.id);
 assert.equal(copy.text,block.text);
 assert.equal(copy.recordings[0].assetId,'cloud-byte-id');
 assert.notEqual(copy.recordings[0].id,'recording-guide');
});

test('collapse retains clean lyrics while excluded and deleted blocks never leak',()=>{
 let {song,block}=setup('Visible lyrical words.');
 song=applyChange(song,{type:'updateBlock',blockId:block.id,changes:{collapsed:true}});
 song=applyChange(song,{type:'addBlock',block:createBlock('Chorus','Excluded secret words',{included:false})});
 const excluded=current(song).blocks[1];
 song=applyChange(song,{type:'updateNotes',blockId:block.id,notes:{tone:'Private note only'}});
 song=applyChange(song,{type:'lineAnnotation',blockId:block.id,lineId:current(song).blocks[0].lines[0].id,annotation:'Triplet, then rest'});
 const plain=exportLyrics(song);
 assert.match(plain,/Visible lyrical words\./);
 assert.doesNotMatch(plain,/Excluded|Private|Triplet|recording|syllable/);
 assert.match(exportLyrics(song,{performance:true}),/Private note only/);
 assert.match(exportLyrics(song,{performance:true}),/Triplet, then rest/);
 assert.doesNotMatch(exportLyrics(song,{performance:true}),/Excluded secret/);
 song=applyChange(song,{type:'archiveBlock',blockId:block.id});
 assert.doesNotMatch(exportLyrics(song),/Visible lyrical/);
 song=applyChange(song,{type:'recoverBlock',blockId:block.id});
 assert.equal(current(song).blocks[0].id,block.id);
 assert.equal(current(song).blocks[0].notes.tone,'Private note only');
 assert.equal(analyse(song).active.words,3);
 assert.equal(analyse(song).all.words,6);
 assert.equal(current(song).blocks.find(value=>value.id===excluded.id).included,false);
});

test('manual counts do not change words and unaffected lines keep identity through insertions',()=>{
 let {song,block}=setup('Fire in our home.\nAnother unchanged line.');
 const last=current(song).blocks[0].lines[1];
 song=applyChange(song,{type:'lineOverride',blockId:block.id,lineId:last.id,syllables:9});
 song=applyChange(song,{type:'lineAnnotation',blockId:block.id,lineId:last.id,annotation:'Long breath'});
 song=applyChange(song,{type:'editText',blockId:block.id,text:'New opening.\nFire in our home.\nAnother unchanged line.'});
 const preserved=current(song).blocks[0].lines[2];
 assert.equal(preserved.id,last.id);
 assert.equal(preserved.syllables,9);
 assert.equal(preserved.annotation,'Long breath');
 assert.equal(analyse(song).perBlock[block.id].confirmedLines,1);
 song=applyChange(song,{type:'editText',blockId:block.id,text:'New opening.\nFire in our home.\nAnother altered line.'});
 assert.equal(current(song).blocks[0].lines[2].syllables,null);
 assert.equal(estimateSyllables("Dry I'd lie"),3);
});

test('undo and redo append history and survive a complete JSON save/reopen',()=>{
 let {song,block}=setup('Original.');
 song=applyChange(song,{type:'editText',blockId:block.id,text:'Replacement.'});
 const first=song.journal[0].id;
 song=JSON.parse(JSON.stringify(song));
 song=applyChange(song,{type:'undo'});
 assert.equal(current(song).blocks[0].text,'Original.');
 assert.equal(song.journal.length,2);
 assert.equal(song.journal[0].id,first);
 song=applyChange(song,{type:'redo'});
 assert.equal(current(song).blocks[0].text,'Replacement.');
 assert.equal(song.journal.length,3);
 song=applyChange(song,{type:'undo'});
 song=applyChange(song,{type:'editText',blockId:block.id,text:'Different branch of work.'});
 assert.equal(song.redo.length,0);
 assert.deepEqual(documentState(replaySong(song)),documentState(song));
});

test('locked master is untouched by every consequential draft operation and source export stays exact',()=>{
 let {song,block}=setup('Keep He and His.\nPreserve Father exactly.');
 song=applyChange(song,{type:'lockVersion',name:'FINAL / LOCKED'});
 const master=current(song), masterJson=JSON.stringify(master), exact=exportLyrics(song);
 for(const action of [
  {type:'editText',blockId:block.id,text:'Mutation'},
  {type:'updateMetadata',changes:{artist:'Changed'}},
  {type:'moveBlock',blockId:block.id,position:0},
  {type:'archiveBlock',blockId:block.id},
  {type:'updateBlock',blockId:block.id,changes:{included:false}},
  {type:'lockVersion'},
  {type:'undo'},
 ]) assert.throws(()=>applyChange(song,action),/locked/i);
 song=applyChange(song,{type:'createVersion',label:'v1.1',name:'Experimental Arrangement',kind:'arrangement'});
 assert.equal(current(song).provenance.sourceVersionId,master.id);
 assert.equal(current(song).blocks[0].id,block.id);
 song=applyChange(song,{type:'editText',blockId:block.id,text:'Draft-only revision.'});
 song=applyChange(song,{type:'updateMetadata',changes:{title:'Alternate title',artist:'Configurable alias'}});
 assert.equal(JSON.stringify(song.versions[0]),masterJson);
 assert.equal(exportLyrics(song,{versionId:master.id}),exact);
 assert.notEqual(exportLyrics(song),exact);
 const comparison=compareVersions(song,master.id,current(song).id);
 assert.equal(comparison.rows[0].changed,true);
});

test('restoring historical material creates a new draft without overwriting a later master',()=>{
 let {song,block}=setup('Early words.');
 song=applyChange(song,{type:'editText',blockId:block.id,text:'Later final words.'});
 song=applyChange(song,{type:'lockVersion'});
 const locked=JSON.stringify(current(song));
 song=applyChange(song,{type:'restorePoint',seq:0,label:'v1.1'});
 assert.equal(current(song).blocks[0].text,'Early words.');
 assert.equal(current(song).status,'DRAFT');
 assert.equal(JSON.stringify(song.versions[0]),locked);
 assert.equal(current(song).provenance.historySeq,0);
 assert.equal(song.journal.length,3);
});

test('split and merge preserve exact written characters and deleted source is recoverable',()=>{
 let {song,block}=setup('First line.\nSecond line.');
 const original=block.text;
 song=applyChange(song,{type:'splitBlock',blockId:block.id,offset:12});
 assert.equal(current(song).blocks.map(value=>value.text).join(''),original);
 const second=current(song).blocks[1];
 song=applyChange(song,{type:'mergeBlocks',blockId:block.id,otherBlockId:second.id,separator:''});
 assert.equal(current(song).blocks[0].text,original);
 assert.equal(current(song).archivedBlocks[0].id,second.id);
 song=applyChange(song,{type:'recoverBlock',blockId:second.id});
 assert.equal(current(song).blocks.length,2);
});

test('duplicate section labels renumber automatically without identity churn',()=>{
 let {song,block}=setup();
 assert.equal(blockLabel(current(song),current(song).blocks[0]),'Verse');
 song=applyChange(song,{type:'duplicateBlock',blockId:block.id});
 assert.equal(blockLabel(current(song),current(song).blocks[0]),'Verse 1');
 assert.equal(blockLabel(current(song),current(song).blocks[1]),'Verse 2');
 song=applyChange(song,{type:'moveBlock',blockId:block.id,position:1});
 assert.equal(blockLabel(current(song),current(song).blocks[1]),'Verse 2');
 assert.equal(current(song).blocks[1].id,block.id);
});

test('invalid imports, line/text mismatches and poisoned historical paths are rejected',()=>{
 const {song}=setup();
 const bad=structuredClone(song); bad.versions[0].blocks[0].text='Unjournaled mismatch';
 assert.throws(()=>validateSong(bad),/do not match/);
 const poisoned=structuredClone(song);
 poisoned.journal.push({id:'edit-poison',seq:1,at:new Date().toISOString(),changes:[{path:['__proto__','unsafe'],before:null,after:true}]});
 assert.throws(()=>validateSong(poisoned),/historical/);
 assert.equal({}.unsafe,undefined);
 const unjournaled=structuredClone(song);
 unjournaled.versions[0].blocks[0].text='Silent mutation';
 unjournaled.versions[0].blocks[0].lines=[{id:'line-unrecorded',text:'Silent mutation',syllables:null,annotation:''}];
 assert.throws(()=>validateSong(unjournaled),/editing journal/);
});

test('switching versions restores each draft undo stack and never undoes a source master',()=>{
 let {song,block}=setup('Original words.');
 song=applyChange(song,{type:'editText',blockId:block.id,text:'Draft one words.'});
 const first=current(song).id;
 song=applyChange(song,{type:'createVersion',label:'v1.1'});
 const second=current(song).id;
 song=applyChange(song,{type:'editText',blockId:block.id,text:'Draft two words.'});
 song=applyChange(song,{type:'selectVersion',versionId:first});
 assert.equal(song.undo.length,1);
 song=applyChange(song,{type:'undo'});
 assert.equal(current(song).blocks[0].text,'Original words.');
 song=applyChange(song,{type:'selectVersion',versionId:second});
 assert.equal(current(song).blocks[0].text,'Draft two words.');
 song=applyChange(song,{type:'undo'});
 assert.equal(current(song).blocks[0].text,'Draft one words.');
 song=applyChange(song,{type:'selectVersion',versionId:first});
 assert.equal(song.redo.length,1);
 song=applyChange(song,{type:'redo'});
 assert.equal(current(song).blocks[0].text,'Draft one words.');
});

test('whole line phrasing and manual counts survive splitting and a following merge',()=>{
 let {song,block}=setup('First full line.\nSecond full line.\nThird full line.');
 const originalLine=current(song).blocks[0].lines[1];
 song=applyChange(song,{type:'lineOverride',blockId:block.id,lineId:originalLine.id,syllables:10});
 song=applyChange(song,{type:'lineAnnotation',blockId:block.id,lineId:originalLine.id,annotation:'Triplet and held note'});
 song=applyChange(song,{type:'splitBlock',blockId:block.id,offset:'First full line.\n'.length});
 const second=current(song).blocks[1];
 assert.equal(second.lines[0].id,originalLine.id);
 assert.equal(second.lines[0].syllables,10);
 assert.equal(second.lines[0].annotation,'Triplet and held note');
 song=applyChange(song,{type:'mergeBlocks',blockId:block.id,otherBlockId:second.id,separator:''});
 assert.equal(current(song).blocks[0].lines[1].id,originalLine.id);
 assert.equal(current(song).blocks[0].lines[1].syllables,10);
});

test('collection and musical annotations are journaled and compared without entering clean lyrics',()=>{
 let {song,block}=setup();
 const first=current(song).id;
 song=applyChange(song,{type:'createVersion',label:'v1.1'});
 song=applyChange(song,{type:'updateMetadata',changes:{collection:'Album ideas'}},{inputType:'insertText',data:'s'});
 song=applyChange(song,{type:'updateNotes',blockId:block.id,notes:{tempo:'Slow 6/8',instrumentation:'Harmonica'}});
 assert.equal(song.collection,'Album ideas');
 assert.equal(song.journal.at(-2).inputType,'insertText');
 const comparison=compareVersions(song,first,current(song).id);
 assert.equal(comparison.metadata.find(value=>value.key==='collection').changed,true);
 assert.equal(comparison.rows[0].changed,true);
 assert.doesNotMatch(exportLyrics(song),/Album|Harmonica|6\/8/);
});

test('Save As preserves exact locked masters and source journal with a separate identity and editable new title',()=>{
 let {song,block}=setup('Preserved master text.');
 song=applyChange(song,{type:'attachRecording',blockId:block.id,recording:{id:'recording-frozen',name:'Guide',assetId:'media-unchanged',sha256:'1'.repeat(64),songId:song.id}});
 song=applyChange(song,{type:'editText',blockId:block.id,text:'Preserved master text!'});
 song=applyChange(song,{type:'lockVersion'});
 const sourceBytes=JSON.stringify(song), master=JSON.stringify(current(song));
 const copy=cloneSong(song,{title:'An alternate file'});
 assert.notEqual(copy.id,song.id);
 assert.equal(copy.title,'An alternate file');
 assert.equal(current(copy).status,'DRAFT');
 assert.equal(JSON.stringify(copy.versions[0]),master);
 assert.equal(JSON.stringify(song),sourceBytes);
 assert.deepEqual(copy.journal.slice(0,song.journal.length),song.journal);
 assert.equal(copy.provenance.sourceSongId,song.id);
 assert.equal(current(copy).recordings.length,0);
 assert.equal(current(copy).blocks[0].recordings[0].assetId,'media-unchanged');
 assert.equal(current(copy).blocks[0].recordings[0].id,'recording-frozen');
 assert.equal(current(copy).blocks[0].recordings[0].songId,song.id);
 validateSong(JSON.parse(JSON.stringify(copy)));
 assert.deepEqual(documentState(replaySong(copy)),documentState(copy));
 assert.match(exportLyrics(copy,{versionId:song.masterVersionId}),/Synthetic acceptance song/);
 assert.match(exportLyrics(copy),/An alternate file/);
});

test('duplicating a working draft preserves current undo history and accepts configurable aliases exactly',()=>{
 let {song,block}=setup();
 song=applyChange(song,{type:'editText',blockId:block.id,text:'A draft recording guide.'});
 song=applyChange(song,{type:'updateMetadata',changes:{artist:'Glasco',author:'Another chosen alias'}});
 const copy=cloneSong(song,{title:'Other file'});
 assert.equal(copy.versions.length,1);
 assert.equal(copy.author,'Another chosen alias');
 assert.equal(copy.journal.length,song.journal.length+1);
 const undone=applyChange(copy,{type:'undo'});
 assert.equal(undone.title,song.title);
 validateSong(undone);
});

test('replacement recording keeps the exact media-store ID and preserves recoverable original metadata',()=>{
 let {song,block}=setup();
 const originals=new Map([['recording-old','original-bytes'],['recording-uploaded','new-bytes']]);
 song=applyChange(song,{type:'attachRecording',blockId:block.id,recording:{id:'recording-old',name:'First guide',sha256:'1'.repeat(64)}});
 song=applyChange(song,{type:'replaceRecording',blockId:block.id,recordingId:'recording-old',recording:{id:'recording-uploaded',name:'Revised guide',sha256:'2'.repeat(64)}});
 const recording=current(song).blocks[0].recordings[0];
 assert.equal(originals.get(recording.id),'new-bytes');
 assert.equal(recording.id,'recording-uploaded');
 assert.equal(recording.previous.id,'recording-old');
 assert.equal(originals.get(recording.previous.id),'original-bytes');
 assert.throws(()=>applyChange(song,{type:'replaceRecording',blockId:block.id,recordingId:'recording-uploaded',recording:{id:'recording-uploaded',name:'Overwrite'}}),/new media identity/);
 song=applyChange(song,{type:'undo'});
 assert.equal(current(song).blocks[0].recordings[0].id,'recording-old');
 validateSong(song);
});
