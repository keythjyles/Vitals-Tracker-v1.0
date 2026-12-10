import test from 'node:test';
import assert from 'node:assert/strict';
import {metricoolBatch,metricoolPublishedUtc} from './gs-performance-metricool.mjs';
test('Provider publication timestamps retain verified UTC rather than shifting by the Central reporting zone',()=>{
 assert.equal(metricoolPublishedUtc('20261201192843'),'2026-12-01T19:28:43.000Z');
 assert.equal(metricoolPublishedUtc('20261203000138'),'2026-12-03T00:01:38.000Z');
 assert.equal(metricoolPublishedUtc('20260231000138'),null);
 const b=metricoolBatch({observedAtUtc:'2026-12-10T18:08:36.250Z',instagramRows:[['20261203000138','123','https://www.instagram.com/reel/alias/','title',100,1,2,3,4,5,6]],tiktokRows:[['20261201155918','https://www.tiktok.com/@test/video/123','title',100,1,2,3,4,5,6]]});
 assert.equal(b.publications[0].publishedAtUtc,'2026-12-03T00:01:38.000Z');assert.equal(b.publications[1].publishedAtUtc,'2026-12-01T15:59:18.000Z');
});

test('YouTube fallback preserves field units, missing currency and date-window coverage',()=>{
 const rows=[['20261201192843','known','https://www.youtube.com/watch?v=known','known',100,2,12,1,2,3,null],['20250901192843','older','url','older',100,2,12,1,2,3,1],['20261201192843','private','url','private',100,2,12,1,2,3,1]];
 const b=metricoolBatch({observedAtUtc:'2026-12-10T18:08:36.250Z',youtubeRows:rows,excludeYoutubeVideoIds:['private']});
 assert.equal(b.publications.length,1);assert.equal(b.publications[0].metrics.views,100);assert.equal(b.publications[0].metrics.watch_time_seconds,120);assert.equal(b.publications[0].metrics.average_watch_seconds,12);assert.equal(b.publications[0].metrics.revenue_cents,undefined);assert.equal(b.heldYoutubeRows[0].nativePublicationId,'older');
});
