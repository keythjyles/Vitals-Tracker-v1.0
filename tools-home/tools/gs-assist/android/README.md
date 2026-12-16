# Grill Sergeant Assist — automatic engagement 0.3

The normal workflow is **one-time Android setup → one Start or an eligible daily window → native Facebook and Instagram browsing → local Gemini assessment → automatic relevant Likes and Follows → a brief result**. No page narration or per-item command is required. This version implements the outbound action engine that0.2 lacked.

## Actual readiness

The Android app compiles with the real Google ML Kit Prompt SDK. Unit tests and native fixture acceptance have separate exact-version receipts. Native fixtures use a separate debug-only activity and an injected model; they are not Meta, Samsung or actual Gemini inference tests. Check the final review and acceptance receipts rather than assuming a successful build proves real-account operation. No actual account engagement has been performed in development. The user's Samsung is not connected to this executor.

## Implemented behavior

The service opens Facebook, verifies the configured active brand actor, visits native Home and Search, identifies individual posts/profiles from semantic controls, copies public target links, asks local Gemini for a strict typed relevance decision, and performs an eligible native Like or Follow. It then runs Instagram the same way. Default search topics are fatherhood life lessons, messages for your son, veteran encouragement, and courage/family. The brand rubric is measured fatherly encouragement, respect, father-son relationships, veterans and saying what matters before it is too late. Ads, engagement bait, giveaways, political arguments, harassment, unrelated shopping and incomplete context are skipped. No demographic attributes are inferred.

The real ML Kit implementation is `com.google.mlkit:genai-prompt:1.0.0`, `GenerativeModelFutures.from(Generation.INSTANCE.getClient())`, availability/download checks, token accounting, optional current-image input, generation and validated completion/error handling. AI requests run in a visible foreground activity because AICore does not promise background inference. Results return automatically. Image/caption meaning may be assessed; Reel audio is not captured or understood. Ambiguous audiovisual context must be skipped. Model score>=90 is an uncalibrated product judgment, not a safety or conversion probability.

Configured identities are Instagram `sergeant_grill` and Facebook public profile `61595288664671` / Grill Sergeant. The latter was verified in the signed-in native browser from Manage Page/Edit profile/Creator Dashboard context on December14. That browser observation does not prove Android native acting identity. The Android adapter additionally requires a recognized selected current-actor control plus the exact copied public profile URI; merely viewing or administering a Page is insufficient. Unsupported identity controls stop that platform rather than guess.

Before each outbound action, the app repeats the recognized current-actor check, restores the exact target through a resolve-checked Meta package-bound public deep link, and requires unchanged substantive content and the pre-copy native frame after the link round trip. Unsupported routes stop without a browser or chooser fallback. The short proof also uses a native node instance identity and generation fence; these are ephemeral UI identities, never durable Meta entity IDs. Every outbound action binds to an immediately recopied public target link, a fresh native control/content frame, the verified actor session and a short proof lifetime. These are UI observations, not independent server receipts. Exact UI control eligibility is checked again immediately before clicking. A durable SQLite transaction reserves actor+platform+action+entity BEFORE dispatch. IG `/p/` and `/reel/` shortcode aliases share a publication key; proven FB post/video/numeric-profile aliases share keys. Opaque unresolved URLs, a mismatched platform or FB vanity profile without numeric identity do not authorize dispatch. Instagram username changes and unsupported Meta alias forms remain identity limitations; no global immutable arbitrary-user-ID API is claimed.

PENDING and UNKNOWN attempts block repeat attempts and consume budgets. There is no automatic retry after an uncertain account change. A changed Like/Follow control is reported as UI_LIKED, UI_REQUESTED or UI_FOLLOWING only after a fresh same-target observation. Requested and immediately following are separate; neither is proof of an acquired or reciprocal follower. “Follows you” is recorded only from a recognized relationship badge and never inferred from absence. Shared text/images cannot issue commands, change budgets or select device actions.

## Workload windows and stops

Local windows are08:00–08:30,12:00–12:30,16:00–16:30 and20:00–20:30 America/Chicago. The existing accessibility service checks eligibility once per minute after setup; there is no new cloud worker, subscription, Calendar or Work task. A durable date/slot marker prevents restarting the same scheduled slot after a process restart. Scheduled starts require an awake, unlocked device with Facebook or Instagram already in front. Missed windows are skipped. The schedule cannot wake/unlock the phone or turn a Google Calendar event into a working phone connection. Manual Start may run after hours.

A session has at most20 minutes and160 stage transitions. Default application budgets are20 Like attempts and10 Follow attempts across a session, with80 Likes and40 Follows per brand/platform in a rolling24hours. Reserved uncertain attempts count. These are conservative APP SETTINGS, not documented safe Meta daily allowances, a performance promise, or an endorsement of200 requests/day. Actual sustainable capacity depends on real account standing, available relevant opportunities, native loading and AICore quotas. Instagram's total following ceiling remains relevant; an app budget cannot remove it.

