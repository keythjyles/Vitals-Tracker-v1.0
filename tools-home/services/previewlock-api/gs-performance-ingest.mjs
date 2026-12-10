// Validated observations from connected MCP tools and local screenshot OCR.
import {computeResonanceProfile,validateResonanceInput} from './gs-performance-math.mjs';
import {createHash} from 'node:crypto';
import {upsertAccount,upsertPublication,upsertProduction,appendMetricSnapshot,appendAccountSnapshot} from './gs-performance-store.mjs';
import {appendStarsReport} from './gs-performance-stars.mjs';
import {presentNumber} from './gs-performance-accounting.mjs';
export function ingestBatch(state,batch) {
  if(batch?.schema!=='GS-Performance-Observation-Batch-2'||!Array.isArray(batch.publications)||batch.publications.length>2000||!Number.isFinite(Date.parse(batch.observedAtUtc)))throw Error('invalid_observation_batch');
  const hash=createHash('sha256').update(JSON.stringify(batch)).digest('hex');
  state.ingestionReceipts||=[];
  if(state.ingestionReceipts.some(r=>r.sha256===hash))return {duplicate:true,sha256:hash,inserted:0};
  let inserted=0;
  for(const input of batch.publications){
    if(!['instagram','facebook','youtube','tiktok','nextdoor'].includes(input.platform)||!input.nativePublicationId||String(input.nativePublicationId).length>150)throw Error('invalid_publication_identity');
    if(!['platform_native','cross_post_combined','facebook_specific','instagram_specific'].includes(input.metricScope))throw Error('explicit_metric_scope_required');
    const platform=input.platform,acct='acct_'+platform+'_'+String(input.platformAccountId||'gs'),id='pub_'+platform+'_'+input.nativePublicationId;
    const productionId=input.productionId||'prod_'+platform+'_'+input.nativePublicationId;
    const priorAccount=state.accounts.find(a=>a.accountId===acct),metadataOnly=batch.source==='publishing_registry_metadata';
    upsertAccount(state,{accountId:acct,platform,displayName:input.platformAccountId||'Grill Sergeant',externalAccountId:input.platformAccountId||'gs',connectionStatus:metadataOnly&&priorAccount?priorAccount.connectionStatus:batch.source==='metricool_mcp'?'connected':'manual_only',sourceProvider:metadataOnly&&priorAccount?priorAccount.sourceProvider:batch.source,lastCheckedAtUtc:metadataOnly?priorAccount?.lastCheckedAtUtc||null:batch.observedAtUtc});
    upsertProduction(state,{productionId,title:input.publicationTitle||input.nativePublicationId,category:input.contentCategory||'Fatherhood',assetVersion:input.versionLabel||'Unmapped'});
    const pub=upsertPublication(state,{...input,publicationId:id,productionId,accountId:acct,publicationTitle:input.publicationTitle||input.nativePublicationId,dataSource:batch.source,designation:input.designation||'unclassified',versionLabel:input.versionLabel||'Unmapped',collectionStatus:'active'});
    for(const [name,value] of Object.entries(input.metrics||{})){
      if(!['views','likes','shares','comments','saves','watch_time_seconds','average_watch_seconds','attributed_follows','reach','revenue_cents','stars'].includes(name)||!presentNumber(value)||Number(value)<0)continue;
      const r=appendMetricSnapshot(state,{publicationId:pub.publicationId,observationTimestampUtc:batch.observedAtUtc,providerReportingTimestampUtc:batch.providerReportingTimestampUtc||null,source:batch.source,metricName:name,metricValue:Number(value),metricScope:input.metricScope||'platform_native',qualityStatus:batch.source==='metricool_mcp'?'provider_delayed':batch.qualityStatus||'screenshot_ocr',sourceReference:batch.sourceReference||hash,confidence:batch.confidence??null,reportingWindow:batch.reportingWindow||null});
      if(r.inserted)inserted++;
    }
  }
  for(const a of batch.accounts||[]){
    const acct=state.accounts.find(x=>x.platform===a.platform&&x.externalAccountId===a.platformAccountId);
    if(!acct)continue;
    for(const [name,value] of Object.entries(a.metrics||{}))if(['followers','subscribers','storefront_visits','product_clicks'].includes(name)&&presentNumber(value))appendAccountSnapshot(state,{accountId:acct.accountId,source:batch.source,observationTimestampUtc:batch.observedAtUtc,metricName:name,metricValue:Number(value)});
  }
  for(const profile of batch.resonanceProfiles||[]){
    if(!/^reference_[A-Za-z0-9_-]{5,100}$/.test(profile.publicationId||'')&&!state.publications.some(p=>p.publicationId===profile.publicationId))throw Error('profile_identity_required');
    validateResonanceInput(profile);const rec={...profile,...computeResonanceProfile(profile),source:batch.source,recordedAtUtc:batch.observedAtUtc};
    state.resonanceHistory||=[];state.resonanceHistory.push(structuredClone(rec));const old=state.resonanceProfiles.findIndex(p=>p.publicationId===rec.publicationId);if(old<0)state.resonanceProfiles.push(rec);else state.resonanceProfiles[old]=rec;
  }
  for(const report of batch.starsReports||[])appendStarsReport(state,{source:batch.source,observedAtUtc:batch.observedAtUtc,...report});
  const receipt={sha256:hash,source:batch.source,observedAtUtc:batch.observedAtUtc,inserted,publications:batch.publications.length};
  state.ingestionReceipts.push(receipt);return receipt;
}
export function extractScreenshotMetrics(text) {
  const lines=String(text||'').replace(/\r/g,'').split('\n').map(x=>x.trim()).filter(Boolean);
  const metrics={},ambiguous=[];
  const n=v=>{const m=String(v).replace(/,/g,'').match(/^([0-9]+(?:\.[0-9]+)?)\s*([KMB])?$/i);return m?Number(m[1])*({K:1000,M:1e6,B:1e9}[m[2]?.toUpperCase()]||1):null;};
  const labels={views:/^(?:total\s+)?(?:views|plays)$/i,likes:/^likes$/i,comments:/^comments$/i,shares:/^shares$/i,saves:/^(?:saves|saved)$/i,attributed_follows:/^(?:follows|new followers)$/i};
  for(const [key,label] of Object.entries(labels)){
    const found=[];
    for(let i=0;i<lines.length;i++){
      const same=lines[i].match(/^((?:total\s+)?[a-z ]+)\s*[:\-]?\s+([0-9][0-9,.]*\s*[KMB]?)$/i);
      if(same&&label.test(same[1].trim()))found.push(n(same[2]));
      else if(label.test(lines[i])){const after=n(lines[i+1]),before=n(lines[i-1]);if(after!==null&&before!==null&&after!==before)ambiguous.push(key);else if(after!==null||before!==null)found.push(after??before);}
    }
    const unique=[...new Set(found.filter(x=>x!==null))];if(unique.length===1&&!ambiguous.includes(key))metrics[key]=unique[0];else if(unique.length>1)ambiguous.push(key);
  }
  const combined=/facebook.*instagram|instagram.*facebook|includes.*facebook|across.*meta/i.test(text);
  return {metrics,ambiguous:[...new Set(ambiguous)],metricScope:combined?'cross_post_combined':'unverified',confidence:Object.keys(metrics).length&&!ambiguous.length?'candidate':'needs_review'};
}
export function createEvidenceStorage(getToken,request=fetch){
  const base='/Grill Sergeant/GS Performance Monitor';
  return {
    async save(hash,bytes,extension){
      const t=await getToken();
      const path=`${base}/screenshots/${hash}.${extension}`;
      const mk=await request('https://api.dropboxapi.com/2/files/create_folder_v2',{method:'POST',headers:{authorization:'Bearer '+t,'content-type':'application/json'},body:JSON.stringify({path:base+'/screenshots',autorename:false})});
      if(!mk.ok&&mk.status!==409)throw Error('evidence_folder_failed');
      const r=await request('https://content.dropboxapi.com/2/files/upload',{method:'POST',headers:{authorization:'Bearer '+t,'content-type':'application/octet-stream','dropbox-api-arg':JSON.stringify({path,mode:{'.tag':'add'},autorename:false,strict_conflict:true,mute:true})},body:bytes});
      if(!r.ok&&r.status!==409)throw Error('evidence_save_failed');
      // Independently read provider bytes, including a same-name conflict; a 409 alone proves nothing.
      const check=await request('https://content.dropboxapi.com/2/files/download',{method:'POST',headers:{authorization:'Bearer '+t,'dropbox-api-arg':JSON.stringify({path})}});
      if(!check.ok)throw Error('evidence_readback_failed');
      const actual=Buffer.from(await check.arrayBuffer());
      if(actual.length!==bytes.length||createHash('sha256').update(actual).digest('hex')!==hash)throw Error('evidence_readback_mismatch');
      const metadata=JSON.parse(check.headers.get('dropbox-api-result')||'{}');
      return {path,sha256:hash,bytes:bytes.length,rev:metadata.rev||null,contentHash:metadata.content_hash||null,readbackVerified:true};
    },
    async readInbox(knownVersions=[]){
      const t=await getToken(),path=base+'/inbox';
      const r=await request('https://api.dropboxapi.com/2/files/list_folder',{method:'POST',headers:{authorization:'Bearer '+t,'content-type':'application/json'},body:JSON.stringify({path,limit:100})});
      if(r.status===409)return [];
      if(!r.ok)throw Error('inbox_unavailable');
      let data=await r.json();const batches=[],pending=[];let pages=0;
      while(true){
        pending.push(...(data.entries||[]).filter(x=>x['.tag']==='file'&&/\.json$/.test(x.name)&&x.size<2e6&&!knownVersions.includes(x.id+':'+x.rev)));
        if(pending.length>=50||!data.has_more)break;
        if(++pages>100)throw Error('inbox_page_limit');
        const next=await request('https://api.dropboxapi.com/2/files/list_folder/continue',{method:'POST',headers:{authorization:'Bearer '+t,'content-type':'application/json'},body:JSON.stringify({cursor:data.cursor})});
        if(!next.ok)throw Error('inbox_pagination_failed');data=await next.json();
      }
      for(const f of pending.slice(0,50)){
        const d=await request('https://content.dropboxapi.com/2/files/download',{method:'POST',headers:{authorization:'Bearer '+t,'dropbox-api-arg':JSON.stringify({path:f.id})}});
        if(d.ok)batches.push({id:f.id,version:f.id+':'+f.rev,batch:await d.json()});
      }
      return batches;
    }
  };
}
