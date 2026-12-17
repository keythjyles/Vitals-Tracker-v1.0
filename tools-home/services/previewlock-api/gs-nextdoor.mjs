import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {CommandError, fail, readJson, json, stable} from './gs-command.mjs';
import {createCommunicationsStore} from './gs-comms-store.mjs';

export const NEXTDOOR_VERSION = 'R1';
export const NEXTDOOR_PATH = '/Grill Sergeant/Command Center/nextdoor-private.json';
const hash = value => createHash('sha256').update(stable(value)).digest('hex');
const idPattern = /^[A-Za-z0-9_-]{12,90}$/;
const timezone = 'America/Chicago';
const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max && !value.includes('\0');
const authority = 'Keyth direct Nextdoor setup request, December 16, 2026; existing personal profile Wendell Grill Sergeant.';
function budget(nd) { if(Buffer.byteLength(JSON.stringify(nd))>512*1024)fail(413,'nextdoor_archive_required'); }
const films = [
 {id:'film-messenger-20261216', title:'A message for your son', topic:'Fatherhood', url:'https://www.instagram.com/reel/Dg9TFwjpVL0/',
  body:'Pensacola neighbors, some fathers find it hard to say what is in their hearts. This short film says it for them.\n\nSend it to your son. Tell him you are proud of him.\n\nA Grill Sergeant short film. Music by Glasco.'},
 {id:'film-five-things-20261216', title:'Before I drop dead, son', topic:'Fatherhood', url:'https://www.youtube.com/shorts/SNXfgyvup8Q',
  body:'Neighbors, there are things a father should say while he still has the chance. I made this film with dads and sons in mind.\n\nWatch it, then send it to the person you thought of. Say what matters before it is too late.\n\nA Grill Sergeant short film. Music by Glasco.'},
 {id:'film-confession-20261216', title:'There is something I need to confess', topic:'Fatherhood', url:'https://www.instagram.com/reel/DguUxTFBdpO/',
  body:'Pensacola neighbors, this one is for the dads carrying words they have never said out loud.\n\nThere is something I need to confess.\n\nIf it brings someone to mind, send it to them.\n\nA Grill Sergeant short film. Music by Glasco.'}
];

