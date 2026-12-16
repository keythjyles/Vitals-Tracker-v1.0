const params=new URLSearchParams(location.search),challenge=params.get('challenge'),state=params.get('state'),scheme=params.get('app')==='live'?'gsperformancelive':'gsperformance';
const status=document.getElementById('pair-status'),authorize=document.getElementById('pair-authorize');
const valid=/^[A-Za-z0-9_-]{43}$/.test(challenge||'')&&/^[A-Za-z0-9_-]{16,100}$/.test(state||'');
async function check(){
  if(!valid){status.textContent='Open Connect from the installed GS Performance app to pair this device.';return;}
  const r=await fetch('/api/gs-command/session',{credentials:'same-origin'}),s=await r.json();
  authorize.hidden=!s.connected;document.getElementById('pair-signin').hidden=s.connected;
  status.textContent=s.connected?'Command is signed in. Connect the performance app below.':'Sign in to Command, then return to this tab and check sign-in.';
}
authorize.onclick=async()=>{
  authorize.disabled=true;
  try{const r=await fetch('/api/gs-performance/widget/pair',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json','x-gs-command':'1'},body:JSON.stringify({challenge,state,refresh:true})}),d=await r.json();if(!r.ok)throw Error(d.error||'Pairing unavailable');status.textContent='Returning securely to GS Performance…';const link=document.getElementById('pair-return');link.href=scheme+'://pair?'+new URLSearchParams({code:d.code,state}).toString();link.hidden=false;location.href=link.href;}catch(e){status.textContent=e.message;authorize.disabled=false;}
};
document.getElementById('pair-check').onclick=()=>check().catch(e=>status.textContent=e.message);
window.addEventListener('focus',()=>check().catch(()=>{}));check().catch(e=>status.textContent=e.message);
