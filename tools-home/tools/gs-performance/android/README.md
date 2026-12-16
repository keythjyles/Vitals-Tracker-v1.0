# GS Performance — native Android 3.2 (version code 5)

The ordinary app opens directly to the six-column performance grid with Refresh, Copy, Share and a Facebook connection link. Overlay permission is optional. The retained floating monitor uses native `TYPE_APPLICATION_OVERLAY` only when separately enabled.

User guide: [install.html](install.html). Install **dist/gs-performance-v5.apk** only. The separate acceptance APK is for an isolated emulator/test device and is not needed on Keyth's phone.

Version 3.2 updates v3 using the same package and production signing certificate (SHA256 `9ef29f36855158884ccd5dbcf69d6ec90920388fdb162593a76a8f8550d2973d`). Android's Update action preserves the existing encrypted device connection, preferences and optional overlay setup. The historical v3 APK is retained unchanged. The v3/v4 installation coexists with v2 because the established v2 signing key was unavailable in the verified archive and local cache. API setup and semantics: [FACEBOOK_API_R3.md](../FACEBOOK_API_R3.md).

Copy and Share use one formatter: the six column headings, all currently filtered/sorted rows and TOTAL, separated by tabs and line breaks. Exported titles use their first nonempty line, collapse ECMAScript whitespace to single spaces and stay within 64 Unicode code points (63 plus an ellipsis when shortened). Full captions remain unchanged in stored data and the native display. Numeric, true-zero, unknown and excluded-from-total semantics are unchanged. Observation time and provider notes remain visible in the app.

## Runtime

- Android install package `com.grillsergeant.performance.live`, version 3.2 / code 5, minimum API26 and target API36.
- Plain Android Java, no third-party app runtime, ads, telemetry, paid SDK or new scheduled worker.
- A user-started foreground service with `specialUse` type maintains a draggable, nonfocusable overlay. Ordinary underlying apps remain usable outside its bounded touch surface. Android may hide overlays on protected screens.
- Optional expanded Facebook Stars rows show only known values (including true0 and signed today counter corrections): Stars received, Stars today, Earned today, Earned total, Paid out. Earned amounts are labelled estimates, payout stays separate, and missing/null fields are hidden. Today deltas may be negative and carry a Correction label; absolute received/totalearned/payout figures require nonnegative values. Revenue fields are integer US cents,100cents=$1.00. Each known total/today/payout group displays its own nested `stars.metricEvidence` as-of date, source and coverage; absent evidence is marked unavailable. The overall view-refresh timestamp never substitutes for Stars evidence. No Stars balance or feed is assumed.
- Collapsed total views/today growth/current VPM/hottest video; breakout VPS/hourly pace/VPM-per-minute acceleration/followers today. Width220–400dp, text80–150%, collapse/expand, manual refresh, optional adaptive30–900-second choices, visible source-observation timestamp/stale state, dashboard/settings/dismiss controls. The effective width is capped to the usable display.
- No boot receiver, automatic background start, wake lock or battery-exemption request. Automatic saved-data GETs pause while the screen is off and stop with dismissal. Failed network requests back off. Only one request is in flight. A changed selection discards the old in-flight response.
- Dismissal stops the service and offers a regular Restore notification; tapping Restore first opens the visible activity, then starts the service, respecting newer Android foreground-start restrictions. App icon restoration also works if notifications are unavailable.
- API calls use fixed HTTPS GS host, standard TLS, no redirects, bounded response size and timeouts. Scoped performance read/refresh device token encrypted with Android Keystore AES-GCM; keys are non-exportable. App backups are disabled. No tokens or pairing codes are logged.

## Pairing contract

1. App generates random PKCE verifier/challenge and state, saving only pending pairing state in private preferences for ten minutes.
2. External normal browser opens `/tools/gs-performance/pair.html?challenge=...&state=...&app=live`, using the existing owner Command cookie. No embedded Google sign-in or copied owner token.
3. Owner page POSTs `/api/gs-performance/widget/pair` with challenge/state and existing owner CSRF headers. Response `{code,expiresAtUtc}` is one use and short lived.
4. Browser opens `gsperformancelive://pair?code=...&state=...`; app requires an exact pending state and expiry.
5. App POSTs `/api/gs-performance/widget/exchange` with code/verifier over HTTPS; stores returned `{token,expiresAtUtc}` encrypted. No bearer token in the custom-scheme URL.
6. App GETs `/api/gs-performance/widget?platform=...&publicationId=...` with a scoped Bearer token. Refresh POSTs only `/api/gs-performance/widget/refresh`. It never accesses admin or credential APIs. Individual publication takes precedence over platform.

Optional Stars response fields: `starsReceived`, `starsToday`, `starsRevenueTodayCents`, `starsRevenueTotalCents`, `starsPaidOutCents`.

