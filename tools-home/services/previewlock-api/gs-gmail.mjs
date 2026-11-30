// GS Gmail connector. Server-side only; no credentials or message content in logs.
const BASE='https://gmail.googleapis.com/gmail/v1/users/me';
export function createGsGmail(env=process.env,request=fetch){
 const configured=Boolean(env.GS_GMAIL_CLIENT_ID&&env.GS_GMAIL_CLIENT_SECRET&&env.GS_GMAIL_REFRESH_TOKEN);
 let cached=null,pending=null;
 async function token(){
  if(!configured)throw Error('gmail_not_configured');
  if(cached&&cached.until>Date.now()+60000)return cached.value;
  if(!pending)pending=(async()=>{
   const body=new URLSearchParams({client_id:env.GS_GMAIL_CLIENT_ID,client_secret:env.GS_GMAIL_CLIENT_SECRET,refresh_token:env.GS_GMAIL_REFRESH_TOKEN,grant_type:'refresh_token'});
   const r=await request('https://oauth2.googleapis.com/token',{method:'POST',body});
   if(!r.ok)throw Error('gmail_refresh_failed');
   const d=await r.json();if(!d.access_token)throw Error('gmail_invalid_token');
   cached={value:d.access_token,until:Date.now()+Number(d.expires_in||3600)*1000};return cached.value;
  })();
  try{return await pending}finally{pending=null}
 }
 async function get(path){
  const r=await request(BASE+path,{headers:{authorization:'Bearer '+await token()}});
  if(!r.ok){if(r.status===401)cached=null;throw Error('gmail_read_failed')}
  return r.json();
 }
 const alias=role=>{if(!/^0[0-5]$/.test(role))throw Error('invalid_role');return 'grill.sergeant.collection+gs'+role+'@gmail.com'};
 async function list(role,pageToken){
  const q=new URLSearchParams({q:'to:'+alias(role),maxResults:'25'});
  if(pageToken)q.set('pageToken',pageToken);
  return get('/messages?'+q);
 }
 async function profile(){const p=await get('/profile');if(p.emailAddress!=='grill.sergeant.collection@gmail.com')throw Error('gmail_account_mismatch');return {emailAddress:p.emailAddress}}
 async function read(role,id){
  if(!/^[a-zA-Z0-9_-]{1,128}$/.test(id))throw Error('invalid_message_id');
  const d=await get('/messages/'+id+'?format=metadata&metadataHeaders=To&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date');
  const headers=d.payload?.headers||[];
  const recipients=headers.filter(h=>h.name.toLowerCase()==='to').flatMap(h=>h.value.toLowerCase().match(/[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+/g)||[]);
  if(!recipients.includes(alias(role)))throw Error('gmail_role_mismatch');
  return {id:d.id,threadId:d.threadId,headers,snippet:d.snippet||'',internalDate:d.internalDate};
 }
 return {configured,profile,list,read};
}
