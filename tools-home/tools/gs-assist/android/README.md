# Grill Sergeant Assist — Android prototype 0.1

Disability-focused native accessibility overlay for Keyth's Facebook/Instagram use. This is a compiled development prototype, **not a device-accepted app or a completed autonomous community manager**. No social-account actions were performed while developing it.

## What this build implements

- A draggable, collapsible `TYPE_ACCESSIBILITY_OVERLAY` with large controls, spoken feedback, Read, Next, Pause and Quiet.
- A one-command Android speech interface. Launching **Grill Sergeant Assist** after initial setup opens the system speech recognizer, then returns to the previous app. The phone's existing assistant can launch it by app name; actual launcher/assistant compatibility is untested.
- Reads visible accessible Facebook/Instagram text. Explicit Next/Previous uses semantic scrolling. Back is a user-commanded global Back action.
- Announces labeled Like/Follow controls with nearby text and numbers. Explicit Like/Follow requires an unchanged, recently read screen, enabled clickable control, matching package/window/bounds/label/context and a local attempt record. It never selects arbitrary screen coordinates, toggles Unlike/Following/Requested or follows a batch.
- Exact voice grammar rejects negation, compound actions and broad commands. Multiple targets require a number. "Like one" and "follow two" are recognized.
- Account warning text pauses actions at the next screen read/action check. Screen lock/off blocks actions. Local record failure/full history stops actions. Uncertain results are retained and never retried automatically.
- UI state changes are reported as UI confirmations only. Requested does not establish acceptance or reciprocal following.
- Local text cue checks against GS themes, with explicit uncertainty. A fixed Coach Hank reply suggestion can be read aloud. It is not entered or posted.

## What remains to build or verify

This version has no AI video understanding, Gemini model connection, reply composer/publisher, scheduled autonomous browsing, discovery engine, cross-device ledger, accepted/reciprocal-follow collector, analytics dashboard or collaboration outreach. Text cue matching does not judge the actual Reel, its images or its soundtrack. Android accessible labels differ by app version and language; missing/ambiguous controls are declined.

Duplicate protection covers the stored hash of the current content context on this one installation. It is not a stable Instagram account ID or a comprehensive cross-view relationship ledger. Clearing app data/uninstalling clears it; a changed context can generate a different hash. There is no claim of global duplicate prevention.

The whole-screen safety fingerprint includes accessible counters and positions. A changing count or caption can conservatively force another read. The app operates the currently signed-in account. It cannot prove the account is Grill Sergeant. Select the brand account in the native apps before enabling action assistance. No Instagram passwords, Meta tokens, API keys or existing GS cookies are requested or embedded.

## One-time phone setup — device acceptance still required

The owner or a trusted helper must install the actual APK and grant Android accessibility access. This consent cannot be granted from ChatGPT. Sideloaded apps may require **App info → menu → Allow restricted settings** before accessibility can be enabled; this varies by Android version/installer. Do not disable Play Protect or bypass a security warning. Resolve any actual warning before proceeding.

1. Install the prototype APK on an isolated test device first. Production phone rollout is pending independent review and a durable signing plan.
2. Open **Grill Sergeant Assist**, read/listen to the setup information, and open Accessibility settings.
3. Enable **Grill Sergeant voice assistance**. Return and activate **Ready — show overlay**.
4. Select Grill Sergeant in Instagram/Facebook. Try **Read** and **Next** before any engagement command.
5. Say to your normal phone assistant, **Open Grill Sergeant Assist**, then give one command. Alternatively activate the overlay's **Speak a command** button using TalkBack or Voice Access.

Commands: `read screen`, `next`, `previous`, `back`, `open instagram`, `open facebook`, `like this`, `like one`, `follow this account`, `follow two`, `brand check`, `draft reply`, `pause`, `resume`, `quiet`, `hide overlay`, `help`.

Disable the service through the app's **Disable assistance** control or Android Accessibility settings. The app has no boot receiver, workers, background microphone, network client or new recurring schedule. The existing GS performance monitor remains unchanged.

## Data and permissions

The service is bound by Android's `BIND_ACCESSIBILITY_SERVICE` permission and declares its disability-support purpose with `isAccessibilityTool=true`. It retrieves native screen content only for the official Instagram/Facebook packages. Screen text is held in memory. A bounded 2,000-entry private, backup-disabled SharedPreferences ledger stores only SHA256 context fingerprints, action, package, state and timestamp. Private UI text/audio is not uploaded by the app.

Speech is handled by Android's installed recognizer. `EXTRA_PREFER_OFFLINE=true` is a preference, not a privacy guarantee; the speech provider may transmit audio. The app does not request its own microphone, Internet, storage, overlay-special-access or Meta API permissions. TTS uses Android's selected engine, which receives the screen text to speak and may process it remotely according to its settings. The app's lack of Internet permission does not constrain those separate system services. Native accessibility overlay access comes from the user-enabled accessibility service.

No platform-compliance guarantee is claimed. Google's current policy recognizes qualifying disability-support tools; a Play Store release still needs applicable declarations/review. Meta account restrictions still apply, and accessibility is not a promised safe follow quota.

## Build and verification

Adapted from the existing GS Floating Monitor's verified Java-only build approach. No source changes were made to that existing app. Linux, Java21 runtime/keytool, Python3, network and approximately127MB of pinned cached downloads are required; no Gradle or third-party app runtime.

```bash
GS_ANDROID_BUILD_DIR=/absolute/private/cache bash build.sh
```

Pinned Android API36 revision2, build tools36.0.0 and ECJ3.33.0 SHA256 checks run before compilation. Output: `dist/gs-assist-prototype-0.1.apk` and `dist/build-receipt.json`. Signing keys/passwords remain outside the source tree and must never be committed. This build uses a **prototype-only** key. Durable private production signing custody is not yet established; do not use it for a production installation with data that must survive future updates.

The build compiles Java/resources, converts to DEX, aligns/signs the APK, verifies its signature and runs safety grammar assertions. See the exact build receipt for hashes. No Android emulator is installed and no physical phone is connected. Compilation, signature verification and pure Java policy tests do **not** establish native runtime acceptance.

Physical acceptance must verify: Samsung install/accessibility consent; actual overlay/TalkBack behavior; app launch by voice; system recognizer return and media-audio isolation; correct native target announcements and ambiguity refusal; account choice; scrolling/Reels behavior; warning/lock/pause controls; duplicate/uncertain attempt handling; accessibility-service disable/revoke. Test permitted engagement only on a clearly identified controlled test account after read-only checks succeed.

## Next implementation

First obtain actual Samsung accessibility-tree/voice results and correct the adapters. Then add dictated, context-bound replies and a proper content identity ledger. Reuse existing GS infrastructure for optional model assistance and reporting only after its connection, data scope and user consent are verified. Do not build a new worker, paid subscription or scheduling system merely for this prototype.

## Primary references checked December14, 2026

- https://developer.android.com/reference/android/accessibilityservice/AccessibilityService
- https://developer.android.com/reference/android/view/accessibility/AccessibilityNodeInfo
- https://developer.android.com/reference/android/speech/RecognizerIntent
- https://developer.android.com/reference/android/speech/tts/TextToSpeech
- https://support.google.com/googleplay/android-developer/answer/10964491
- https://support.google.com/android/answer/12623953
