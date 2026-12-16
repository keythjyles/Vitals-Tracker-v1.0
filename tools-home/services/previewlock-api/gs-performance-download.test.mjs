import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {PerformanceStore,createMemoryAdapter} from './gs-performance-store.mjs';
import {createPerformanceRoute} from './gs-performance-route.mjs';

test('public install link and latest alias download v5 while historical v3 and v2 stay unchanged',async()=>{
 const route=createPerformanceRoute({store:new PerformanceStore(createMemoryAdapter()),authenticate:()=>null});
 const server=http.createServer(async(req,res)=>{const url=new URL(req.url,'http://localhost');if(await route(req,res,url))return;res.writeHead(404).end();});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const hash=b=>createHash('sha256').update(b).digest('hex');
 try{
  const install=await fetch(base+'/tools/gs-performance/android/install.html');assert.equal(install.status,200);
  const html=await install.text(),href=html.match(/class="download" href="([^"]+)"/)?.[1];assert.ok(href,'visible install action has a download target');
  const target=new URL(href,install.url);assert.equal(target.pathname,'/tools/gs-performance/android/dist/gs-performance-v5.apk');
  assert.match(html,/Install GS Performance 3\.2/);assert.match(html,/Choose <strong>Update<\/strong>/);
  const response=await fetch(target);assert.equal(response.status,200);
  assert.equal(response.headers.get('content-type'),'application/vnd.android.package-archive');
  const received=Buffer.from(await response.arrayBuffer()),expected=await readFile(new URL('../../tools/gs-performance/android/dist/gs-performance-v5.apk',import.meta.url));
  const receipt=JSON.parse(await readFile(new URL('../../tools/gs-performance/android/dist/build-receipt.json',import.meta.url),'utf8'));
  assert.equal(hash(expected),receipt.apks['gs-performance-v5.apk'].sha256);
  assert.equal(received.length,expected.length);assert.equal(hash(received),hash(expected),'owner download must be the actual reviewed v5 APK');
  const alias=await fetch(base+'/tools/gs-performance/gs-performance.apk');assert.equal(alias.status,200);
  assert.equal(hash(Buffer.from(await alias.arrayBuffer())),hash(expected),'generic download alias must deliver the reviewed v5 APK');
  assert.equal(hash(await readFile(new URL('../../tools/gs-performance/gs-performance.apk',import.meta.url))),hash(expected),'stored convenience APK must match the reviewed release');
  const head=await fetch(target,{method:'HEAD'});assert.equal(head.status,200);assert.equal((await head.arrayBuffer()).byteLength,0);
  const previous=await fetch(base+'/tools/gs-performance/android/dist/gs-performance-v3.apk');assert.equal(previous.status,200);
  assert.equal(hash(Buffer.from(await previous.arrayBuffer())),'8a01b590013161867e171f59f2b6ab8746a940a86c749163529958fb5615508b','historical v3 install remains available with its original exact bytes');
  const legacy=await fetch(base+'/tools/gs-performance/android/dist/gs-floating-monitor-v2.apk');assert.equal(legacy.status,200);
  const oldBytes=Buffer.from(await legacy.arrayBuffer()),oldExpected=await readFile(new URL('../../tools/gs-performance/android/dist/gs-floating-monitor-v2.apk',import.meta.url));
  assert.equal(hash(oldBytes),hash(oldExpected),'existing v2 install remains available unchanged');
 }finally{await new Promise(resolve=>server.close(resolve));}
});
