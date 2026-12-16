# Direct Facebook Page collection · R3

Direct Facebook Reel collection is implemented in the existing GS service. Live collection requires the owner's completed Meta app setup and Page authorization; code and fixture checks alone do not establish that connection. The normal phone app and PWA show saved readings, and Refresh requests a provider collection. Screenshots remain an optional historical import.

## Connection

Open `/tools/gs-performance/?connect=facebook` as the existing Command owner. Configure the existing Meta app once if needed, then use Facebook authorization and select the owned Page. The exact callback is `https://gs-previewlock-api.onrender.com/oauth/gs-performance/facebook/callback`. Meta app settings must allow that callback. No Facebook password or manually pasted Page token is accepted by this workflow.

The app ID/secret may be configured through `GS_FACEBOOK_APP_ID` and `GS_FACEBOOK_APP_SECRET` (existing `FACEBOOK_`/`META_` aliases also work). Otherwise the owner-only connection form saves them encrypted with the private grant. The server uses the existing durable Dropbox credential adapter at `/Grill Sergeant/GS Performance Monitor/facebook-connection.json`; its AES-GCM key derives from the existing Command session secret and its associated data binds the schema and service origin. Do not place credentials in the performance state, board, repository, logs, browser storage, or Android app.

OAuth requests `pages_show_list`, `pages_read_engagement`, `read_insights` and `pages_manage_engagement`. Current video-insights documentation requires the last two for Page video insights. No post/message mutation is implemented. The callback consumes a durable state before exchange, verifies the same-browser Lax cookie, confirms granted permissions and Page ANALYZE task, and verifies the selected Page token identity. Multiple Pages require explicit selection; conflicting historical Page IDs are not guessed.

## Observation semantics

Graph version v27.0. Discover candidate video IDs through Page `published_posts` attachments/subattachments and verify each video’s `from.id` belongs to the selected Page. Post IDs and shared foreign videos never become native owned Reel IDs. Neither Page `/videos` nor `/video_reels` GET is assumed supported. Discovery is bounded and is not evidence of complete account history.

Quantity is lifetime `fb_reels_total_plays`, including replays. The collector does not substitute three-second `total_video_views`. Optional watch-time metrics convert provider milliseconds to seconds. An absent/null/invalid metric remains unknown; only an actual observed zero becomes zero.

Saved views use source `facebook_graph:fb_reels_total_plays:v27.0` and scope `facebook_specific`. A metric-definition change begins a new series. Native IDs never merge by title with screenshot placeholders. Historical observations are retained; aggregate placeholder exclusion activates only after a real native observation is durably saved.

Existing timer/manual requests share one collection. A cycle allows up to 150 published posts and 30 videos, with a 45-second provider budget, durable discovery/video cursors, five-minute normal cadence, at least one minute between successful manual collections, and exponential/rate-limit backoff. One adaptive timer follows the saved next collection time, so variable store/provider latency cannot skip alternate five-minute ticks. Remaining videos continue in the next cycle. Only validated Graph cursors are followed; provider `paging.next` URLs are never requested. HTTP redirects and oversized responses are rejected.

Grid rows retain their individual observations. `excludedFromTotals` and `totalsExclusionReason` carry the existing conservative accounting decision into both the PWA and Android app, including filtered totals and Copy/Share. Combined Meta counts, unverified scopes and missing readings do not inflate TOTAL. Valid fractional watch-time milliseconds convert to seconds, while view/follow counts remain nonnegative safe integers. Cached insight polls retain known video duration until an actual metadata refresh provides another value.

Observation time means when this service received the value; provider reporting time remains unknown. Meta reporting delay and inventory limits stay visible. No observation is synthesized from a successful HTTP cycle, empty response, or stale cached value. Free hosting may sleep; this change does not purchase always-on capacity or add a worker/schedule.

## Phone app

The six-column grid is the normal Android start screen. Cached readings appear immediately for a paired device. Foreground reads occur every 30 seconds; Refresh uses a narrow device capability permitting only `/widget` reads and `/widget/refresh`. Older read-only tokens remain unable to request collection. The normal app needs no overlay permission. Copy/Share include the selected rows, total and measurement time. Authentication expiry clears the private cache.

The v3 install identity is `com.grillsergeant.performance.live` and callback scheme `gsperformancelive`. The previous v2 signing key was not recoverable from the available verified source/APK archive or local build cache. A separate install identity preserves the installed v2 overlay and its update certificate. Its public v2 APK route remains available; v3 has its own privately backed-up installation signing key. Do not substitute a disposable CI key for a phone release.

## Verification and recovery

Run `node --test tools-home/services/previewlock-api/gs-performance*.test.mjs`, `gs-performance-api.browser.mjs`, and the existing browser regression. The Android workflow verifies committed source/APK hashes, recompiles an isolated copy and tests the committed signed APK at 320/360dp with overlay access denied, then tests the optional overlay above another real app. Test fixtures exist only in the test APK; the user APK has no exported fixture-loading route.

Rollback code to the recorded pre-change commit, retaining durable metric history and the encrypted grant. Do not delete metric history or rotate the Command key as a rollback.

Primary references inspected for this implementation:

- https://developers.facebook.com/docs/graph-api/reference/video/video_insights/
- https://developers.facebook.com/docs/graph-api/reference/page/published_posts/
- https://developers.facebook.com/documentation/facebook-login/guides/advanced/manual-flow
