import test from 'node:test';
import assert from 'node:assert/strict';
import {assetInsertChoice,assetCheckpoint,assetFilename,assemblyCheckpoint,wizardCheckpoint,renderedInsertChoice} from './media-insert.mjs';

test('source choice captures exact selected bytes, clock and identity before a later library edit',async()=>{
 const bytes=new Blob(['exact selected source'],{type:'audio/wav'}),hash='a'.repeat(64);
 const item={id:'source-a',title:'Voice take',src:'/api/jokelets/media?id=source-a',audio:true,duration:4,sha256:hash,originalName:'Voice take.wav'};
 const checkpoint=wizardCheckpoint({stage:4,audio:item.id,performance:'picture-a',performanceIn:.4,performanceOut:2.4});
 let readURL;
 const choice=assetInsertChoice(item,{origin:{toolId:'GS-TOOL-FACTORY',release:'R1'},checkpoint,seconds:1.28,baseURL:'https://example.test/tools/',resolve:()=> 'blob:https://example.test/captured-source',readBlob:async url=>{readURL=url;return bytes;}});
 item.id='different-source';item.src='/api/jokelets/media?id=changed';item.title='Changed after opening';checkpoint.audio='changed';
 const source=await choice.source();
 assert.equal(readURL,'blob:https://example.test/captured-source');
 assert.equal(await source.blob.text(),'exact selected source');assert.equal(source.name,'Voice take.wav');
 assert.equal(source.seconds,1.28);assert.equal(source.frame,32);assert.equal(source.sha256,hash);
 assert.equal(source.checkpoint.audio,'source-a');assert.equal(source.checkpoint.selectedAsset.id,'source-a');
 assert.equal(source.origin.sourceKind,'original');assert.equal(source.checkpoint.rendered,false);
});

test('unavailable local source cannot silently transfer the HTML page or another asset',async()=>{
 let read=false;const choice=assetInsertChoice({id:'missing',title:'Missing',src:'/api/jokelets/media?id=missing',duration:1},{baseURL:'https://example.test/',resolve:()=>'',readBlob:async()=>{read=true;return new Blob(['wrong']);}});
 assert.equal(choice.disabled,true);await assert.rejects(choice.source(),/missing on this device/);assert.equal(read,false);
});

test('checkpoints retain timing and decisions while excluding URLs, source trails and private notes',()=>{
 const item={id:'clip-a',title:'Clip',src:'https://private.example/file?token=secret',sourceTrail:{voiceFile:'private'},heygenURL:'https://provider.example/private',duration:2,status:'Review',fps:30,sha256:'f'.repeat(64)};
 const assembly=assemblyCheckpoint({name:'Episode',selected:['clip-a'],notes:'private note'},[item,{...item,id:'clip-b',duration:3}],{chapter:1,seconds:.5});
 assert.equal(assembly.sequence[1].timelineStartSeconds,2);assert.equal(assembly.sequence[1].timelineEndSeconds,5);
 assert.equal(assembly.sequence[0].status,'Review');assert.equal(assembly.rendered,false);
 const text=JSON.stringify(assembly);assert.doesNotMatch(text,/private|token|sourceTrail|https:/);
 assert.equal(assetCheckpoint(item).sha256,'f'.repeat(64));
});

test('completed-render choice is separate from unrendered recipe and keeps exact bytes',async()=>{
 const checkpoint={schema:'GS-Assembly-Insert-1',rendered:false,sequence:[{id:'source-a'}]},blob=new Blob(['actual current render'],{type:'video/webm'});
 const choice=renderedInsertChoice(blob,{name:'Episode.webm',origin:{toolId:'GS-TOOL-JOKELET-ASSEMBLY'},checkpoint,seconds:2.5});
 assert.equal(choice.source.origin.sourceKind,'rendered');assert.equal(choice.source.checkpoint.rendered,true);
 assert.equal(checkpoint.rendered,false);assert.equal(await choice.source.blob.text(),'actual current render');
 assert.equal(renderedInsertChoice(null,{}),null);assert.equal(choice.source.frame,63);
});

test('filename follows current media bytes or known repository source, not a provider parent name',()=>{
 assert.equal(assetFilename({title:'Current reaction',originalName:'Provider original.mp4',src:'/api/jokelets/media?id=take'},new Blob(['x'],{type:'video/webm'})),'Current reaction.webm');
 assert.equal(assetFilename({title:'Renamed',src:'media/exact-source-v02.mp4'},new Blob(['x'],{type:'video/mp4'})),'exact-source-v02.mp4');
});
