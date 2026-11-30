import {timingSafeEqual} from 'node:crypto';
const ROOT='/Grill Sergeant/Command Center';
const PATH=ROOT+'/ledger.json';
const roles=['00','01','02','03','04','05'];
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length>0&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
export function principal(header,env=process.env){
 const key=typeof header==='string'&&header.startsWith('Bearer ')?header.slice(7):'';
 const matches=roles.filter(r=>same(key,env['GS_COMMAND_WORKER_'+r+'_TOKEN']));
 if(same(key,env.GS_COMMAND_OWNER_TOKEN))matches.push('owner');
 return matches.length===1?matches[0]:null;
}
export function applyEvent(state,event,actor,now=new Date().toISOString()){
 if(!event||typeof event.id!=='string'||!/^[a-zA-Z0-9_-]{16,100}$/.test(event.id))throw Error('invalid_event_id');
 const prior=state.events.find(e=>e.id===event.id);
 if(prior){if(prior.actor!==actor||JSON.stringify(prior.input)!==JSON.stringify(event))throw Error('event_id_conflict');return state}
 const next=structuredClone(state);
 if(event.type==='register'){
  if(actor==='owner'||event.role!==actor||typeof event.agentId!=='string'||!/^GS-A(?:[0-9]+|C)-[0-9]{8}T[0-9]{9}Z-[A-Z0-9]{8}$/.test(event.agentId))throw Error('invalid_registration');
  const old=next.agents[actor];
  if(old&&old.id!==event.agentId)throw Error('immutable_identity');
  if(Object.entries(next.agents).some(([r,a])=>r!==actor&&a.id===event.agentId))throw Error('duplicate_identity');
  next.agents[actor]=old||{id:event.agentId,registeredAt:now,status:'PAUSED'};
 }else if(event.type==='assign'){
  if(actor!=='owner'||!/^GS-00[1-5]$/.test(event.task)||!roles.includes(event.role)||!next.agents[event.role])throw Error('assignment_denied');
  next.tasks[event.task]={role:event.role,agentId:next.agents[event.role].id,at:now};
 }else if(event.type==='checkin'||event.type==='message'){
  if(actor!=='owner'&&!next.agents[actor])throw Error('registration_required');
  if(typeof event.text!=='string'||!event.text.trim()||event.text.length>12000)throw Error('invalid_text');
  if(event.type==='checkin'){
   if(actor==='owner'||!['ACTIVE','PAUSED','BLOCKED','DONE'].includes(event.status))throw Error('invalid_status');
   if(event.task&&next.tasks[event.task]?.role!==actor)throw Error('not_task_owner');
   Object.assign(next.agents[actor],{status:event.status,lastCheckin:now,summary:event.text});
  }
 }else throw Error('invalid_event_type');
 next.events.push({id:event.id,actor,at:now,input:event});
 return next;
}
export const emptyLedger=()=>({schema:1,agents:{},tasks:{},events:[]});
export async function handleCommand(req,res,u,getToken){
 if(u.pathname!=='/api/gs-command')return false;
 const send=(status,data)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','access-control-allow-origin':'*'});res.end(JSON.stringify(data));return true};
 const actor=principal(req.headers.authorization);
 if(!actor)return send(401,{error:'unauthorized'});
 if(!['GET','POST'].includes(req.method))return send(405,{error:'method_not_allowed'});
 try{
 const token=await getToken(),auth={authorization:'Bearer '+token};
 const read=await fetch('https://content.dropboxapi.com/2/files/download',{method:'POST',headers:{...auth,'dropbox-api-arg':JSON.stringify({path:PATH})}});
 let ledger=emptyLedger(),rev=null;
 if(read.ok){ledger=await read.json();rev=JSON.parse(read.headers.get('dropbox-api-result')||'{}').rev;if(!rev||ledger.schema!==1)return send(502,{error:'invalid_storage'})}
 else if(read.status!==409||!(await read.text()).includes('not_found'))return send(502,{error:'read_failed'});
 if(req.method==='GET')return send(200,{ledger,rev,actor});
 let chunks=[],size=0;for await(const c of req){size+=c.length;if(size>32768)return send(413,{error:'too_large'});chunks.push(c)}
 let body;try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{return send(400,{error:'invalid_json'})}
 let next;try{next=applyEvent(ledger,body.event,actor)}catch(e){return send(409,{error:e.message})}
 if(next===ledger)return send(200,{rev,persisted:true,idempotent:true});
 if((body.rev??null)!==rev)return send(409,{error:'reload_required'});
 const mk=await fetch('https://api.dropboxapi.com/2/files/create_folder_v2',{method:'POST',headers:{...auth,'content-type':'application/json'},body:JSON.stringify({path:ROOT,autorename:false})});
 if(!mk.ok&&!(await mk.text()).includes('conflict'))return send(502,{error:'folder_failed'});
 const save=await fetch('https://content.dropboxapi.com/2/files/upload',{method:'POST',headers:{...auth,'content-type':'application/octet-stream','dropbox-api-arg':JSON.stringify({path:PATH,mode:rev?{'.tag':'update',update:rev}:{'.tag':'add'},autorename:false,strict_conflict:true,mute:true})},body:JSON.stringify(next)});
 if(!save.ok)return send(save.status===409?409:502,{error:'save_failed_reload'});
 const receipt=await save.json();if(!receipt.rev)return send(502,{error:'missing_receipt'});
 return send(200,{rev:receipt.rev,persisted:true});
 }catch{return send(502,{error:'command_storage_unavailable'})}
}
