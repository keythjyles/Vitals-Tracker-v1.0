// Deterministic bridge from actual connected Metricool MCP responses to the durable inbox.
import {presentNumber} from './gs-performance-accounting.mjs';
import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
// Provider date-with-time fields are UTC, independently matched against native publication anchors.
export const metricoolPublishedUtc=raw=>{if(!/^\d{14}$/.test(String(raw)))return null;const s=String(raw),iso=`${s.slice(0,4)}-${s.slice(4,6)}-${s.slice(6,8)}T${s.slice(8,10)}:${s.slice(10,12)}:${s.slice(12,14)}Z`,n=Date.parse(iso);return Number.isFinite(n)&&new Date(n).toISOString().replace(/[-:TZ.]/g,'').slice(0,14)===s?new Date(n).toISOString():null;};
const published=metricoolPublishedUtc;
export function metricoolBatch({instagramRows=[],tiktokRows=[],youtubeRows=[],excludeYoutubeVideoIds=[],observedAtUtc,reportingWindow}){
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
  // All-videos period counters represent a full published-life counter only if the window
  // begins before publication. Older records remain held rather than mislabeled as lifetime.
  const heldYoutubeRows=[],windowStart=Date.parse(reportingWindow?.from||'2026-10-01T00:00:00-05:00');
  for(const r of youtubeRows){
    if(r.length!==11||!r[1])throw Error('YouTube field order must be YTVV02,04,05,17,06,07,08,09,11,12,14');
    const [date,id,url,title,views,minutes,average,likes,comments,shares,revenue]=r;
    if(excludeYoutubeVideoIds.includes(String(id)))continue;
    const at=published(date);
    if(!at||!Number.isFinite(windowStart)||Date.parse(at)<windowStart){heldYoutubeRows.push({nativePublicationId:String(id),reason:'period_does_not_cover_published_life',raw:r});continue;}
    publications.push({platform:'youtube',platformAccountId:'UCxAxAQfCu8gnDzeRb1gPNcQ',nativePublicationId:String(id),publicationUrl:url,publicationTitle:String(title||id),publishedAtUtc:at,metricScope:'platform_native',designation:'unclassified',versionLabel:'Unmapped',metrics:{views,likes,comments,shares,average_watch_seconds:average,watch_time_seconds:presentNumber(minutes)?Number(minutes)*60:null}});
    // Revenue currency is not supplied by this connector; do not invent USD cents.
  }
  for(const p of publications)p.metrics=Object.fromEntries(Object.entries(p.metrics).filter(([,v])=>presentNumber(v)).map(([k,v])=>[k,Number(v)]));
  return {schema:'GS-Performance-Observation-Batch-2',source:'metricool_mcp',observedAtUtc,providerReportingTimestampUtc:null,heldYoutubeRows,reportingWindow:reportingWindow||{from:'2026-10-01',timezone:'America/Chicago',definition:'IGRE23 organic native Instagram views; TKPO07 TikTok cumulative views; YTVV06 period views only where the fixed window covers the publication life; provider-delayed counters'},publications};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const input=JSON.parse(await readFile(process.argv[2],'utf8'));await writeFile(process.argv[3],JSON.stringify(metricoolBatch(input),null,2)+'\n');}
