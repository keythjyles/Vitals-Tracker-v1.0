// Local, uncompressed ZIP packets. No network or provider operation.
export const MAX_BYTES=100*1024*1024,MAX_FILES=32;
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
export const textBytes=s=>encoder.encode(s);
export async function sha256(bytes){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');}
const table=Uint32Array.from({length:256},(_,n)=>{for(let j=0;j<8;j++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
export function crc32(bytes){let n=0xffffffff;for(const b of bytes)n=table[(n^b)&255]^(n>>>8);return (n^0xffffffff)>>>0;}
const validPath=p=>typeof p==='string'&&p.length>0&&p.length<=500&&!p.startsWith('/')&&!p.includes('\\')&&!/[\x00-\x1f]/.test(p)&&p.split('/').every(x=>x&&x!=='.'&&x!=='..');
export function safeName(n){return String(n).replace(/[\\/\x00-\x1f<>:"|?*]/g,'_').slice(0,180)||'unnamed';}
const put=(v,o,n,small=false)=>small?v.setUint16(o,n,true):v.setUint32(o,n,true);
export function zipStore(entries){
 if(entries.length>64)throw Error('Too many packet entries.');
 let offset=0;const local=[],central=[],names=new Set();
 for(const e of entries){
  if(!validPath(e.name)||names.has(e.name))throw Error('Invalid or duplicate packet path.');names.add(e.name);
  const name=textBytes(e.name),data=e.bytes instanceof Uint8Array?e.bytes:new Uint8Array(e.bytes),crc=crc32(data);
  const h=new Uint8Array(30+name.length),v=new DataView(h.buffer);put(v,0,0x04034b50);put(v,4,20,true);put(v,6,0x800,true);put(v,12,33,true);put(v,14,crc);put(v,18,data.length);put(v,22,data.length);put(v,26,name.length,true);h.set(name,30);local.push(h,data);
  const c=new Uint8Array(46+name.length),w=new DataView(c.buffer);put(w,0,0x02014b50);put(w,4,20,true);put(w,6,20,true);put(w,8,0x800,true);put(w,14,33,true);put(w,16,crc);put(w,20,data.length);put(w,24,data.length);put(w,28,name.length,true);put(w,42,offset);c.set(name,46);central.push(c);offset+=h.length+data.length;
 }
 const centralBytes=central.reduce((n,x)=>n+x.length,0),end=new Uint8Array(22),v=new DataView(end.buffer);put(v,0,0x06054b50);put(v,8,entries.length,true);put(v,10,entries.length,true);put(v,12,centralBytes);put(v,16,offset);
 const out=new Uint8Array(offset+centralBytes+22);let p=0;for(const b of [...local,...central,end]){out.set(b,p);p+=b.length;}return out;
}
export function unzipStore(input){
 const b=input instanceof Uint8Array?input:new Uint8Array(input);if(b.length>MAX_BYTES+2*1024*1024||b.length<22)throw Error('Packet size is outside the supported limit.');
 const v=new DataView(b.buffer,b.byteOffset,b.byteLength),end=b.length-22;
 if(v.getUint32(end,true)!==0x06054b50||v.getUint16(end+20,true)!==0||v.getUint16(end+4,true)!==0||v.getUint16(end+6,true)!==0)throw Error('Use a complete packet exported by Take Ledger.');
 const count=v.getUint16(end+10,true),size=v.getUint32(end+12,true),start=v.getUint32(end+16,true);if(count>64||count!==v.getUint16(end+8,true)||start+size!==end)throw Error('Invalid packet directory.');
 const out=new Map();let p=start,total=0;
 for(let i=0;i<count;i++){
  if(p+46>end||v.getUint32(p,true)!==0x02014b50)throw Error('Invalid packet entry.');
  const flags=v.getUint16(p+8,true),method=v.getUint16(p+10,true),crc=v.getUint32(p+16,true),packed=v.getUint32(p+20,true),length=v.getUint32(p+24,true),n=v.getUint16(p+28,true),extra=v.getUint16(p+30,true),comment=v.getUint16(p+32,true),at=v.getUint32(p+42,true);
  if(flags!==0x800||method!==0||packed!==length||p+46+n+extra+comment>end||at+30>start)throw Error('Compressed, encrypted or incomplete packets are unsupported.');
  const name=decoder.decode(b.subarray(p+46,p+46+n));if(!validPath(name)||out.has(name))throw Error('Invalid or duplicate packet path.');
  const ln=v.getUint16(at+26,true),le=v.getUint16(at+28,true),from=at+30+ln+le;
  if(v.getUint32(at,true)!==0x04034b50||v.getUint16(at+6,true)!==flags||v.getUint16(at+8,true)!==0||v.getUint32(at+14,true)!==crc||v.getUint32(at+18,true)!==length||v.getUint32(at+22,true)!==length||from+length>start||decoder.decode(b.subarray(at+30,at+30+ln))!==name)throw Error('Packet entry does not match its directory.');
  total+=length;if(total>MAX_BYTES+1024*1024)throw Error('Packet contents exceed the limit.');const bytes=b.slice(from,from+length);if(crc32(bytes)!==crc)throw Error('Packet is damaged: '+name);out.set(name,bytes);p+=46+n+extra+comment;
 }
 if(p!==end)throw Error('Invalid packet directory length.');return out;
}
export async function makePacket(take,files){
 if(files.length>MAX_FILES||files.reduce((n,f)=>n+f.bytes.length,0)>MAX_BYTES)throw Error('Use at most 32 files and 100 MiB total.');
 const assets=[],entries=[];
 for(let i=0;i<files.length;i++){const f=files[i],path='assets/'+String(i+1).padStart(2,'0')+'_'+safeName(f.name);assets.push({path,name:f.name,type:f.type||'',role:f.role||'supporting file',bytes:f.bytes.length,sha256:await sha256(f.bytes)});entries.push({name:path,bytes:f.bytes});}
 const project={schema:'GS-Take-Ledger-1',version:1,take,assets};
 const docs=[['project.json',JSON.stringify(project,null,2)+'\n'],['script.txt',take.script||''],['cued-script.txt',take.cues||''],['settings.txt',take.settings||''],['notes.txt',take.notes||'']].map(([name,s])=>({name,bytes:textBytes(s)}));
 const manifest={schema:'GS-Take-Packet-1',createdAt:new Date().toISOString(),project:take.project,title:take.title,files:[]};
 for(const f of [...docs,...entries])manifest.files.push({path:f.name,bytes:f.bytes.length,sha256:await sha256(f.bytes)});
 return zipStore([...docs,...entries,{name:'manifest.json',bytes:textBytes(JSON.stringify(manifest,null,2)+'\n')}]);
}
export async function readPacket(bytes){
 const e=unzipStore(bytes);if(!e.has('manifest.json')||!e.has('project.json'))throw Error('Take Ledger manifest is missing.');
 const manifest=JSON.parse(decoder.decode(e.get('manifest.json'))),project=JSON.parse(decoder.decode(e.get('project.json')));
 if(manifest.schema!=='GS-Take-Packet-1'||project.schema!=='GS-Take-Ledger-1'||project.version!==1||!Array.isArray(manifest.files)||!Array.isArray(project.assets)||project.assets.length>MAX_FILES||!project.take||typeof project.take.project!=='string'||typeof project.take.title!=='string')throw Error('Unsupported Take Ledger packet.');
 const names=new Set();for(const f of manifest.files){if(!f||!validPath(f.path)||names.has(f.path)||!e.has(f.path)||e.get(f.path).length!==f.bytes||await sha256(e.get(f.path))!==f.sha256)throw Error('Packet verification failed.');names.add(f.path);}
 if(e.size!==names.size+1||names.has('manifest.json'))throw Error('Packet has unlisted contents.');
 const files=[];for(const a of project.assets){if(!a||typeof a.name!=='string'||!a.path?.startsWith('assets/')||!names.has(a.path)||e.get(a.path).length!==a.bytes||await sha256(e.get(a.path))!==a.sha256)throw Error('Attached file verification failed.');files.push({...a,bytes:e.get(a.path)});}
 if(files.reduce((n,f)=>n+f.bytes.length,0)>MAX_BYTES||new Set(project.assets.map(a=>a.path)).size!==project.assets.length||[...names].filter(n=>n.startsWith('assets/')).length!==files.length)throw Error('Attached-file inventory does not match.');
 for(const [name,field]of [['script.txt','script'],['cued-script.txt','cues'],['settings.txt','settings'],['notes.txt','notes']])if(!e.has(name)||decoder.decode(e.get(name))!==(project.take[field]||''))throw Error('Script or settings copies do not match.');
 return {take:project.take,files};
}
