# Existing analytics worker — connected data ingestion

Owner scope: GS00 engineering handoff December10,2026, recover/deploy/operate tracker. Preserve exact existing worker identity, schedule, owner and ad/spending restrictions. No new recurring worker, paid REST plan, API client or credentials.

On the existing analytics run, read current Command first. Retrieve existing authorized Metricool brand7457339 data once per current run. Save the original response envelope as an immutable **native Google Doc**, using the already connected primary Google account, in private folder `1Y8cMETTQMOOuRfd6i0Ts8tRWZrOlArE3` (`GS_Performance_Metricool_Source_Inbox`). Name it `GS05 private Metricool source YYYYMMDDTHHmmssSSSZ`. Do not share it. Do not replace `state.json` or use board authentication as a provider-write credential.

The December10 13:47 Central scheduled run retrieved all three sources, but its generated-file Dropbox upload was rejected with `BLOCKED_FILE_REFERENCE: this file is unavailable for connector egress`. The same actual raw observation was preserved in native Doc `1IfEMFPwcEoqKtXIbieOpAuq-NcuN5I2VHvW7sIUSGZU`; it is already in the private folder. Do not repeat that query or retry the rejected generated-file upload. Use native Docs for subsequent scheduled observations. A prompt update or successful local CLI does not establish delivery.

Use `getAnalyticsDataByMetrics`, `from=2026-10-01T00:00:00-05:00`, `to=actual current Central date at23:59:59` with the correct actual offset. Separate calls, fixed column orders:

- Instagram: `IGRE02,IGRE04,IGRE06,IGRE03,IGRE23,IGRE10,IGRE07,IGRE21,IGRE12,IGRE24,IGRE25`.
- TikTok: `TKPO02,TKPO03,TKPO05,TKPO07,TKPO08,TKPO09,TKPO10,TKPO23,TKPO06,TKPO14`.

Retain actual returned rows, column IDs, source/retrieval timestamp and query window privately. Provider date-with-time fields IGRE02/TKPO02 are UTC, independently compared with native publication anchors; the brand reporting timezone does not change those timestamps. Daily reporting remains America/Chicago. Do not use deprecated IGRE13/15, TikTok source duration as views, empty strings as zero, or availableMetric metadata as a returned measurement. Provider reporting timestamp remains null unless actually supplied. Daily incomplete/placeholder zero followers is not proof of zero followers. Platform-native IGRE23 is organic Instagram scope; do not combine it with an in-app FB+IG total.

Use `create_file` with native Google Doc MIME and the private parent folder, then `batch_update_document` to insert one JSON envelope as plain text. Its schema is:

```json
{"brandId":"7457339","started":"ACTUAL_RUN_START_ISO","observedAtUtc":"LATEST_ACTUAL_RETRIEVAL_ISO","reportingWindow":{"from":"2026-10-01T00:00:00-05:00","to":"ACTUAL_CENTRAL_DATE_T23:59:59_WITH_OFFSET","timezone":"America/Chicago"},"excludeYoutubeVideoIds":[],"sources":{"instagram":{"metrics":["FIXED_ORDER_ABOVE"],"retrievedAtUtc":"ACTUAL_INSTAGRAM_RETRIEVAL_ISO","result":{"text":"ORIGINAL_JSON_RESPONSE_TEXT"}},"tiktok":{"metrics":["FIXED_ORDER_ABOVE"],"retrievedAtUtc":"ACTUAL_TIKTOK_RETRIEVAL_ISO","result":{"text":"ORIGINAL_JSON_RESPONSE_TEXT"}}}}
```

Replace the explanatory strings and arrays with the actual source values. Include YouTube only when the existing fallback condition below applies. Each platform keeps its own retrieval timestamp; a later document creation/import time must never replace it. Preserve all raw rows, including held visibility entries and nulls. Native Doc text readback and private-owner parent metadata must match the written envelope. Record the actual Doc ID, title, revision/readback and retrieval times on the existing run. If document creation has an uncertain outcome, reconcile the exact title/parent before retry. Never emit raw response text or credentials on the public board.

