import {readJson,CommandError} from './gs-command.mjs';
import {MailAuditError,auditHash,MAIL_AUDIT_PROTOCOL,purposePattern,generationPattern,itemPattern} from './gs-mail-audit-store.mjs';
import {packetText,packetHash,packetHtml} from './gs-mail-packet.mjs';
const defaultOrigin='https://gs-previewlock-api.onrender.com';
export function createMailAuditOwnerRoute({authenticate,ownerSessionContext,runtime,origin=defaultOrigin}={}){
 const headers={'cache-control':'private, no-store','pragma':'no-cache','referrer-policy':'no-referrer','x-content-type-options':'nosniff','x-frame-options':'DENY','vary':'Cookie, Authorization',
  'content-security-policy':"default-src 'none'; style-src 'self'; script-src 'none'; img-src 'none'; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"};
 const send=(res,status,body,type='application/json; charset=utf-8',extra={})=>{res.writeHead(status,{...headers,'content-type':type,...extra});res.end(body);return true;};
 const json=(res,status,value)=>send(res,status,JSON.stringify(value));
 return async(req,res,url)=>{
  const html=url.pathname==='/command/messages/audit/packet';
  if(!html&&!url.pathname.startsWith('/api/gs-mail/audit/'))return false;
  try{
   const actor=authenticate?.(req),owner=ownerSessionContext?.(req);
   if(!actor)return json(res,401,{error:'unauthorized'});
   if(actor.kind!=='owner'||actor.auth!=='cookie'||!owner)return json(res,403,{error:'owner_mail_audit_cookie_required'});
   const action=html?'packet':url.pathname.slice('/api/gs-mail/audit/'.length);
   if(req.method==='GET'&&action==='status')return json(res,200,await runtime.status());
   if(req.method==='GET'&&action==='packet'){
    if([...url.searchParams.keys()].some(k=>!['purpose','generation','item'].includes(k))||!purposePattern.test(url.searchParams.get('purpose')||'')||!generationPattern.test(url.searchParams.get('generation')||'')||url.searchParams.has('item')&&!itemPattern.test(url.searchParams.get('item')))return json(res,400,{error:'mail_audit_packet_scope_invalid'});
    const packet=await runtime.readPacket(url.searchParams.get('purpose'),url.searchParams.get('generation'));
    return send(res,200,html?packetHtml(packet,url.searchParams.get('item')):packetText(packet),html?'text/html; charset=utf-8':'application/json; charset=utf-8',{'x-gs-packet-sha256':packetHash(packet)});
   }
   if(req.method!=='POST'||html)return json(res,405,{error:'method_not_allowed'});
   if(req.headers.origin!==origin||req.headers['x-gs-command']!=='1')return json(res,403,{error:'mail_audit_origin_required'});
   const input=await readJson(req,4096),keys=action==='activate'?['protocol','activationRef','rev','legacyRev']:action==='stop'?['protocol','purposeId','rev']:action==='interactive-review'?['protocol','purposeId','id','reviewGeneration','reviewItems','draftsRemainUnsent']:['protocol','purposeId','id'];
   if(Object.keys(input).some(k=>!keys.includes(k))||input.protocol!==MAIL_AUDIT_PROTOCOL)return json(res,400,{error:'mail_audit_protocol_purpose_required'});
   if(action==='activate')return json(res,200,await runtime.activate(req,input));
   if(!purposePattern.test(input.purposeId||''))return json(res,400,{error:'mail_audit_protocol_purpose_required'});
   if(action==='stop')return json(res,200,await runtime.stop(input));
   if(action==='review')return json(res,403,{error:'mail_audit_coordinator_review_required'});
   if(!['step','inventory','interactive-review'].includes(action))return json(res,404,{error:'mail_audit_action_invalid'});
   if(!/^[A-Za-z0-9_-]{16,100}$/.test(input.id||''))return json(res,400,{error:'mail_audit_request_invalid'});
   const context={actor:'owner-session',eventId:input.id,requestPath:'owner-mail-browser-audit',sourceCommit:null,requestHash:auditHash({action,...input}),protocol:MAIL_AUDIT_PROTOCOL,purposeId:input.purposeId,
    action:action==='interactive-review'?'review':action,mode:'INTERACTIVE',ownerSessionVerified:true,ownerSessionHash:owner.sessionHash,reviewGeneration:input.reviewGeneration,reviewItems:input.reviewItems,draftsRemainUnsent:input.draftsRemainUnsent};
   return json(res,200,await runtime.run(input,context));
  }catch(error){const known=error instanceof MailAuditError||error instanceof CommandError;return json(res,known?error.status:502,{error:known?error.message:'mail_audit_unavailable',...(error instanceof MailAuditError&&error.uncertain?{retryAllowed:false,outcome:'UNKNOWN'}:{})});}
 };
}
