import test from 'node:test';import assert from 'node:assert/strict';
import {Readable} from 'node:stream';import {readJsonObjectStream} from './gs-json-stream.mjs';import {createCockpit} from './gs-cockpit.mjs';import {emptyState} from './gs-performance-store.mjs';import {createPerformanceExtra} from './gs-performance-extra.mjs';
const stream=(value,size=1)=>{const b=Buffer.from(value);return Readable.from(Array.from({length:Math.ceil(b.length/size)},(_,i)=>b.subarray(i*size,(i+1)*size)));};
test('streaming storage parser preserves values across every byte boundary and prototype keys',async()=>{
 const example=JSON.parse('{"__proto__":{"safe":true}}');Object.assign(example,{arrays:[{title:'Son 🏈 \\'},{nested:[1,{quote:'a"b'}]}],empty:[],values:[true,false,null,-1.25e2,'line\ntext'],object:{},n:1});const text=' '+JSON.stringify(example)+' ';
 for(const size of [1,2,3,7,64,1000])assert.deepEqual(await readJsonObjectStream(stream(text,size)),JSON.parse(text));assert.equal({}.safe,undefined);
});
test('streaming storage parser rejects syntax JSON rejects, invalid UTF8 and hard byte/value limits',async()=>{
 for(const text of ['{"a":[1,]}','{"a":1,}','{"a":}','{"a":[,1]}','{"a":1}x','{"a":true false}','{"a":[]\u00a0}','{\v"a":1}','{"a":1','[]'])await assert.rejects(readJsonObjectStream(stream(text)));
 await assert.rejects(readJsonObjectStream(Readable.from([Buffer.from([123,34,97,34,58,34,255,34,125])])));
 await assert.rejects(readJsonObjectStream(stream('{"a":["long"]}'),{maxBytes:5}),{status:503});await assert.rejects(readJsonObjectStream(stream('{"a":["long"]}'),{maxValueBytes:3}),{status:503});
 await assert.rejects(readJsonObjectStream(stream('{"a":["汉汉汉汉"]}'),{maxValueBytes:8}),{status:503});
});
function source(at,views){const s=emptyState();s.updatedAtUtc=at;s.publications.push({publicationId:'p',platform:'instagram',publicationTitle:'Short film\nDo not copy this whole description'});s.metricSnapshots=[{publicationId:'p',metricName:'views',metricValue:100,metricScope:'instagram_specific',source:'measured',observationTimestampUtc:'2026-12-16T18:00:00Z'},{publicationId:'p',metricName:'views',metricValue:views,metricScope:'instagram_specific',source:'measured',observationTimestampUtc:at}];return s;}
test('cockpit replaces one current checkpoint, retains comparison fields and never copies raw history/captions',async()=>{
 let record=null,rev=0,saves=0;const storage={read:async()=>({record:structuredClone(record),rev:String(rev)}),save:async(next,expected)=>{assert.equal(expected,String(rev));record=structuredClone(next);saves++;return String(++rev);}};
 const c=createCockpit({storage,clock:()=>Date.parse('2026-12-16T18:20:00Z')});await c.observe(source('2026-12-16T18:05:00Z',200));await c.observe(source('2026-12-16T18:10:00Z',400));const r=await c.read();assert.equal(saves,2);assert.equal(r.grid.rows.length,1);assert.equal(r.grid.rows[0].gain,300);assert.equal(r.publications[0].publicationTitle,'Short film');assert.equal(r.checkpoint.retainedVersions,1);assert.ok(!JSON.stringify(record).includes('description'));assert.ok(!JSON.stringify(record).includes('metricSnapshots'));assert.ok(!('history' in record));
 const restarted=createCockpit({storage});assert.equal((await restarted.read()).grid.rows[0].qty,400);assert.equal(saves,2);
});
test('an uncertain cockpit write is reconciled from the same source checkpoint before another write',async()=>{
 let record=null,saves=0;const storage={read:async()=>({record,rev:'r'}),save:async next=>{record=next;saves++;throw Error('timeout after provider accepted');}};const c=createCockpit({storage});const s=source('2026-12-16T18:05:00Z',200);await c.observe(s);assert.equal(c.status().lastError.code,'checkpoint_write_unverified');await c.observe(s);assert.equal(saves,1);assert.equal(c.status().ready,true);assert.equal(c.status().lastError,null);
});
test('authenticated native/light GET reads only current checkpoint, and protected cold read sets Retry-After',async()=>{
 let fullReads=0;const route=createPerformanceExtra({store:{read:async()=>{fullReads++;throw Error('must not read full history');}},authenticate:async()=>({kind:'owner'}),cockpit:{read:async()=>({grid:{rows:[]},checkpoint:{retainedVersions:1}})}});const result={headers:{},writeHead(s,h){this.status=s;Object.assign(this.headers,h);},end(b){this.body=JSON.parse(b);},setHeader(k,v){this.headers[k]=v;}};await route({method:'GET',headers:{}},result,new URL('https://example.com/api/gs-performance/widget'));assert.equal(result.status,200);assert.equal(fullReads,0);
 const failed=createPerformanceExtra({store:{},authenticate:async()=>({kind:'owner'}),cockpit:{read:async()=>{throw Object.assign(Error('capacity_protection'),{status:503});}}});await failed({method:'GET',headers:{}},result,new URL('https://example.com/api/gs-performance/cockpit'));assert.equal(result.status,503);assert.equal(result.headers['retry-after'],'30');assert.equal(result.body.retryAfterSeconds,30);
});
