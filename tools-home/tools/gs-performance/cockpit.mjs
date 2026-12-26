import {createRefresh,sourceDescription} from './cockpit-refresh.mjs';
import {columns,defaults,preferences,selectRows,totals,value,number,signed,percent,age,oldReading,copyGrid,safePostUrl,known} from './cockpit-grid.mjs';
const $=id=>document.getElementById(id),CACHE='gs-cockpit-layout-v2';let data=null,selectedId=null,selection=null,prefs=preferences();
try{prefs=preferences(JSON.parse(localStorage.getItem(CACHE)||'{}'));}catch{}
function save(){try{localStorage.setItem(CACHE,JSON.stringify({...prefs,query:''}));}catch{}}
const stamp=s=>s&&Number.isFinite(Date.parse(s))?new Date(s).toLocaleString('en-US',{timeZone:'America/Chicago'})+' CT':'Unavailable';
function cell(tag,text){const el=document.createElement(tag);el.textContent=text;return el;}
function setupColumns(){
 $('cols').replaceChildren();$('head').replaceChildren();$('width-controls').replaceChildren();
 const star=document.createElement('col');star.style.width='32px';$('cols').append(star);const pin=cell('th','★');pin.className='watch';pin.setAttribute('aria-label','Watched release');$('head').append(pin);
 for(const c of columns){const col=document.createElement('col');col.dataset.column=c.key;$('cols').append(col);const th=document.createElement('th');th.dataset.key=c.key;const box=document.createElement('div'),sort=cell('button',c.label);sort.type='button';sort.setAttribute('aria-label','Sort by '+c.label);sort.onclick=()=>{prefs.descending=prefs.sort===c.key?!prefs.descending:true;prefs.sort=c.key;save();render();};box.append(sort);
  const handle=document.createElement('span');handle.className='resize';handle.tabIndex=0;handle.setAttribute('role','separator');handle.setAttribute('aria-label','Resize '+c.label);handle.setAttribute('aria-orientation','vertical');handle.setAttribute('aria-valuemin',String(c.min));handle.setAttribute('aria-valuemax','1600');
  const change=n=>{prefs.widths[c.key]=Math.max(c.min,Math.min(1600,Math.round(n)));applyLayout();};
  handle.onpointerdown=e=>{e.preventDefault();e.stopPropagation();const x=e.clientX,w=prefs.widths[c.key];handle.setPointerCapture(e.pointerId);handle.onpointermove=m=>change(w+m.clientX-x);handle.onpointerup=()=>{handle.onpointermove=null;handle.onpointerup=null;save();};handle.onpointercancel=()=>{handle.onpointermove=null;save();};};handle.onclick=e=>e.stopPropagation();handle.onkeydown=e=>{if(['ArrowLeft','ArrowRight','Home'].includes(e.key)){e.preventDefault();e.stopPropagation();change(e.key==='Home'?c.width:prefs.widths[c.key]+(e.key==='ArrowLeft'?-8:8));save();}};box.append(handle);th.append(box);$('head').append(th);
  const label=document.createElement('label');label.append(document.createTextNode(c.label+' '));const input=document.createElement('input');input.type='number';input.min=String(c.min);input.max='1600';input.step='1';input.dataset.width=c.key;input.setAttribute('aria-label',c.label+' column width');input.onchange=()=>{const n=Number(input.value);if(!Number.isFinite(n)||!Number.isInteger(n)){input.value=String(prefs.widths[c.key]);return;}change(n);save();};label.append(input);$('width-controls').append(label);
 }
 applyLayout();
}
function applyLayout(){document.documentElement.style.setProperty('--row',prefs.rowHeight+'px');document.documentElement.style.setProperty('--font',prefs.fontSize+'px');$('grid').style.width=(32+columns.reduce((n,c)=>n+prefs.widths[c.key],0))+'px';for(const c of columns){$('cols').querySelector('[data-column="'+c.key+'"]').style.width=prefs.widths[c.key]+'px';$('head').querySelector('[data-key="'+c.key+'"] .resize').setAttribute('aria-valuenow',String(prefs.widths[c.key]));const input=$('width-controls').querySelector('[data-width="'+c.key+'"]');if(document.activeElement!==input)input.value=String(prefs.widths[c.key]);}}
function render(){
 if(!data)return;selection=selectRows(data.grid.rows,prefs);const t=totals(selection.platformRows),watched=new Set(prefs.watched);$('views').textContent=number(t.qty);$('gain').textContent=signed(t.gain);$('growth').textContent=percent(t.growthPercent);$('pace').textContent=number(t.vpm,2);$('row-summary').textContent=(prefs.all?'All '+selection.ranked.length:prefs.watchOnly?selection.rows.length+' watched':selection.ranked.length+' ranked')+(selection.extra.length?' + '+selection.extra.length+' watched':'')+' · '+selection.matching+' match · '+selection.platformRows.length+' platform films'+(prefs.currentFirst?' · Current first':'');$('coverage').textContent='Totals include '+t.counted+' counted films; '+t.excluded+' excluded. '+t.comparable+' have comparable last readings. Search, row count and watch mode do not change totals.';
 $('rows').replaceChildren();for(const row of selection.rows){const tr=document.createElement('tr');tr.dataset.id=row.publicationId;tr.className=(oldReading(row)?'old ':'')+(watched.has(row.publicationId)?'watched':'');tr.onclick=()=>openCard(row.publicationId);const pin=document.createElement('td');pin.className='watch';const star=cell('button',watched.has(row.publicationId)?'★':'☆');star.type='button';star.setAttribute('aria-pressed',String(watched.has(row.publicationId)));star.setAttribute('aria-label',(watched.has(row.publicationId)?'Unwatch ':'Watch ')+row.title);star.onclick=e=>{e.stopPropagation();toggleWatch(row.publicationId);};pin.append(star);tr.append(pin);
  for(const c of columns){const td=document.createElement('td');td.dataset.column=c.key;if(c.key==='title'){td.className='title';const button=document.createElement('button');button.type='button';button.title=row.title;button.setAttribute('aria-label','Open '+row.title+' · '+row.platform);const platform=cell('span',row.platform==='facebook'?'FB':'IG');platform.className='platform';button.append(platform);if(oldReading(row)){const marker=cell('span',row.observedAtUtc?'OLD':'WAIT');marker.className='marker';button.append(marker);}button.append(document.createTextNode(value(row,c.key)));td.append(button);}else{const span=cell('span',value(row,c.key));span.className='cell'+(['gain','growthPercent','vpmDeltaPercent'].includes(c.key)?known(row[c.key])&&row[c.key]<0?' down':known(row[c.key])&&row[c.key]>0?' up':'':'');span.title=c.label+': '+value(row,c.key);td.append(span);}tr.append(td);}$('rows').append(tr);
 }
 $('empty').hidden=selection.rows.length>0;$('total-row').replaceChildren(cell('td',''));const values=['TOTAL · '+t.counted,number(t.qty),signed(t.gain),percent(t.growthPercent),number(t.vpm,2),'—','—'];for(const text of values){const td=document.createElement('td');td.append(Object.assign(cell('span',text),{className:'cell'}));$('total-row').append(td);}for(const th of $('head').querySelectorAll('[data-key]')){th.setAttribute('aria-sort',th.dataset.key===prefs.sort?(prefs.descending?'descending':'ascending'):'none');const c=columns.find(c=>c.key===th.dataset.key);th.querySelector('button').textContent=c.label+(prefs.sort===c.key?(prefs.descending?' ↓':' ↑'):'');}
 $('watch-only').textContent='Watching '+prefs.watched.length;$('watch-only').setAttribute('aria-pressed',String(prefs.watchOnly));$('all').setAttribute('aria-pressed',String(prefs.all));$('row-count').disabled=prefs.all;applyLayout();
}
function fillList(id,pairs){const root=$(id);root.replaceChildren();for(const [label,text] of pairs)root.append(cell('dt',label),cell('dd',text));}
function toggleWatch(id){const set=new Set(prefs.watched);set.has(id)?set.delete(id):set.add(id);prefs.watched=[...set];save();render();if($('card').open&&selectedId)renderCard();}
function renderCard(){const r=data.grid.rows.find(r=>r.publicationId===selectedId);if(!r){selectedId=null;$('card').close();return;}const elapsed=(Date.parse(r.observedAtUtc)-Date.parse(r.baselineAtUtc))/60000,revision=r.revision||r.deltaLabel==='REV';$('card-title').textContent=r.title;$('card-status').textContent=(r.platform==='facebook'?'Facebook':'Instagram')+' · '+(oldReading(r)?'Older / waiting reading':'Current reading')+' · '+age(r)+' old'+(r.excludedFromTotals?' · Excluded from totals':' · Included in totals')+(revision?' · Counter correction (REV)':'');$('card-kpis').replaceChildren();for(const [label,text] of [['Views',number(r.qty)],['Gain',signed(r.gain)],['Growth',percent(r.growthPercent)],['VPM',number(r.vpm,2)]]){const div=document.createElement('div');div.append(cell('span',label),cell('strong',text));$('card-kpis').append(div);}
 $('card-watch').textContent=prefs.watched.includes(r.publicationId)?'Unwatch release':'Watch release';$('card-watch').setAttribute('aria-pressed',String(prefs.watched.includes(r.publicationId)));const href=safePostUrl(r.publicationUrl);$('open-post').hidden=!href;if(href)$('open-post').href=href;else $('open-post').removeAttribute('href');
 fillList('card-movement',[['Previous views',number(r.previousQty)],['Gain since previous reading',signed(r.gain)],['Growth from previous views',percent(r.growthPercent)],['Pace change',value(r,'vpmDeltaPercent')],['Current pace',known(r.vpm)?number(r.vpm,2)+' views/min':'—'],['Hourly pace',known(r.vpm)?number(r.vpm*60)+' views/hour':'—'],['Comparison interval',Number.isFinite(elapsed)&&elapsed>0?number(elapsed,2)+' minutes':'—'],['Counter status',revision?'REV · corrected counter; not a measured loss of viewers':'No counter correction recorded']]);
 const m=r.metrics||{};fillList('card-metrics',[['Likes',number(m.likes)],['Comments',number(m.comments)],['Shares',number(m.shares)],['Saves',number(m.saves)],['Attributed follows',number(m.attributed_follows)],['Watch time',known(m.watch_time_seconds)?number(m.watch_time_seconds/3600,2)+' hours':'—'],['Average watch time',known(m.average_watch_seconds)?number(m.average_watch_seconds,2)+' seconds':'—'],['Availability','— means unavailable in this checkpoint. Engagement values must match this reading time and source.']]);
 fillList('card-reading',[['Observed',stamp(r.observedAtUtc)],['Previous reading',stamp(r.baselineAtUtc)],['Released',stamp(r.publishedAtUtc)],['Scope',r.scope||'Unavailable'],['Source',r.source||'Unavailable'],['Totals',r.excludedFromTotals?r.totalsExclusionReason||'Excluded':'Counted'],['Checkpoint',stamp(data.checkpoint?.sourceUpdatedAtUtc)],['Publication ID',r.publicationId]]);
}
function openCard(id){selectedId=id;for(const d of $('card').querySelectorAll('details'))d.open=false;renderCard();if(!$('card').open)$('card').showModal();}
const refreshOptions={
 onBusy:value=>{$('refresh').disabled=value;$('refresh').textContent=value?'Refreshing…':'Refresh';$('refresh').setAttribute('aria-busy',String(value));$('copy').disabled=value;},
 onData:next=>{data=next;render();$('sources').textContent=sourceDescription(data,prefs.platform);if($('card').open)renderCard();},
 onStatus:(text,level)=>{$('status').textContent=text;$('status').dataset.level=level;},
 onSignIn:show=>{$('signin').hidden=!show;},onReconnect:show=>{$('reconnect').hidden=!show;},
 pending:{get:()=>{try{return sessionStorage.getItem('gs-cockpit-refresh-pending-v1');}catch{return null;}},set:value=>{try{value?sessionStorage.setItem('gs-cockpit-refresh-pending-v1',value):sessionStorage.removeItem('gs-cockpit-refresh-pending-v1');}catch{}}}
};
const refresher=createRefresh(refreshOptions);
const refresh=()=>refresher.refresh({collect:true,platform:prefs.platform});
$('row-count').value=String(prefs.count);$('platform').value=prefs.platform;$('row-height').value=String(prefs.rowHeight);$('font-size').value=String(prefs.fontSize);$('current-first').checked=prefs.currentFirst;
$('row-count').onchange=()=>{const n=Number($('row-count').value);if(!Number.isSafeInteger(n)||n<1){$('row-count').setCustomValidity('Enter a positive whole number');$('row-count').reportValidity();return;}$('row-count').setCustomValidity('');prefs.count=n;save();render();};$('all').onclick=()=>{prefs.all=!prefs.all;save();render();};$('platform').onchange=()=>{prefs.platform=$('platform').value;save();render();if(data)$('sources').textContent=sourceDescription(data,prefs.platform);};$('watch-only').onclick=()=>{prefs.watchOnly=!prefs.watchOnly;save();render();};$('search').oninput=()=>{prefs.query=$('search').value;render();};$('current-first').onchange=()=>{prefs.currentFirst=$('current-first').checked;save();render();};$('row-height').onchange=()=>{prefs.rowHeight=Number($('row-height').value);save();applyLayout();};$('font-size').onchange=()=>{prefs.fontSize=Number($('font-size').value);save();applyLayout();};$('reset-layout').onclick=()=>{prefs.widths={...defaults.widths};prefs.rowHeight=32;prefs.fontSize=16;$('row-height').value='32';$('font-size').value='16';save();applyLayout();};$('refresh').onclick=refresh;$('close-card').onclick=()=>$('card').close();$('card-watch').onclick=()=>toggleWatch(selectedId);$('copy').onclick=async()=>{if(!data||!selection)return;try{await navigator.clipboard.writeText(copyGrid(selection.rows,totals(selection.platformRows)));$('copy-status').hidden=false;$('copy-status').textContent='Copied displayed rows and full platform totals';}catch{$('copy-status').hidden=false;$('copy-status').textContent='Copy unavailable in this browser';}};
setupColumns();
function topTen(){
 const main=document.querySelector('main');
 for(const node of main.children)if(!['status','signin','reconnect','card'].includes(node.id)&&!node.matches('header'))node.hidden=true;
 $('copy').hidden=true;
 $('refresh').style.minHeight='48px';
 const header=main.querySelector('header');
 header.querySelector('h1').textContent='Facebook · Top 10';
 document.title='Top 10 · Grill Sergeant';
 document.documentElement.style.overscrollBehaviorY='none';
 const panel=cell('section',''),controls=cell('div',''),list=cell('div',''),note=cell('p','');
 panel.style.cssText='max-width:700px;margin:auto;padding:0 8px 32px';
 controls.style.cssText='display:flex;gap:6px;flex-wrap:wrap';
 list.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px';
 panel.append(controls,note,list);
 $('signin').after(panel);
 const back=cell('a','Full dashboard');back.href='./';panel.append(back);
 let metric='vpm',start=null,armed=false;
 function draw(){
  for(const el of controls.children) {
   const active=metric===el.dataset.metric;
   el.setAttribute('aria-pressed',String(active));
   el.style.cssText='flex:1;min-height:46px;font-weight:700;background:'+(active?'#ffe161;color:#121722':'#24334a;color:white');
  }
  if(!data)return;
  const rows=data.grid.rows.filter(r=>r.platform==='facebook'&&!r.excludedFromTotals);
  const ranked=selectRows(rows,preferences({platform:'facebook',count:10,sort:metric,currentFirst:metric!=='qty'})).ranked;
  note.textContent=ranked.length?ranked.length+' of '+rows.length+' films · '+(metric==='qty'?'Total views':'Recent readings first')+' · Pull down to refresh':'No Facebook readings available';
  list.replaceChildren();
  for(const [i,r] of ranked.entries()){
   const tile=cell('button','');
   tile.style.cssText='display:flex;flex-direction:column;align-items:stretch;text-align:left;white-space:normal;overflow-wrap:anywhere;background:#101b2a;color:white;border:1px solid #405069;border-radius:12px;padding:10px;gap:5px;min-height:158px;height:auto;font:600 16px/1.2 system-ui';
   const rank=cell('span','#'+(i+1)+' · '+(oldReading(r)?'Old · ':'')+age(r));
   rank.style.cssText='color:'+(oldReading(r)?'#ffbd7c':'#bfd1e9')+';font-size:14px';
   const suffix=rows.some(x=>x!==r&&x.title===r.title)?' · '+String(r.publicationId).slice(-5):'';
   const title=cell('strong',(r.title||'Untitled')+suffix);
   const count=cell('span',number(r.qty)+' views');
   count.style.cssText='margin-top:auto;font-size:18px';
   const pace=cell('strong',number(r.vpm,2)+' / min');
   pace.style.cssText='color:#ffe161;font-size:21px';
   const gain=cell('span',signed(r.gain)+' views');
   gain.style.color='#acf2d2';
   tile.append(rank,title,count,pace,gain);
   tile.onclick=()=>openCard(r.publicationId);
   list.append(tile);
  }
 }
 for(const [key,label] of [['vpm','Per min'],['qty','Views'],['gain','Gain']]){
  const b=cell('button',label);b.dataset.metric=key;b.onclick=()=>{metric=key;draw()};controls.append(b);
 }
 draw();
 const reader=createRefresh({...refreshOptions,onData:next=>{data=next;draw();if($('card').open)renderCard();}});
 const update=()=>reader.refresh({collect:true,platform:'facebook'});
 $('refresh').onclick=update;
 window.addEventListener('touchstart',e=>{
  start=window.scrollY<=0&&e.touches.length===1&&!$('card').open&&!$('refresh').disabled?e.touches[0].clientY:null;
  armed=false;
 },{passive:true});
 window.addEventListener('touchmove',e=>{
  if(start===null)return;
  if(e.touches.length!==1||window.scrollY>0){start=null;armed=false;}
  else armed=e.touches[0].clientY-start>=80;
  $('refresh').textContent=armed?'Release':'Refresh';
 },{passive:true});
 function finish(e){
  const run=armed&&e.type==='touchend'&&!$('refresh').disabled;
  start=null;armed=false;
  if(!$('refresh').disabled)$('refresh').textContent='Refresh';
  if(run)update();
 }
 window.addEventListener('touchend',finish);
 window.addEventListener('touchcancel',finish);
 reader.refresh({platform:'facebook'});
}
if(new URLSearchParams(location.search).has('top10'))topTen();
else {
 const link=cell('a','Facebook Top 10');
 link.href='?top10';link.style.cssText='display:block;padding:12px 0;font-weight:bold';
 $('sources').after(link);
 refresher.refresh({platform:prefs.platform});
}


