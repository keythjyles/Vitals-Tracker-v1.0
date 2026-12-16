// Incremental top-level object reader. Array records are parsed separately so
// a history download never needs a second full-file string/buffer in memory.
export async function readJsonObjectStream(body,{maxBytes=64*1048576,maxValueBytes=4*1048576}={}){
 const decoder=new TextDecoder('utf-8',{fatal:true}),result={},space=c=>c===' '||c==='\t'||c==='\r'||c==='\n';let mode='root',key='',buffer='',bufferBytes=0,depth=0,quoted=false,escaped=false,array=null,bytes=0,afterComma=false;
 function value(){if(!buffer.trim())throw Error('invalid_json_stream');let v;try{v=JSON.parse(buffer);}catch{throw Error('invalid_json_stream');}buffer='';bufferBytes=0;depth=0;quoted=false;escaped=false;return v;}
 function assign(v){Object.defineProperty(result,key,{value:v,writable:true,enumerable:true,configurable:true});}
 function append(c){buffer+=c;bufferBytes+=Buffer.byteLength(c);if(bufferBytes>maxValueBytes)throw Object.assign(Error('performance_record_too_large'),{status:503});}
 function consume(text){for(const c of text){
  if(mode==='done'){if(!space(c))throw Error('invalid_json_stream');continue;}
  if(mode==='root'){if(space(c))continue;if(c!=='{')throw Error('invalid_json_stream');mode='key';continue;}
  if(mode==='key'){if(space(c))continue;if(c==='}'&&!afterComma){mode='done';continue;}if(c!=='"')throw Error('invalid_json_stream');buffer='"';bufferBytes=1;quoted=true;escaped=false;mode='keyString';continue;}
  if(mode==='keyString'){append(c);if(escaped){escaped=false;continue;}if(c==='\\'){escaped=true;continue;}if(c==='"'){key=JSON.parse(buffer);buffer='';bufferBytes=0;quoted=false;mode='colon';}continue;}
  if(mode==='colon'){if(space(c))continue;if(c!==':')throw Error('invalid_json_stream');mode='start';continue;}
  if(mode==='start'){if(space(c))continue;if(c==='['){array=[];mode='item';afterComma=false;continue;}mode='value';}
  if(mode==='item'){if(space(c))continue;if(c===']'&&!afterComma){assign(array);array=null;mode='separator';continue;}mode='arrayValue';}
  if(mode==='separator'){if(space(c))continue;if(c===','){mode='key';afterComma=true;continue;}if(c==='}'){mode='done';continue;}throw Error('invalid_json_stream');}
  if((mode==='value'||mode==='arrayValue')&&!quoted&&depth===0&&((mode==='value'&&(c===','||c==='}'))||(mode==='arrayValue'&&(c===','||c===']')))){
   const v=value();if(mode==='arrayValue'){array.push(v);if(c===','){mode='item';afterComma=true;}else{assign(array);array=null;mode='separator';}}else{assign(v);mode=c===','?'key':'done';afterComma=c===',';}continue;
  }
  append(c);
  if(quoted){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;}
  else if(c==='"')quoted=true;
  else if(c==='{'||c==='[')depth++;
  else if(c==='}'||c===']'){depth--;if(depth<0)throw Error('invalid_json_stream');}
 }}
 try{for await(const chunk of body){bytes+=chunk.byteLength;if(bytes>maxBytes)throw Object.assign(Error('performance_history_capacity_limit'),{status:503});consume(decoder.decode(chunk,{stream:true}));}consume(decoder.decode());if(mode!=='done')throw Error('invalid_json_stream');return result;}
 catch(error){await body.cancel?.().catch(()=>{});throw error;}
}