Expected response: `totalCatalogViews`, `todayViews`, `todayBaseline`, `vpm`, `viewsPerSecond`, `hourlyPace`, `acceleration`, `followersToday`, `hottestVideo:{title,publicationId}`, `isBreakout`, `observedAtUtc`, `stale`, optional `staleAfterSeconds`, `sourceLabel`, `publications`, `platforms`. Missing numeric fields stay unknown. The app does not invent midnight baselines or calculate catalog totals independently of the service.

## Reproduce build

Linux, Java runtime21 with `keytool`, Python3, internet access, and about200MB SDK download/cache required. No Gradle/JDK compiler installation is needed: pinned Eclipse ECJ uses the installed JRE, then official Android aapt2/D8/zipalign/apksigner build the package.

```bash
GS_ANDROID_BUILD_DIR=/absolute/private/build-cache tools-home/tools/gs-performance/android/build.sh
```

Pinned source packages are checked by SHA256: Android platform36 revision2, build-tools36.0.0 and ECJ3.33.0. Compiler/tool versions and APK hashes are recorded in `dist/build-receipt.json`. Repeated signed APK bytes can differ because signing algorithms include nondeterminism; source hashes and certificate fingerprint bind each actual build.

Signed updates require the existing private installation signing key and password **outside the repository** under the private build cache. The builder fails if either file is missing or the certificate differs; it never creates a replacement key. Reuse and privately back up both files for in-place updates. Never commit them. Alternative key paths: `GS_ANDROID_KEYSTORE`, `GS_ANDROID_KEY_PASSWORD_FILE`, optional `GS_ANDROID_KEY_ALIAS`. CI recompiles with `GS_ANDROID_COMPILE_ONLY=1` in its isolated scratch copy and runtime-tests the exact committed signed APKs. The public certificate fingerprint in the receipt is safe to share; the key/password are not.

## Actual runtime acceptance

The existing unscheduled `.github/workflows/gs-android-overlay.yml` tests the committed signed APK. Its presence is not a test result. FullAppAcceptance tests the normal screen, complete numbers, Copy and filtering at 320/360dp with overlay permission denied; OverlayAcceptance then tests the optional overlay with permission granted.

The separate custom instrumentation APK uses the same signing certificate as its paired app APK. It runs only when explicitly installed and invoked through Android instrumentation, with overlay permission granted in that isolated emulator. **No fixture or fixture-loading exported Intent exists in the user application.** No fake-data mode or test server is part of the user APK. Only the test APK writes its conspicuously labelled synthetic fixture directly to the isolated target app's private preferences; it clears the fixture on exit.

The runner checks exact formatting, real zero versus unknown, observation-age staleness, preserves the real Settings protected-window suppression result, then opens an actually installed ordinary Chrome/browser/Clock/calculator application, requires its foreground state and the simultaneous real overlay, and takes screenshots, drags the overlay, expands/collapses, adjusts width/text, exercises manual refresh retention without pairing, dismisses and restores. It does not mutate the production database or use a provider token. A successful runtime log must contain `OK (` and screenshots must independently show the overlay above the actual ordinary application recorded in cross-app-target.json. The test's existence or an APK signature pass is not runtime acceptance.

Pending manual Samsung checks: install actual phone APK, existing-account pairing return, owner-granted Appear on top/notifications, observed live readout, drag above Facebook/Instagram/Gemini, font/collapse/width, screen-off/resume, dismiss/restore. An API36 emulator is not a physical Galaxy S25 Ultra or Android17 test.

## Primary platform references verified December10, 2026

- https://developer.android.com/reference/android/Manifest.permission#SYSTEM_ALERT_WINDOW
- https://developer.android.com/reference/android/view/WindowManager.LayoutParams#TYPE_APPLICATION_OVERLAY
- https://developer.android.com/develop/background-work/services/fgs/service-types#special-use
- https://developer.android.com/about/versions/15/behavior-changes-15#fgs-start-restrictions
- https://developer.android.com/privacy-and-security/keystore
- https://www.samsung.com/us/support/troubleshoot/TSG10004868/
- https://www.samsung.com/us/support/answer/ANS10003636/

## Version3.2 lightweight/manual behavior

Full screen reads the compact current checkpoint on open and manualRefresh only; there is no30-second polling loop and Refresh does not force a provider collection. Significant moves are shown by default (gain100+, or gain25+ with at least50% pace change and5VPM); Showall is an explicit optional display control. One migration sets overlay refreshOFF, preserving connection/identity and allowing a later explicit cadence choice. The backend replaces one cockpit-current.json checkpoint, carrying only current metrics and comparison fields; it does not append a cockpit history or retain descriptions. The original source history remains separate. V4 APKs are preserved. PhysicalSamsung installation/pairing acceptance still needs observation.
