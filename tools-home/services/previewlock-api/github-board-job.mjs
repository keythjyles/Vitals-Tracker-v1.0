import {writeFile} from 'node:fs/promises';
const base='https://gs-previewlock-api.onrender.com';
const paths=JSON.parse(process.env.GS_REQUEST_PATHS||'[]');
const url=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
url.searchParams.set('audience',base+'/gs-command');
const idResponse=await fetch(url,{headers:{authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},redirect:'error',signal:AbortSignal.timeout(20000)});
if(!idResponse.ok)throw Error('GitHub identity unavailable');
const identity=(await idResponse.json()).value;
if(typeof identity!=='string')throw Error('GitHub identity missing');
const receipts=[];
let failed=false;
for(const path of paths){
 if(!/^tools-home\/tools\/command-center\/requests\/(command|chat|coordinator|pighead|engineering|distribution|turkey|analytics|storage)\/[A-Za-z0-9_-]{16,100}\.json$/.test(path))throw Error('Invalid board request path');
 let result;
 for(let attempt=0;attempt<3;attempt++){
  const snapshot=await fetch(base+'/api/gs-command/public?at='+Date.now(),{redirect:'error',signal:AbortSignal.timeout(90000)});
  if(!snapshot.ok){result={path,ok:false,error:'board_snapshot_unavailable'};break;}
  const current=await snapshot.json();
  const response=await fetch(base+'/api/gs-command/github',{method:'POST',headers:{authorization:'Bearer '+identity,'content-type':'application/json'},
   body:JSON.stringify({path,rev:current.rev}),redirect:'error',signal:AbortSignal.timeout(60000)});
  const data=await response.json().catch(()=>({error:'invalid_service_response'}));
  if(response.status===409&&data.error==='reload_required')continue;
  result={path,ok:response.ok&&data.persisted===true,status:response.status,
   ...Object.fromEntries(['persisted','idempotent','rev','storageRev','eventId','operation','actor','sourceCommit','error','receipt'].filter(k=>data[k]!==undefined).map(k=>[k,data[k]]))};
  if(result.ok&&data.operation==='read'&&data.boardSnapshot){
   console.log(JSON.stringify({type:'GS-Command-Public-Read-1',path,eventId:data.eventId,board:data.boardSnapshot}));
  }else if(result.ok&&data.eventId){
   const readback=await fetch(base+'/api/gs-command/public?verify='+Date.now(),{redirect:'error',signal:AbortSignal.timeout(90000)});
   const snapshot=readback.ok?await readback.json():null;
   result.readbackVerified=Boolean(snapshot&&(data.operation==='initialize'?snapshot.history.sourceBlocks>0:data.operation==='finalize'?snapshot.authority.state==='COMMAND':data.operation==='storage'?snapshot.storage?.receiptIds?.includes(data.eventId):snapshot.receipts.some(r=>r.eventId===data.eventId)));
   if(!result.readbackVerified){result.ok=false;result.error='independent_readback_failed';}
   if(snapshot&&data.actor&&snapshot.sessions[data.actor])result.savedSession=snapshot.sessions[data.actor];
  }
  break;
 }
 result||={path,ok:false,error:'concurrent_board_changes'};
 receipts.push(result);
 if(!result.ok)failed=true;
 console.log(JSON.stringify(result));
}
await writeFile('gs-command-receipts.json',JSON.stringify({schema:'GS-Command-Delivery-1',commit:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,receipts},null,2)+'\n');
if(failed)process.exitCode=1;
