const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=n=>n===null||n===undefined?'—':Number(n).toLocaleString('en-US',{maximumFractionDigits:3});
export function fourLineGraph(profile){
  const bins=profile.bins||[],duration=profile.durationSeconds||Math.max(1,...bins.map(b=>b.endSec));
  const conditional=profile.ovationScale==='percent_remaining_audience',unit=conditional?'% remaining audience':'relative share index ×';
  const lines=[{key:'retentionPct',name:'Retention',color:'#60a5fa',side:'left'},{key:'likeSharePct',name:'Likes distribution',color:'#ffd60a',side:'left'},{key:'ovationValue',name:'Ovation',color:'#4ade80',side:'right'},{key:'fanScore',name:'Fan Score',color:'#f472b6',side:'right'}];
  const w=760,h=340,p={l:80,r:110,t:25,b:58},pw=w-p.l-p.r,ph=h-p.t-p.b;
  const maxR=Math.max(1,...bins.flatMap(b=>[b.ovationValue,b.fanScore]).filter(v=>v!==null&&Number.isFinite(v)))*1.05;
  const x=t=>p.l+t/duration*pw,y=(v,side)=>p.t+ph-v/(side==='left'?100:maxR)*ph;
  const grid=[0,25,50,75,100].map(v=>`<line x1="${p.l}" y1="${y(v,'left')}" x2="${w-p.r}" y2="${y(v,'left')}" stroke="#444"/><text x="${p.l-8}" y="${y(v,'left')+4}" text-anchor="end" fill="currentColor" font-size="24">${v}%</text><text x="${w-p.r+8}" y="${y(v,'left')+4}" fill="currentColor" font-size="24">${num(maxR*v/100)}</text>`).join('');
  const paths=lines.map(line=>{
    let fresh=true,previousEnd=null;const path=bins.map(b=>{if(previousEnd!==null&&b.startSec>previousEnd+0.01)fresh=true;previousEnd=b.endSec;const value=b[line.key];if(value===null||!Number.isFinite(value)){fresh=true;return '';}const prefix=fresh?'M':'L';fresh=false;return `${prefix}${x(b.startSec).toFixed(2)},${y(value,line.side).toFixed(2)}`;}).join(' ');
    const dots=bins.filter(b=>b[line.key]!==null&&Number.isFinite(b[line.key])).map(b=>`<circle cx="${x(b.startSec)}" cy="${y(b[line.key],line.side)}" r="2.5" fill="${line.color}"><title>${esc(line.name)} at ${b.startSec}s: ${num(b[line.key])}${line.side==='left'?'%':' '+unit}</title></circle>`).join('');
    return `<path d="${path}" fill="none" stroke="${line.color}" stroke-width="3"/>${dots}`;
  }).join('');
  const ticks=[0,.25,.5,.75,1].map(v=>`<text x="${x(duration*v)}" y="${h-25}" fill="currentColor" text-anchor="middle" font-size="24">${num(duration*v)}s</text>`).join('');
  return `<div class="chart-wrap"><h3>Retention · Likes distribution · Ovation · Fan Score</h3><p>Left scale: retention and distribution of total likes (%). Right scale: ${esc(unit)}. Absolute elapsed watch time stays on the horizontal axis.</p><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Four synchronized performance lines, absolute watch seconds; separate explicitly labeled left and right scales"><title>Creative Resonance, ${duration} seconds</title>${grid}${paths}${ticks}</svg><div class="graph-legend">${lines.map(l=>`<span style="color:${l.color}">● ${l.name}</span>`).join(' · ')}</div><p class="kpi-sub">${conditional?'Conditional response uses the explicitly matched audience and likes cohort.':'Cohort is unverified. Ovation is a relative like-share index, not a percentage of viewers who reacted.'} Fan Score = Ovation × elapsed / duration. Tiny denominators and missing observations remain gaps. ${profile.smoothingSeconds?profile.smoothingSeconds+'-second smoothing':'Raw observations'}.</p><details><summary>Accessible graph data and scales</summary><div class="table-scroll"><table><thead><tr><th>Watch seconds</th><th>Retention %</th><th>Likes share %</th><th>Ovation (${esc(unit)})</th><th>Fan Score</th><th>Flags</th></tr></thead><tbody>${bins.map(b=>`<tr><td>${b.startSec}</td><td>${num(b.retentionPct)}</td><td>${num(b.likeSharePct)}</td><td>${num(b.ovationValue)}</td><td>${num(b.fanScore)}</td><td>${esc((b.confidenceFlags||[]).join(', '))}</td></tr>`).join('')}</tbody></table></div></details></div>`;
}
export function overviewExtras(summary){
  const a=summary.accounting;if(!a)return '';
  return `<div class="card"><h2>Today in Central Time</h2><div class="kpi-grid"><div><div class="kpi-label">GS TOTAL VIEWS</div><div class="kpi-value">${num(a.totalCatalogViews)}</div><div>Measured catalog · partial platform coverage</div></div><div><div class="kpi-label">TODAY +VIEWS</div><div class="kpi-value">${num(a.todayViews)}</div><div>${esc(a.todayBaseline)} baseline</div></div><div><div class="kpi-label">CURRENT VPM</div><div class="kpi-value">${num(a.vpm)}</div><div>${num(a.viewsPerSecond)} views/second</div></div><div><div class="kpi-label">HOTTEST VIDEO</div><strong>${esc(a.hottestVideo?.title||'Awaiting comparable observations')}</strong></div><div><div class="kpi-label">FOLLOWERS TODAY</div><div class="kpi-value">${num(a.followersToday)}</div></div></div><p>${esc(a.reportingNote)} ${a.coverage.partial} partial-day baselines; ${a.coverage.midnight} exact midnight baselines. ${a.coverage.excluded.length} releases excluded from the total.</p><p>${a.stale?'⚠ Some observations are stale.':'Observed data available.'} Provider updates may be delayed. Latest observation: ${a.observedAtUtc?esc(new Date(a.observedAtUtc).toLocaleString('en-US',{timeZone:'America/Chicago'}))+' CT':'Unavailable'}</p><a class="btn" href="/tools/gs-performance/guide.html">Guide &amp; Android overlay installation</a> <a class="btn" href="/tools/gs-performance/gs-performance.apk">Download Android overlay</a><details><summary>Daily per-release accounting</summary><div class="table-scroll"><table><tr><th>Release</th><th>Views</th><th>Today increase</th><th>Baseline</th><th>VPM</th></tr>${a.items.map(x=>`<tr><td>${esc(x.title)} (${esc(x.platform)})</td><td>${num(x.currentViews)}</td><td>${num(x.day.increase)}</td><td>${esc(x.day.baseline)} ${esc(x.day.baselineAtUtc||'')}</td><td>${num(x.vpm)}</td></tr>`).join('')}</table></div></details></div>`;
}
export function screenshotPanel({target,api,publications,onSaved}){
  const el=document.createElement('div');el.className='card';el.id='screenshot-ingestion';
  el.innerHTML=`<h2>Read a screenshot</h2><p>Choose a screenshot; text recognition runs on this device. Select the release and the view scope to attach its observations. Ambiguous numbers are held for review. You do not need to type the numbers.</p><label>Screenshot<input id="shot-file" type="file" accept="image/png,image/jpeg,image/webp"></label><label>Release<select id="shot-pub"><option value="">Hold for identification</option>${publications.map(p=>`<option value="${esc(p.publicationId)}">${esc(p.publicationTitle)} (${esc(p.platform)})</option>`).join('')}</select></label><label>Views shown on screenshot<select id="shot-scope"><option value="">Unknown — hold for review</option><option value="platform_native">This platform only</option><option value="cross_post_combined">Combined Facebook + Instagram</option><option value="facebook_specific">Facebook only</option><option value="instagram_specific">Instagram only</option></select></label><button id="shot-read" type="button" class="primary">Read &amp; save screenshot</button><p id="shot-status" role="status" aria-live="polite"></p><pre id="shot-result"></pre>`;
  const reviewButton=document.createElement('button');reviewButton.type='button';reviewButton.textContent='Review saved screenshots';
  const queue=document.createElement('div');el.append(reviewButton,queue);
  reviewButton.onclick=async()=>{
    try{
      const data=await api('/api/gs-performance/screenshots');
      const held=(data.screenshots||[]).filter(s=>s.status!=='ingested');
      queue.innerHTML=held.length?held.map(s=>`<div class="card"><p>Saved ${esc(s.recordedAtUtc)} · ${esc(s.sha256.slice(0,12))}</p><p>${esc(JSON.stringify(s.extracted.metrics))}</p>${s.extracted.ambiguous.length||s.ocrConfidence<65?'<p>Recognition needs source review; this receipt remains held.</p>':`<label>Release<select data-release="${s.sha256}"><option value="">Select release</option>${publications.map(p=>`<option value="${esc(p.publicationId)}">${esc(p.publicationTitle)} (${esc(p.platform)})</option>`).join('')}</select></label><label>Scope<select data-scope="${s.sha256}"><option value="platform_native">This platform only</option><option value="cross_post_combined">Combined Meta</option></select></label><button type="button" data-resolve="${s.sha256}">Attach observations</button>`}</div>`).join(''):'<p>No screenshots are waiting for identification.</p>';
      queue.querySelectorAll('[data-resolve]').forEach(button=>button.onclick=async()=>{
        const hash=button.dataset.resolve,pub=queue.querySelector(`[data-release="${hash}"]`).value,scope=queue.querySelector(`[data-scope="${hash}"]`).value;
        if(!pub)return;
        try{await api('/api/gs-performance/screenshots/'+hash+'/resolve',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({publicationId:pub,metricScope:scope,confirmIdentity:true})});reviewButton.click();}catch(e){el.querySelector('#shot-status').textContent=e.message;}
      });
    }catch(e){el.querySelector('#shot-status').textContent=e.message;}
  };
  target.prepend(el);
  el.querySelector('#shot-read').onclick=async()=>{
    const button=el.querySelector('#shot-read'),status=el.querySelector('#shot-status'),file=el.querySelector('#shot-file').files[0];
    if(!file){status.textContent='Choose a screenshot first.';return;}if(file.size>4e6){status.textContent='Choose an image smaller than 4 MB.';return;}
    button.disabled=true;let worker;
    try{
      status.textContent='Loading local text recognition…';
      if(!globalThis.Tesseract)await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='/tools/gs-performance/ocr/tesseract.min.js';s.onload=resolve;s.onerror=()=>reject(Error('OCR download unavailable; your image has not been submitted'));document.head.append(s);});
      worker=await Tesseract.createWorker('eng',1,{workerPath:'/tools/gs-performance/ocr/worker.min.js',corePath:'/tools/gs-performance/ocr/core',langPath:'/tools/gs-performance/ocr/lang',gzip:false,logger:m=>{status.textContent='Reading screenshot: '+(m.status||'working')+(m.progress?' '+Math.round(m.progress*100)+'%':'');}});
      const {data}=await worker.recognize(file);
      const imageDataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});
      const pub=el.querySelector('#shot-pub').value,scope=el.querySelector('#shot-scope').value;
      const result=await api('/api/gs-performance/screenshots',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({imageDataUrl,ocrText:data.text,ocrConfidence:data.confidence,publicationId:pub,metricScope:scope,confirmIdentity:Boolean(pub&&scope),observedAtUtc:new Date().toISOString(),timestampBasis:'import_time_partial'})});
      status.textContent=result.duplicate?'Already saved — no observations counted twice.':result.receipt.status==='ingested'?'Screenshot saved and observations ingested. Timestamp uses import time; daily baseline is partial.':'Screenshot saved for review; uncertain observations were held.';
      el.querySelector('#shot-result').textContent=JSON.stringify(result.receipt.extracted,null,2);if(onSaved)onSaved();
    }catch(e){status.textContent=e.message;}finally{button.disabled=false;if(worker)await worker.terminate();}
  };
}