The service's existing five-minute timer reads this folder through the same existing Google OAuth client with a separate read-only performance connection. OAuth grants `drive.readonly` across Drive; the application enforces the fixed private-owner folder and document boundary. Connect once through the owner's **Sources & alerts → Private Metricool inbox** card. No client secret, refresh token or copy-and-paste code is shown in the browser. Owner-only manual import is also available. An expired grant is shown as unavailable; it is never zero growth.

The server exports each native Doc, checks its exact identity/version/private parent before and after export, archives exact raw bytes with independent private-storage readback, then atomically ingests the three platform batches. It rejects malformed metric cells rather than coercing booleans/arrays into counters. Version/content hashes and snapshot IDs deduplicate retries. Permanent invalid source versions remain held with evidence; transient failures retry. Bounded pagination persists progress beyond known documents. No new recurring worker is introduced.

The deterministic CLI remains available for authorized environments that can deliver real files. It takes an input JSON file with `instagramRows`, `tiktokRows`, actual `observedAtUtc`, optional `reportingWindow`, and writes the source batch:

`node tools-home/services/previewlock-api/gs-performance-metricool.mjs input.json output.json`

Retrieve this public source directly through GitHub if no checkout exists. The agent prepares the files; Keyth never transfers source or transcribes metrics. If an execution/file-upload capability is unavailable, save that actual limitation and preserve returned source evidence; do not invent an ingestion receipt.

The existing Dropbox inbox remains compatible with verified, deliverable source files. Do not infer that a generated file is available in a scheduled environment from a successful Work upload. Native Docs is the verified alternative transport for that restriction. The server's ingestion receipt includes source hash, inserted observations and import timestamp. A bad batch remains held; no provider failures are reported as zero growth.

Keep current campaign responsibilities and all paid ads held. Report material collection failures, changed source capabilities, actual ingestion or breakout evidence to the existing coordinator/GS00. Suppress unchanged successful-check notices and duplicate owner alerts. This instruction is source collection within the current authorized task, not broad analytics research or permission to publish.

## Stars reports

The December10 native-source audit confirms Metricool does not expose Stars earnings. Never create a Stars feed from generic Facebook metric availability. Actual trusted native evidence may enter the same observation batch as `starsReports`; preserve its exact window, timezone uncertainty, source and timestamp. Do not convert a December month-to-date or previous-day report into current daily or lifetime balances.

Each report needs a stable `reportId`, actual `observedAtUtc`, `source`, account identity, optional exact `publicationId`, `coverage` and private `sourceReference`. Supported kinds: `cumulative` whole `stars` with explicit `coverage: lifetime`; `daily` absolute whole `stars` with verified `dayCentral`; native `event` with unique `nativeEventId`, actual `receivedAtUtc` and whole `stars`; `payout_cumulative` actual `cashCents` with lifetime coverage; `earnings_period` actual `cashCents`, optional actual `stars`, `periodStartDate`, `periodEndDate` and `reportingTimezone` (use provider_unspecified if unknown). No count may be inferred from a monetary period report.

All money uses integer USD cents. One Star estimates one cent earned; paid-out cash stays separate. Repeated daily absolute reports replace the selected latest value rather than adding together. Native events are idempotent. Use a new revision ID for a corrected report; negative measured growth remains flagged. Source or scope changes never form a growth interval. Per-video reports stay outside account-wide catalog balances.

## Existing YouTube MCP fallback

If the native YouTube collector records `youtube_consent_required`, use the already connected Metricool YouTube source on this same existing run. Do not start a new consent flow or new worker. One query with `YTVV02,YTVV04,YTVV05,YTVV17,YTVV06,YTVV07,YTVV08,YTVV09,YTVV11,YTVV12,YTVV14` feeds `youtubeRows` in the same CLI input. Keep the fixed start2026-10-01T00:00:00-05:00 and actual current end. All-videos metrics cover the query window; the CLI holds any row published before the start instead of calling its period views lifetime. Supply `excludeYoutubeVideoIds` for any currently verified private/unlisted IDs in existing publishing records. Retain every raw provider row privately. Watch minutes multiply by60; average duration stays seconds. Unspecified currency and missing revenue never become USD or zero. Native reporting time remains unknown. If native collection works, do not duplicate it.