export function shareUrl(body) {
 if (!text(body, 3500) || encodeURIComponent(body).length > 3500) fail(400, 'share_text_too_long');
 return 'https://nextdoor.com/sharekit/?source=grill_sergeant&body=' + encodeURIComponent(body);
}
function publicUrl(value, receipt = false) {
 let u; try { u = new URL(value); } catch { fail(400, 'invalid_link'); }
 if (u.protocol !== 'https:' || u.username || u.password || u.hash || u.port) fail(400, 'invalid_link');
 if (receipt) {
  if (!['nextdoor.com', 'www.nextdoor.com'].includes(u.hostname) || !/^\/p\/[A-Za-z0-9_-]+\/?$/.test(u.pathname) || u.search) fail(400, 'nextdoor_post_link_required');
 } else {
  const allowed = ['youtube.com','www.youtube.com','youtu.be','instagram.com','www.instagram.com','facebook.com','www.facebook.com','tiktok.com','www.tiktok.com'];
  if (!allowed.includes(u.hostname) || u.searchParams.has('access_token') || value.length > 1200) fail(400, 'public_film_link_required');
 }
 return u.href;
}
function filmKey(value) {
 const u=new URL(value),host=u.hostname.replace(/^www\./,'');
 if(host==='youtu.be')return 'youtube:'+u.pathname.slice(1);
 if(host==='youtube.com')return 'youtube:'+(u.searchParams.get('v')||u.pathname.replace(/^\/(shorts|embed)\//,''));
 if(host==='instagram.com')return 'instagram:'+u.pathname.replace(/\/$/,'');
 return host+u.pathname.replace(/\/$/,'');
}
function initial(timestamp) {
 return {schema:1, version:1, profile:{type:'personal',name:'Wendell Grill Sergeant'},
  settings:{version:1,enabled:true,days:[2,5],hour:10,timezone}, authorityRef:authority, startedAt:timestamp,
  sources:structuredClone(films), drafts:[], runs:[]};
}
function parts(timestamp) {
 const p = Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(new Date(timestamp)).map(x=>[x.type,x.value]));
 return {date:`${p.year}-${p.month}-${p.day}`, hour:Number(p.hour)};
}
function latestSlot(settings, timestamp) {
 const local=parts(timestamp), day=new Date(local.date+'T12:00:00Z');
 for(let n=0;n<7;n++) {
  const d=new Date(day.getTime()-n*86400000),date=d.toISOString().slice(0,10);
  if(settings.days.includes(d.getUTCDay()) && (n>0 || local.hour>=settings.hour)) return date+'T'+String(settings.hour).padStart(2,'0');
 }
 return null;
}
function bodyFor(source) { return source.body.trim() + (source.url ? '\n\n'+source.url : ''); }
function makeDraft(nd, source, timestamp, slot) {
 const body=bodyFor(source); shareUrl(body);
 const id='nd-'+hash({slot,sourceId:source.id}).slice(0,32);
 return {id,version:1,title:source.title,topic:source.topic,sourceId:source.id,sourceUrl:source.url,body,
  state:'READY',preparedAt:timestamp,slot,history:[],handoffs:[],receipt:null};
}
export function prepareNext(data, timestamp, {manual=false, operationId=null}={}) {
 let initialized=false;
 if(!data.nextdoor) { data.nextdoor=initial(timestamp);initialized=true; }
 const nd=data.nextdoor;
 if(nd.schema!==1 || !Array.isArray(nd.drafts) || !Array.isArray(nd.sources) || !Array.isArray(nd.runs)) fail(502,'nextdoor_storage_invalid');
 if(!nd.settings.enabled && !manual) return {changed:initialized,status:'PAUSED'};
 if(operationId && nd.runs.some(r=>r.id===operationId)) return {changed:false,status:'ALREADY_PREPARED'};
 const start=parts(nd.startedAt),slot=manual ? 'manual-'+operationId : initialized ? 'start-'+start.date : latestSlot(nd.settings,timestamp);
 const activationSlot=start.date+'T'+String(start.hour).padStart(2,'0');
 if(!manual && !initialized && (!slot || slot<=activationSlot || nd.runs.some(r=>r.slot===slot))) return {changed:initialized,status:'NOT_DUE'};
 const source=nd.sources.find(s=>s.enabled!==false && !nd.drafts.some(d=>d.sourceId===s.id));
 if(nd.drafts.length>=200 || nd.runs.length>=500) return {changed:initialized,status:'ARCHIVE_REQUIRED'};
 const run={id:operationId||'run-'+hash({slot}).slice(0,32),slot,at:timestamp,status:source?'PREPARED':'NEEDS_FILM'};
 nd.runs.push(run);
 if(source) { const draft=makeDraft(nd,source,timestamp,slot); nd.drafts.push(draft);run.draftId=draft.id; }
 nd.version++;budget(nd); return {changed:true,status:run.status,draftId:run.draftId||null};
}
function view(data, rev, timestamp) {
 const nd=data.nextdoor||initial(timestamp);
 return {version:NEXTDOOR_VERSION,rev,initialized:Boolean(data.nextdoor),profile:nd.profile,settings:nd.settings,
  sources:nd.sources,drafts:nd.drafts.slice().reverse(),runs:nd.runs.slice(-12).reverse(),
  publishing:{mode:'nextdoor_sharekit',automatic:false,status:'USER_COMPLETED_SHARE',
   detail:'Draft preparation can run automatically. Nextdoor opens a prefilled composer; choose the audience and publish there. This page cannot confirm publication.'}};
}
const headers={'cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff',
 'content-security-policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"};
const assets={'/command/nextdoor/':['index.html','text/html; charset=utf-8'],'/command/nextdoor/app.mjs':['app.mjs','text/javascript; charset=utf-8'],'/command/nextdoor/style.css':['style.css','text/css; charset=utf-8']};

export function createNextdoor({authenticate,getToken,store=createCommunicationsStore(getToken,{path:NEXTDOOR_PATH}),clock=Date.now}={}) {
 let running=null,lastCheck=0;
 async function runDue({force=false}={}) {
  if(running) return running;
  if(!force && clock()-lastCheck<15*60000) return {status:'NOT_DUE'};
  running=(async()=>{
   let result;
   await store.update(data=>{result=prepareNext(data,new Date(clock()).toISOString());return result.changed?data:null;});
   lastCheck=clock();return result;
  })();
  try{return await running;}finally{running=null;}
 }
 async function route(req,res,url) {
  if(url.pathname==='/command/nextdoor' && req.method==='GET') {res.writeHead(303,{...headers,location:'/command/nextdoor/'});res.end();return true;}
  if(Object.hasOwn(assets,url.pathname) && ['GET','HEAD'].includes(req.method)) {
   try {
    const [name,type]=assets[url.pathname],bytes=await readFile(new URL('../../tools/command-center/nextdoor/'+name,import.meta.url));
    res.writeHead(200,{...headers,'content-type':type});res.end(req.method==='HEAD'?undefined:bytes);return true;
   } catch { return json(res,503,{error:'nextdoor_page_unavailable'}); }
  }
  if(!url.pathname.startsWith('/api/gs-nextdoor'))return false;
  const actor=authenticate(req);
  if(!actor)return json(res,401,{error:'unauthorized'});
  if(actor.kind!=='owner')return json(res,403,{error:'owner_access_required'});
  try {
   const timestamp=new Date(clock()).toISOString();
   if(req.method==='GET' && url.pathname==='/api/gs-nextdoor') {const current=await store.read();return json(res,200,view(current.data,current.rev,timestamp));}
   if(req.method!=='POST')return json(res,405,{error:'method_not_allowed'});
   const input=await readJson(req,65536);
   if(url.pathname==='/api/gs-nextdoor/prepare') {
    if(!idPattern.test(input.id||''))fail(400,'invalid_operation_id');
    let result;
    const saved=await store.update(data=>{result=prepareNext(data,timestamp,{manual:true,operationId:input.id});return result.changed?data:null;});
    return json(res,200,{...view(saved.data,saved.rev,timestamp),result});
   }
   let target=null;
   const saved=await store.update(data=>{
   target=null;
   const nd=data.nextdoor||initial(timestamp);
   data.nextdoor=nd;
   if(url.pathname==='/api/gs-nextdoor/settings') {
    if(typeof input.enabled!=='boolean' || !Array.isArray(input.days) || input.days.length<1 || input.days.length>7 || new Set(input.days).size!==input.days.length || input.days.some(d=>!Number.isInteger(d)||d<0||d>6) || !Number.isInteger(input.hour) || input.hour<0 || input.hour>23)fail(400,'invalid_preparation_schedule');
    if(input.settingsVersion!==(nd.settings.version||1))fail(409,'preparation_settings_changed');
    nd.settings={version:(nd.settings.version||1)+1,enabled:input.enabled,days:[...input.days].sort(),hour:input.hour,timezone};
   } else if(url.pathname==='/api/gs-nextdoor/source') {
    if(!idPattern.test(input.id||'') || !text(input.title,120) || !text(input.body,1800) || !['Fatherhood','Local pride','Humor','Veterans','Community'].includes(input.topic))fail(400,'invalid_source');
    const source={id:input.id,title:input.title.trim(),topic:input.topic,body:input.body.trim(),url:input.url?publicUrl(input.url):'',enabled:true,addedAt:timestamp};
    shareUrl(bodyFor(source));
    const previous=nd.sources.find(s=>s.id===source.id);
    if(previous){if(hash({...previous,addedAt:null})!==hash({...source,addedAt:null}))fail(409,'source_id_conflict');return null;}
    if(nd.sources.length>=200)fail(413,'source_archive_required');
    if(source.url && nd.sources.some(s=>s.url && filmKey(s.url)===filmKey(source.url)))fail(409,'film_already_added');
    nd.sources.push(source);
   } else {
    const draft=nd.drafts.find(d=>d.id===input.id);
    if(!draft)fail(404,'draft_not_found');
    if(input.version!==draft.version)fail(409,'draft_changed_reload');
    if(url.pathname==='/api/gs-nextdoor/draft') {
     if(draft.state!=='READY')fail(409,'handoff_already_prepared');
     if(!text(input.body,3500)||!text(input.title,120))fail(400,'invalid_draft');
     shareUrl(input.body);
     if(draft.history.length>=30)fail(413,'draft_history_limit');
     draft.history.push({version:draft.version,body:draft.body,title:draft.title,at:timestamp});
     draft.body=input.body.trim();draft.title=input.title.trim();draft.version++;
    } else if(url.pathname==='/api/gs-nextdoor/handoff') {
     if(draft.state==='LINK_RECORDED')fail(409,'posted_link_already_recorded');
     target=shareUrl(draft.body);const fingerprint=hash({body:draft.body,version:draft.version});
     if(!draft.handoffs.some(h=>h.fingerprint===fingerprint))draft.handoffs.push({at:timestamp,fingerprint,version:draft.version});
     draft.state='HANDOFF_PREPARED';
     // Opening only prepares a handoff. No provider call occurs in this retryable mutator.
    } else if(url.pathname==='/api/gs-nextdoor/receipt') {
     const postUrl=publicUrl(input.url,true);
     if(nd.drafts.some(d=>d.id!==draft.id && d.receipt?.url===postUrl))fail(409,'post_link_already_recorded');
     if(draft.receipt && draft.receipt.url!==postUrl)fail(409,'receipt_conflict');
     draft.receipt={url:postUrl,recordedAt:draft.receipt?.recordedAt||timestamp,source:'owner_recorded',verification:'UNVERIFIED'};draft.state='LINK_RECORDED';
    } else fail(404,'route_not_found');
   }
   nd.version++;budget(nd);return data;
   });
   return json(res,200,{...view(saved.data,saved.rev,timestamp),...(target?{shareUrl:target,publicationVerified:false}:{})});
  } catch(error) {return json(res,error instanceof CommandError?error.status:502,{error:error instanceof CommandError?error.code||error.message:'nextdoor_storage_unavailable'});}
 }
 return {route,runDue};
}
