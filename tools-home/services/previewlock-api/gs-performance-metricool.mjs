// Deterministic bridge from actual connected Metricool MCP responses to the durable inbox.
import {chicagoToUtcIso} from './gs-performance-store.mjs';
import {presentNumber} from './gs-performance-accounting.mjs';
import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const published=raw=>{if(!/^\d{14}$/.test(String(raw)))return null;const s=String(raw);return chicagoToUtcIso(+s.slice(0,4),+s.slice(4,6),+s.slice(6,8),+s.slice(8,10),+s.slice(10,12),+s.slice(12,14));};
export function metricoolBatch({instagramRows=[],tiktokRows=[],observedAtUtc,reportingWindow}){
  if(!Number.isFinite(Date.parse(observedAtUtc)))throw Error('Actual MCP retrieval timestamp required');
  const publications=[];
  for(const r of instagramRows){
    if(r.length!==11||!r[1])throw Error('Instagram field order must be IGRE02,04,06,03,23,10,07,21,12,24,25');
    const [date,id,url,caption,views,likes,comments,shares,saves,average,watch]=r;
    publications.push({platform:'instagram',platformAccountId:'29301605639502084',nativePublicationId:String(id),publicationUrl:url,publicationTitle:String(caption||id).split('\n')[0].slice(0,180),publishedAtUtc:published(date),metricScope:'platform_native',designation:'unclassified',versionLabel:'Unmapped',metrics:{views,likes,comments,shares,saves,average_watch_seconds:average,watch_time_seconds:watch}});
  }
  for(const r of tiktokRows){
    if(r.length!==10)throw Error('TikTok field order must be TKPO02,03,05,07,08,09,10,23,06,14');
    const [date,url,caption,views,likes,comments,shares,saves,duration,watch]=r,id=String(url||'').match(/\/video\/(\d+)/)?.[1];if(!id)continue;
    publications.push({platform:'tiktok',platformAccountId:'7580450939582465079',nativePublicationId:id,publicationUrl:url,publicationTitle:String(caption||id).split('\n')[0].slice(0,180),publishedAtUtc:published(date),durationSeconds:presentNumber(duration)?Number(duration):null,metricScope:'platform_native',designation:'unclassified',versionLabel:'Unmapped',metrics:{views,likes,comments,shares,saves,watch_time_seconds:watch}});
  }
  for(const p of publications)p.metrics=Object.fromEntries(Object.entries(p.metrics).filter(([,v])=>presentNumber(v)).map(([k,v])=>[k,Number(v)]));
  return {schema:'GS-Performance-Observation-Batch-2',source:'metricool_mcp',observedAtUtc,providerReportingTimestampUtc:null,reportingWindow:reportingWindow||{from:'2026-10-01',timezone:'America/Chicago',definition:'IGRE23 organic native Instagram views; TKPO07 TikTok cumulative views; published-date range, delayed provider counters'},publications};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const input=JSON.parse(await readFile(process.argv[2],'utf8'));await writeFile(process.argv[3],JSON.stringify(metricoolBatch(input),null,2)+'\n');}
