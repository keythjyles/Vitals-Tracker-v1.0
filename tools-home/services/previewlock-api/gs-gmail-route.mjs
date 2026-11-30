import {principal} from './gs-command.mjs';
import {createGsGmail} from './gs-gmail.mjs';
const gmail=createGsGmail();
export async function handleGsGmail(req,res,u){
 if(u.pathname!=='/api/gs-mail')return false;
 const send=(status,data)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(data));return true};
 const actor=principal(req.headers.authorization);
 if(!actor)return send(401,{error:'unauthorized'});
 if(req.method!=='GET')return send(405,{error:'method_not_allowed'});
 const role=actor==='owner'?u.searchParams.get('role')||'00':actor;
 if(!/^0[0-5]$/.test(role))return send(400,{error:'invalid_role'});
 if(!gmail.configured)return send(503,{error:'gmail_not_configured'});
 try{
 await gmail.profile();
 const id=u.searchParams.get('id');
 const result=id?await gmail.read(role,id):await gmail.list(role,u.searchParams.get('pageToken'));
 return send(200,{role,result});
 }catch{return send(502,{error:'gmail_access_unavailable'})}
}
