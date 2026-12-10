# GS Live Performance Monitor R2

Recovery of the actual Gemini R1 transfer, integrated into the existing GS service with a native Android overlay. Owner authorization: immediate GS00 engineering handoff December10,2026. Permanent Work session `GS-A0-20261210T165610000Z-ECD0CD7D`; original numbered task owners and schedules remain unchanged.

Dashboard: https://gs-previewlock-api.onrender.com/tools/gs-performance/
Installation: https://gs-previewlock-api.onrender.com/tools/gs-performance/guide.html

## Recovery and preservation

Original Drive folder `1gqfcKo5NpJjKwB5-okO56by0sL3ZSptL` contains6 UI files,7 service files including an obsolete server.js, and1 scheduled-poll workflow. All14 were recovered. Claimed origin commit `20429644e6a5ac0d43fab97cbfdbe60cf05d20ac` and branch `gs-live-performance-monitor-r1` were absent from GitHub. No originating manifest/git bundle was found in the searched sources; authorship of that claimed commit cannot be verified. Drive metadata proves the transfer exists and was uploaded December10; it does not establish why the earlier handoff failed to deliver its links or push its commit.

`RECOVERY_MANIFEST.json` preserves hashes and source locations. Original server.js is retained in the Drive source backup, never substituted for current main. Current Command, storage lifecycle, communications, LyricLock, Drive, YouTube and media routes remain in place. The old scheduled poll workflow is archived only; it is not activated or added as a recurring worker.

## Runtime and persistence

Existing Node ESM service at `tools-home/services/previewlock-api/`. `PerformanceStore` uses `/Grill Sergeant/GS Performance Monitor/state.json` with revision-guarded compare-and-swap and bounded retries. Original observations remain append-only. Source images are hash-addressed under `screenshots/`; readback hashes verify preservation. Connected MCP source batches arrive in `inbox/` and are consumed idempotently using file ID/revision plus payload hash. Invalid batches remain held; they do not fabricate successful observations.

The in-process collector shares existing YouTube OAuth. Its lightweight read-only inventory avoids unrelated playlist/section scans and excludes private/unlisted uploads. No new credentials or account grants are created. Metricool MCP ingestion reuses its current authorized brand7457339 connection; it does not assume an unattended REST token. Printify collection requires both an existing token and an explicitly bound GSX shop ID; it never selects the first shop.

OCR uses pinned `tesseract.js`6.0.1 and its locked core dependency, served from this same GS origin. `postinstall` downloads the public English model from the official `tessdata_fast`4.1.0 source and verifies SHA256`7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2`. Browser images never go to a third-party OCR service. The original image, OCR output, confidence, scope, timing basis and reconciliation history are retained privately.

## Native overlay and authorization

See `android/README.md`, `android/install.html` and `android/dist/build-receipt.json`. Real `TYPE_APPLICATION_OVERLAY`, special-use foreground service, explicit Android overlay grant. No AccessibilityService or camera/microphone/contact permissions. The public dashboard itself cannot float above other Android apps.

Pairing uses existing owner browser authentication, one-use five-minute PKCE exchange codes, and a30-day HMAC token restricted to `GET /api/gs-performance/widget`. The token grants no other endpoint. It stays encrypted with Android Keystore. Worker board credentials cannot mutate the performance store or trigger provider collection.

## Accounting and metrics

Known disjoint native counters only are aggregated. Unknown/combined Meta counters stay separate; source changes never form comparable intervals. Midnight is America/Chicago with DST; missing midnight history stays explicitly partial. Nulls, real zeros, counter corrections and provider reporting delay are distinct. Cohort-compatible conditional Ovation and relative like-share index have different metric scales; Fan multiplies Ovation by elapsed/duration. Original bins and version history remain preserved. Unstable denominators and gaps are not interpolated into spikes.

## Validation and limitations

`gs-performance*.test.mjs`: meaningful accounting, ingestion, PKCE/scope, persistence, null/zero, DST, counter-correction, denominator, smoothing and source safeguards. `gs-performance.browser.mjs`: actual Chromium at320/390/430/1440, four-line graph, all smoothing modes, real browser OCR and image deduplication. Existing service regression suite is also run; one preexisting clock-sensitive auth test was corrected to reuse its fixture clock, without changing authentication runtime.

Native runtime acceptance must bind the exact production APK hash and show another actual application open. The independently reviewed source report is `INDEPENDENT_REVIEW_R2.json`. Final delivery receipts record actual CI IDs, source hashes, live service and private data readback; a pending receipt is not acceptance. Compilation or signature verification alone is not runtime acceptance. Physical Galaxy S25 Ultra installation/system permission can only be verified on that phone. Unavailable followers, commercial metrics and live provider reporting timestamps remain unknown. A free Render instance can sleep; no uninterrupted monitoring guarantee is made.

## Facebook Stars

Whole-Star/integer-cent accounting is available in the dashboard and optional expanded native rows. One Star estimates one USDcent earned, distinct from actual payout cash. Source/coverage mismatches never form growth intervals; daily absolute reports, native events and cumulative snapshots reconcile without summing duplicate balances. Signed downward daily corrections stay visible. Provider period reports preserve their actual window/timezone uncertainty and never initialize today/lifetime balances. Every balance group retains its own source, observation time and coverage. No automated native Stars feed has been verified. See `MCP_INGESTION.md` for the strict source report contract.