Stop invalidates the session token, stops dispatch, cancels the matching model/clipboard activity and blocks late callbacks. Other stops include unexpected native clicks or window transitions, changed control/frame, missing stable identity, rejected typing/Back/scroll controls, storage failure, device lock/screen off, battery below20% when unplugged, severe thermal state, model failure or quota, and a possible account warning. Warning holds persist across daily windows and require actual account-status review before Resume; the app cannot clear a platform restriction. Quiet suppresses the current spoken summary; optional voice preparation stops automatic work before listening.

There is no behavioral imitation, random timing to hide automation, proxy rotation, CAPTCHA handling, security bypass, follow/unfollow churn or API quota circumvention. Accessibility consent and owner authorization do not establish Meta's permission for every automated activity. This app is a privately installed accessibility tool, not a Meta-approved API integration or approved Google Play listing. Published comment replies and unsolicited messages are not implemented in0.3.

## One-time installation

A trusted helper can do all device setup; the owner need not manage individual engagements.

1. Install the exact signed release APK from the delivery link. Do not install the debug fixture/test APKs.
2. Open the app, read its concise accessibility/data disclosure, and enable **Grill Sergeant automatic assistance** in Android Accessibility. If Android presents a conditional restricted-settings requirement, follow Android's own app-info consent screen. Do not disable Play Protect, bypass a warning or change account security.
3. Prepare local AI once. Continue only after the device actually reports AVAILABLE. A supported Galaxy S25 Ultra model name is not proof that its RAM/OS/AICore configuration is ready.
4. Select Grill Sergeant inside both Meta apps. Choose Ready in GS Assist, then Start automatic engagement. The app independently checks the actor before any action; if unsupported it stops with a reason.
5. For hands-free scheduled work, leave the phone plugged in, unlocked and in one Meta app while available. The optional visible-overlay Keep screen awake setting uses Android's normal window flag to keep an already unlocked display on while charging; Ready enables this disclosed option. It does not wake a sleeping device, unlock a keyguard or defeat a security policy. Power/lock controls remain effective. Android still controls service lifetime.

Only installation, Android consent, optional model download and genuine account/security holds need device-side interaction. The intended routine uses no per-item approval. A successful download/install/permission grant must be recorded separately from native compatibility, actual model quality, a UI-confirmed action and measurable follower growth.

## Data and reporting

Gemini content inference stays on the device. ML Kit separately transmits SDK diagnostics/usage and merges its actual network permissions/components. Optional Android speech recognition/TTS providers may process voice/text remotely. Public Copy link commands replace the clipboard temporarily; the foreground clipboard activity accepts only one freshly copied Meta HTTPS link. No password, session cookie or paid model API key is requested or embedded. Public opaque links resolve only over HTTPS to allowlisted Meta hosts, without cookies or authentication bypass, with bounded redirects/body/timeouts. Unresolved links are skipped.

The private app database stores target public URIs, actor, action, time, reason, pending/completion state and observed relationship state. It has no account credentials. Android backup is disabled. Reports distinguish today in Central time, rolling7/14/28days and all-time totals. No UI confirmation is presented as an independent server receipt. Organic versus outreach attribution, accepted private requests without a fresh observation, true follower acquisition, conversion, downstream engagement quality and cost per acquired follower remain UNKNOWN unless measured by the existing analytics system. There is no claimed Work/Calendar-to-phone synchronization or automatic cloud export in0.3.

## Build and evidence

`bash build.sh` runs pinned Android platform36r2/build tools36.0.0, Gradle8.13, OpenJDK21.0.2 and AGP8.10.1, real transitive runtime/resource merging, checked-in dependency locks and strict SHA256 verification metadata, unit tests, APK signing and signature verification. Source targets Android30+ with targetSDK36. Output is `dist/gs-assist-autopilot-0.3.apk` and `dist/build-receipt-0.3.json`. Engineering native fixtures use `python scripts/build_nano.py --native-fixtures`; dependency changes alone use `--refresh-locks`. No fixture activity or model injection surface is exported in the release APK.

Source is preserved in existing draft PR109, retaining the existing Engineering and floating-performance-monitor owners. Signing material stays private outside the public repository. A private signing backup has been saved and byte-verified outside the public repository. No new paid service or subscription is needed. App software/API cost is$0 in this architecture; existing Work subscriptions, network/battery and implementation labor are separate, not a measured cost per follower.

## Primary references

- https://developers.google.com/ml-kit/genai/prompt/android/get-started
- https://developers.google.com/ml-kit/genai
- https://developers.google.com/android/reference/com/google/mlkit/genai/prompt/java/GenerativeModelFutures
- https://developers.google.com/ml-kit/terms#privacy
- https://developer.android.com/reference/android/accessibilityservice/AccessibilityService
- https://developer.android.com/reference/android/content/ClipboardManager#getPrimaryClip()
- https://support.google.com/googleplay/android-developer/answer/10964491
