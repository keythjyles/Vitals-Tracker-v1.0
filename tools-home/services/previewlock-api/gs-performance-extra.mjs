import {performanceGrid} from './gs-performance-grid.mjs';
import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {widgetSummary,centralDay,midnightUtc} from './gs-performance-accounting.mjs';
import {appendStarsReport,starsSummary} from './gs-performance-stars.mjs';
import {ingestBatch,extractScreenshotMetrics} from './gs-performance-ingest.mjs';
const eq=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const headers={'content-type':'application/json; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff'};
const send=(res,status,data)=>{res.writeHead(status,headers);res.end(JSON.stringify(data));return true;};
async function body(req,max=6e6){let raw='';for await(const c of req){raw+=c;if(Buffer.byteLength(raw)>max)throw Object.assign(Error('request_too_large'),{status:413});}try{return JSON.parse(raw||'{}');}catch{throw Object.assign(Error('invalid_json'),{status:400});}}
export function createPerformanceExtra({store,authenticate,evidence,facebookSource=null,views=null,cockpit=null,env=process.env,now=()=>new Date().toISOString()}){
  const secret=env.GS_COMMAND_SESSION_KEY||env.PREVIEWLOCK_SETUP_KEY||'';
  const codes=new Map();
  const sign=v=>createHmac('sha256',secret).update('GS performance read only v2:'+v).digest('base64url');
  const issue=(refresh=false)=>{const data=Buffer.from(JSON.stringify({scope:'performance.widget.read',refresh,expiresAt:Date.parse(now())+30*86400000,nonce:randomBytes(24).toString('base64url')})).toString('base64url');return data+'.'+sign(data);};
  function readToken(req,needRefresh=false){const token=String(req.headers.authorization||'').replace(/^Bearer /,'');if(token.length>1500||!secret)return false;const [data,mac,extra]=token.split('.');if(extra||!data||!eq(mac,sign(data)))return false;try{const x=JSON.parse(Buffer.from(data,'base64url'));return x.scope==='performance.widget.read'&&(!needRefresh||x.refresh===true)&&x.expiresAt>Date.parse(now());}catch{return false;}}
  async function route(req,res,url){
    const p=url.pathname,actor=await authenticate(req),owner=actor?.kind==='owner';
    if(['/api/gs-performance/widget','/api/gs-performance/cockpit'].includes(p)&&req.method==='GET'){
      if(!owner&&!readToken(req))return send(res,401,{error:'unauthorized'});
      if(cockpit)return send(res,200,await cockpit.read({platform:url.searchParams.get('platform')||'',publicationId:url.searchParams.get('publicationId')||''}));
      if(views)return send(res,200,await views.read('widget',{platform:url.searchParams.get('platform')||'',publicationId:url.searchParams.get('publicationId')||''}));
      const snapshot=await store.read();return send(res,200,{...widgetSummary(snapshot,now(),{platform:url.searchParams.get('platform')||'',publicationId:url.searchParams.get('publicationId')||''}),grid:performanceGrid(snapshot,now(),url.searchParams.get('platform')||'')});
    }
    if(p==='/api/gs-performance/widget/refresh'&&req.method==='POST'){
      if(!owner&&!readToken(req,true))return send(res,403,{error:'refresh_pairing_required'});
      if(!facebookSource)return send(res,503,{error:'facebook_source_unavailable'});
      return send(res,200,await facebookSource.collect({force:true}));
    }
    if(p==='/api/gs-performance/widget/pair'&&req.method==='POST'){
      if(!owner||!secret)return send(res,403,{error:'owner_required'});
      const b=await body(req,4096);
      if(!/^[A-Za-z0-9_-]{43}$/.test(b.challenge||'')||!/^[A-Za-z0-9_-]{16,100}$/.test(b.state||''))return send(res,400,{error:'invalid_pair_request'});
      for(const [k,v] of codes)if(v.expire<Date.parse(now()))codes.delete(k);
      if(codes.size>=100)return send(res,429,{error:'too_many_pairings'});
      const code=randomBytes(32).toString('base64url'),expire=Date.parse(now())+300000;
      codes.set(createHash('sha256').update(code).digest('hex'),{challenge:b.challenge,expire,refresh:b.refresh===true});
      return send(res,201,{code,expiresAtUtc:new Date(expire).toISOString()});
    }
    if(p==='/api/gs-performance/widget/exchange'&&req.method==='POST'){
      const b=await body(req,4096);
      if(!/^[A-Za-z0-9_-]{43}$/.test(b.code||'')||!/^[A-Za-z0-9._~-]{43,128}$/.test(b.verifier||''))return send(res,400,{error:'invalid_pair_exchange'});
      const key=createHash('sha256').update(b.code).digest('hex'),record=codes.get(key);
      if(!record||record.expire<Date.parse(now())||!eq(record.challenge,createHash('sha256').update(b.verifier).digest('base64url')))return send(res,403,{error:'pair_exchange_expired_or_invalid'});
      codes.delete(key);
      return send(res,201,{token:issue(record.refresh),expiresAtUtc:new Date(Date.parse(now())+30*86400000).toISOString()});
    }
    if(!p.startsWith('/api/gs-performance/'))return false;
    const shotResolve=p.match(/^\/api\/gs-performance\/screenshots\/([a-f0-9]{64})\/resolve$/);
    if(shotResolve&&req.method==='POST'){
      if(!owner)return send(res,403,{error:'owner_required'});
      const b=await body(req,4096);
      if(b.confirmIdentity!==true||!['platform_native','cross_post_combined','facebook_specific','instagram_specific'].includes(b.metricScope))return send(res,400,{error:'confirm_release_and_scope'});
      const result=await store.update(s=>{
        const shot=(s.screenshots||[]).find(x=>x.sha256===shotResolve[1]),pub=s.publications.find(x=>x.publicationId===b.publicationId);
        if(!shot||!pub)throw Object.assign(Error('screenshot_or_publication_not_found'),{status:404});
        if(shot.status==='ingested')return {duplicate:true,receipt:shot};
        if(shot.extracted.ambiguous.length||!present(shot.extracted.metrics.views)||shot.ocrConfidence<65)throw Object.assign(Error('ocr_needs_source_review'),{status:409});
        const scope=shot.extracted.metricScope==='cross_post_combined'?'cross_post_combined':b.metricScope;
        ingestBatch(s,{schema:'GS-Performance-Observation-Batch-2',source:'screenshot_ocr',sourceReference:shot.sha256,confidence:shot.ocrConfidence,observedAtUtc:shot.observedAtUtc,publications:[{...pub,metricScope:scope,metrics:shot.extracted.metrics}]});
        shot.resolutions||=[];shot.resolutions.push({publicationId:pub.publicationId,metricScope:scope,atUtc:now()});shot.publicationId=pub.publicationId;shot.status='ingested';return {receipt:shot,duplicate:false};
      });return send(res,200,{...result.result,persisted:true});
    }
    if(['/api/gs-performance/observations/batch','/api/gs-performance/screenshots','/api/gs-performance/settings','/api/gs-performance/publication-map','/api/gs-performance/daily','/api/gs-performance/resources','/api/gs-performance/stars/reports'].includes(p)&&!owner)return send(res,403,{error:'owner_required'});
    if(p==='/api/gs-performance/stars/reports'&&req.method==='POST'){
      const b=await body(req,20000),r=await store.update(s=>appendStarsReport(s,b));return send(res,201,{...r.result,persisted:r.receipt.persisted});
    }
    if(p==='/api/gs-performance/stars/reports'&&req.method==='GET'){
      if(!owner)return send(res,403,{error:'owner_required'});return send(res,200,starsSummary(await store.read(),now()));
    }
    if(p==='/api/gs-performance/observations/batch'&&req.method==='POST'){
      const b=await body(req),result=await store.update(s=>ingestBatch(s,b));return send(res,201,{...result.result,persisted:result.receipt.persisted});
    }
    if(p==='/api/gs-performance/screenshots'&&req.method==='POST'){
      const b=await body(req),match=String(b.imageDataUrl||'').match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=\s]+)$/);
      if(!match)return send(res,400,{error:'image_required'});
      const bytes=Buffer.from(match[2],'base64'),hash=createHash('sha256').update(bytes).digest('hex');
      const magic=match[1]==='png'?bytes.subarray(1,4).toString()==='PNG':match[1]==='jpeg'?bytes[0]===255&&bytes[1]===216:bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
      if(!magic||bytes.length<30||bytes.length>4e6)return send(res,400,{error:'invalid_or_oversized_image'});
      const state=await store.read(),prior=(state.screenshots||[]).find(x=>x.sha256===hash);
      if(prior)return send(res,200,{duplicate:true,receipt:prior});
      const extracted=extractScreenshotMetrics(String(b.ocrText||'').slice(0,50000));
      const saved=await evidence.save(hash,bytes,match[1]);
      const result=await store.update(s=>{
        s.screenshots||=[];const duplicate=s.screenshots.find(x=>x.sha256===hash);if(duplicate)return {duplicate:true,receipt:duplicate};
        const pub=s.publications.find(x=>x.publicationId===b.publicationId);
        const timestamp=Number.isFinite(Date.parse(b.observedAtUtc))?new Date(b.observedAtUtc).toISOString():now();
        const scope=extracted.metricScope==='cross_post_combined'?'cross_post_combined':b.metricScope;
        const confidence=Number(b.ocrConfidence);
        const ready=Boolean(pub&&['platform_native','cross_post_combined','facebook_specific','instagram_specific'].includes(scope)&&present(extracted.metrics.views)&&!extracted.ambiguous.length&&confidence>=65&&b.confirmIdentity===true);
        const receipt={...saved,publicationId:pub?.publicationId||null,ocrText:String(b.ocrText||'').slice(0,50000),ocrConfidence:Number.isFinite(confidence)?confidence:null,extracted,observedAtUtc:timestamp,timestampBasis:b.timestampBasis||'import_time_partial',status:ready?'ingested':'needs_review',recordedAtUtc:now()};
        s.screenshots.push(receipt);
        if(ready)ingestBatch(s,{schema:'GS-Performance-Observation-Batch-2',source:'screenshot_ocr',sourceReference:hash,confidence,observedAtUtc:timestamp,publications:[{...pub,metricScope:scope,metrics:extracted.metrics}]});
        return {receipt,duplicate:false};
      });return send(res,201,{...result.result,persisted:true});
    }
    if(p==='/api/gs-performance/screenshots'&&req.method==='GET')return send(res,200,{screenshots:(await store.read()).screenshots||[]});
    if(p==='/api/gs-performance/publication-map'&&req.method==='POST'){
      const b=await body(req,10000);const r=await store.update(s=>{const pub=s.publications.find(p=>p.publicationId===b.publicationId);if(!pub)throw Object.assign(Error('publication_not_found'),{status:404});for(const k of ['productionId','versionLabel','designation','crosspostGroupId','internalAssetVersionId'])if(typeof b[k]==='string'&&b[k].length<=200)pub[k]=b[k];pub.manualProductionOverride=true;pub.manualVersionOverride=true;pub.manualDesignationOverride=true;return pub;});return send(res,200,{publication:r.result});
    }
    if(p==='/api/gs-performance/settings'&&req.method==='POST'){
      const b=await body(req,4096);await store.update(s=>{if(typeof b.autoCollect==='boolean')s.settings.autoCollect=b.autoCollect;});return send(res,200,{settings:(await store.read()).settings});
    }
    if(p==='/api/gs-performance/daily'&&req.method==='GET'){
      const s=await store.read(),date=url.searchParams.get('date');const at=date&&/^\d{4}-\d{2}-\d{2}$/.test(date)?new Date(Date.parse(midnightUtc(new Date(Date.parse(date+'T18:00:00Z')+86400000).toISOString()))-1).toISOString():now();return send(res,200,{date:centralDay(at),...widgetSummary(s,at)});
    }
    if(p==='/api/gs-performance/resources'&&req.method==='GET'){
      const s=await store.read();return send(res,200,{workCredits:null,workCreditsLabel:'Not exposed by host',additionalCashSpendCents:0,collectionRequests:s.collectionRuns.reduce((a,r)=>a+(r.requestCount||0),0),retainedRuns:s.collectionRuns.length,scope:'Retained provider collection runs; not account billing',automatedAIAnalysisCalls:0,screenshotEngine:'Local Tesseract OCR',inboxReceipts:(s.ingestionReceipts||[]).length,settings:s.settings});
    }
    return false;
  }
  return async(...args)=>{try{return await route(...args);}catch(e){if(e.status===503)args[1].setHeader?.('retry-after','30');return send(args[1],e.status||502,{error:e.status?e.message:'performance_operation_failed',...(e.status===503?{retryAfterSeconds:30,message:'Saved readings retained. Refresh is waiting for memory.'}:{})});}};
}
const present=v=>v!==null&&v!==undefined&&Number.isFinite(Number(v));
