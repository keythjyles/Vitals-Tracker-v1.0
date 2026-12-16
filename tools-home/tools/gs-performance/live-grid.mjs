const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=(v,d=0)=>v===null||v===undefined?'—':Number(v).toLocaleString('en-US',{maximumFractionDigits:d,minimumFractionDigits:d});
const percent=v=>v===null||v===undefined?'—':number(v,1)+'%';
const signed=v=>v===null||v===undefined?'—':(v>0?'+':'')+number(v);
const stamp=v=>v?new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'}).format(new Date(v))+' CT':'No measured readings yet';
const keys=['title','qty','gain','growthPercent','vpm','vpmDeltaPercent'];
const labels=['Title','Qty','Gain','Growth %','VPM','VPM Δ%'];
const CACHE='gs-performance-grid-v3';
const copyTitle=value=>{
 const first=String(value??'').split(/\r\n?|\n|\u2028|\u2029/).find(line=>line.trim())||'—';
 const chars=Array.from(first.replace(/\s+/gu,' ').trim());
 return chars.length>64?chars.slice(0,63).join('').trimEnd()+'…':chars.join('');
};

export function createLiveGrid({api,onSelect=()=>{}}){
 let data=null,target=null,sizing=null,filter='',sort='gain',descending=true,facebook=null,loading=null,refreshing=null,notice='';
 let widths=[26,18,14,14,13,15];
 try{const stored=JSON.parse(localStorage.getItem('gs-performance-columns-v3'));if(Array.isArray(stored)&&stored.length===6&&stored.every(n=>typeof n==='number'&&n>=7&&n<=45)&&Math.abs(stored.reduce((a,b)=>a+b,0)-100)<.01)widths=stored;}catch{}
 function clear(){data=null;facebook=null;try{localStorage.removeItem(CACHE);}catch{}if(target)render();}
 function restore(){try{const stored=JSON.parse(localStorage.getItem(CACHE));if(stored?.schema==='GS-Performance-Grid-3'&&Array.isArray(stored.rows)&&stored.rows.length<=5000)data=stored;}catch{}}
 function rows(){
  return (data?.rows||[]).filter(r=>!filter||r.platform===filter).slice().sort((a,b)=>{const x=a[sort],y=b[sort];if(x===null||x===undefined)return y===null||y===undefined?0:1;if(y===null||y===undefined)return -1;const n=typeof x==='string'?x.localeCompare(y):x-y;return (descending?-n:n)||a.publicationId.localeCompare(b.publicationId);});
 }
 function totals(selected){const counted=selected.filter(r=>r.excludedFromTotals!==true),known=counted.filter(r=>r.qty!==null),valid=counted.filter(r=>r.gain!==null),baseline=valid.reduce((s,r)=>s+r.previousQty,0),gain=valid.reduce((s,r)=>s+r.gain,0),aligned=new Set(valid.map(r=>r.baselineAtUtc+'|'+r.observedAtUtc));return {qty:known.length?known.reduce((s,r)=>s+r.qty,0):null,gain:valid.length?gain:null,growthPercent:baseline>0?100*gain/baseline:null,vpm:valid.length&&aligned.size===1&&valid.every(r=>r.vpm!==null)?valid.reduce((s,r)=>s+r.vpm,0):null};}
 const cells=r=>[r.title,number(r.qty),signed(r.gain),percent(r.growthPercent),number(r.vpm,2),r.deltaLabel||'—'];
 function copyText(){const selected=rows(),t=totals(selected);return [labels.join('\t'),...selected.map(r=>[copyTitle(r.title),...cells(r).slice(1)].join('\t')),['TOTAL · '+selected.length,number(t.qty),signed(t.gain),percent(t.growthPercent),number(t.vpm,2),'—'].join('\t')].join('\n');}
 function fallback(text){const dialog=document.createElement('dialog');dialog.className='grid-copy-dialog';dialog.innerHTML='<label>Copy grid<textarea readonly></textarea></label><button type="button">Close</button>';dialog.querySelector('textarea').value=text;dialog.querySelector('button').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();const box=dialog.querySelector('textarea');box.focus();box.select();}
 async function copy(){const text=copyText();try{await navigator.clipboard.writeText(text);notice='Copied '+rows().length+' grid rows and the total.';render();}catch{fallback(text);}}
 function chart(selected){
  const valid=selected.filter(r=>r.gain!==null),height=Math.max(42,valid.length*18+20),max=Math.max(1,...valid.map(r=>Math.abs(r.gain)));
  if(!valid.length)return '<p class="grid-footnote">A gain chart appears after two matching API readings.</p>';
  return '<svg class="grid-gains" viewBox="0 0 350 '+height+'" role="img" aria-label="Measured view gains for displayed videos">'+valid.map((r,i)=>'<text x="2" y="'+(17+i*18)+'" fill="currentColor" font-size="11">'+esc(r.title.slice(0,15))+'</text><rect x="113" y="'+(5+i*18)+'" width="'+(Math.abs(r.gain)/max*170)+'" height="12" fill="'+(r.platform==='facebook'?'#438ac4':'#b96488')+'"/><text x="346" y="'+(17+i*18)+'" text-anchor="end" fill="currentColor" font-size="11">'+esc(signed(r.gain))+'</text>').join('')+'</svg>';
 }
 function render(){
  if(!target)return;const selected=rows(),t=totals(selected);
  target.innerHTML='<div class="grid-toolbar"><div role="group" aria-label="Platform filter">'+[['','All'],['facebook','FB'],['instagram','IG']].map(([value,label])=>'<button type="button" data-filter="'+value+'" aria-pressed="'+(filter===value)+'">'+label+'</button>').join('')+'</div><div><button type="button" data-copy aria-label="Copy grid">Copy</button><button type="button" data-share>Share</button></div></div>'+
   '<p class="grid-freshness" role="status">Readings: '+esc(stamp(data?.observedAtUtc))+(selected.some(r=>r.stale)?' · Older readings':'')+'</p>'+
   '<div class="grid-connection"><span>'+esc(facebook?.connected?'Facebook: '+facebook.page.name:facebook?.configured?'Connect Facebook to load current Reel data.':'Facebook API connection setup is needed.')+'</span> <button type="button" data-facebook>'+(facebook?.connected?'Facebook connection':'Connect Facebook')+'</button></div>'+
   '<div class="performance-table-container"><table class="performance-table" aria-label="Live performance grid"><colgroup>'+widths.map(w=>'<col style="width:'+w+'%">').join('')+'</colgroup><thead><tr>'+labels.map((label,i)=>'<th scope="col" aria-sort="'+(sort===keys[i]?(descending?'descending':'ascending'):'none')+'"><button type="button" data-sort="'+keys[i]+'">'+label+'</button>'+(i<5?'<span role="separator" aria-label="Resize '+label+' column" data-divider="'+i+'" tabindex="0"></span>':'')+'</th>').join('')+'</tr></thead><tbody>'+selected.map(r=>'<tr class="'+r.platform+'"><td><button type="button" data-publication="'+esc(r.publicationId)+'" title="'+esc(r.title)+'">'+esc(r.title)+'</button></td>'+cells(r).slice(1).map((cell,i)=>'<td'+(i>=3?' class="velocity '+esc(r.direction)+'"':'')+'>'+esc(cell)+'</td>').join('')+'</tr>').join('')+'</tbody><tfoot><tr><th scope="row">TOTAL · '+selected.length+'</th><td>'+number(t.qty)+'</td><td>'+signed(t.gain)+'</td><td>'+percent(t.growthPercent)+'</td><td>'+number(t.vpm,2)+'</td><td>—</td></tr></tfoot></table></div>'+
   (selected.length?'':'<p class="grid-footnote">No matching readings yet. Connect Facebook once, then Refresh pulls its Reel metrics directly.</p>')+
   chart(selected)+'<p class="grid-footnote">'+esc(data?.note||'Measurements load from the API. Missing values remain unavailable.')+'</p><p class="grid-notice" aria-live="polite">'+esc(notice)+'</p>';
  fitNumbers();
  target.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;render();});
  target.querySelectorAll('[data-sort]').forEach(b=>b.onclick=()=>{descending=sort===b.dataset.sort?!descending:true;sort=b.dataset.sort;render();});
  target.querySelectorAll('[data-publication]').forEach(b=>b.onclick=()=>onSelect(b.dataset.publication));
  target.querySelector('[data-copy]').onclick=copy;
  target.querySelector('[data-share]').onclick=async()=>{if(!navigator.share)return copy();try{await navigator.share({title:'GS Performance',text:copyText()});}catch(e){if(e.name!=='AbortError')fallback(copyText());}};
  target.querySelector('[data-facebook]').onclick=()=>connectionPanel();
  target.querySelectorAll('[data-divider]').forEach(handle=>{
   const i=Number(handle.dataset.divider);
   const resize=change=>{const d=Math.max(7-widths[i],Math.min(widths[i+1]-7,change));widths[i]+=d;widths[i+1]-=d;target.querySelectorAll('col').forEach((c,j)=>c.style.width=widths[j]+'%');fitNumbers();try{localStorage.setItem('gs-performance-columns-v3',JSON.stringify(widths));}catch{}};
   handle.onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();resize(e.key==='ArrowLeft'?-1:1);}};
   handle.onpointerdown=e=>{e.preventDefault();let x=e.clientX;handle.setPointerCapture(e.pointerId);handle.onpointermove=move=>{const next=move.clientX;resize((next-x)/target.clientWidth*100);x=next;};handle.onpointerup=()=>{handle.onpointermove=null;handle.onpointerup=null;};};
  });
 }
 function fitNumbers(){
  if(!target)return;
  for(const cell of target.querySelectorAll('td:not(:first-child),tfoot th,thead th button')){
   const box=cell.getBoundingClientRect();if(box.width<=0)continue;
   cell.style.fontSize='';
   const style=getComputedStyle(cell),available=box.width-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)-parseFloat(style.borderLeftWidth)-parseFloat(style.borderRightWidth),range=document.createRange();
   range.selectNodeContents(cell);let size=parseFloat(style.fontSize);
   // scrollWidth/clientWidth round to whole pixels and can conceal a clipped
   // percent sign. Measure the actual text against the fractional content width.
   while(range.getBoundingClientRect().width>available-.25&&size>6){size=Math.max(6,size-.25);cell.style.fontSize=size+'px';}
  }
 }
 addEventListener('resize',fitNumbers);
 async function connectionPanel(){
  try{facebook=await api('/api/gs-performance/facebook/status');}catch(e){notice='Facebook connection check: '+e.message;render();return;}
  const dialog=document.createElement('dialog');dialog.className='facebook-connect-dialog';
  dialog.innerHTML='<h2>Facebook connection</h2><p>Connect your Facebook Page to read Reel plays and watch time. The app does not publish posts or send messages.</p><p data-result role="status"></p>'+(facebook.needsPageSelection?'<label>Choose your Page<select data-page>'+facebook.pages.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+' · '+esc(p.id)+'</option>').join('')+'</select></label><button data-select type="button">Use this Page</button>':'')+'<button data-connect type="button">'+(facebook.connected?'Reconnect Facebook':'Continue to Facebook')+'</button>'+
   (!facebook.configured?'<details open><summary>Connect the existing Meta app</summary><form><label>Meta app ID<input name="appId" inputmode="numeric" required autocomplete="off"></label><label>App secret<input name="appSecret" type="password" required autocomplete="new-password"></label><p>Facebook Login callback: <code>'+esc(facebook.callbackUri)+'</code></p><button type="submit">Save connection settings</button></form></details>':'')+'<button data-close type="button">Close</button>';
  document.body.append(dialog);dialog.showModal();dialog.onclose=()=>dialog.remove();dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  const output=dialog.querySelector('[data-result]');output.textContent=facebook.connected?'Connected to '+facebook.page.name+' · '+facebook.page.id:facebook.error||'Ready for Facebook authorization.';
  dialog.querySelector('[data-connect]').onclick=async()=>{try{const f=await api('/api/gs-performance/facebook/connect',{method:'POST'});location.assign(f.url);}catch(e){output.textContent=e.message;}};
  const form=dialog.querySelector('form');if(form)form.onsubmit=async e=>{e.preventDefault();try{const values=Object.fromEntries(new FormData(form));await api('/api/gs-performance/facebook/app',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(values)});form.reset();output.textContent='Connection settings saved. Continue to Facebook to authorize your Page.';}catch(error){output.textContent=error.message;}};
  const select=dialog.querySelector('[data-select]');if(select)select.onclick=async()=>{try{await api('/api/gs-performance/facebook/page',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({pageId:dialog.querySelector('[data-page]').value})});dialog.close();await refresh();}catch(e){output.textContent=e.message;}};
 }
 async function load(){
  if(loading)return loading;
  loading=(async()=>{try{const result=await api('/api/gs-performance/grid');data=result;try{localStorage.setItem(CACHE,JSON.stringify(data));}catch{}render();}catch(e){if(e.message==='Authentication required')clear();throw e;}})().finally(()=>loading=null);return loading;
 }
 async function refresh(){
  if(refreshing)return refreshing;
  refreshing=(async()=>{notice='Pulling current Facebook metrics…';render();try{const fb=await api('/api/gs-performance/widget/refresh',{method:'POST'});await load();if(fb?.status==='success'||fb?.status==='partial')notice='Facebook readings saved: '+stamp(fb.observedAtUtc)+(fb.status==='partial'?' · Remaining videos will continue next cycle.':'');else notice=fb?.status==='skipped_checkpoint'?'Facebook collection is waiting. Saved readings retained.':'No new Facebook readings returned. Saved readings retained.';if(fb?.errorCategory)notice+=' '+fb.errorCategory;render();return fb;}catch(e){notice='Refresh: '+e.message+'. Saved readings retained.';render();throw e;}})().finally(()=>refreshing=null);return refreshing;
 }
 async function attach(element){sizing?.disconnect();target=element;sizing??=new ResizeObserver(fitNumbers);sizing.observe(target);render();try{facebook=await api('/api/gs-performance/facebook/status');render();}catch{}}
 return {attach,load,refresh,restore,clear,copyText,connectionPanel};
}
