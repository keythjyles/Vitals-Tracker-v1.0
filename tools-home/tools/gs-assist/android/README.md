# Grill Sergeant Assist — quiet autonomous scanner 0.2

The owner’s requirement is an agent that searches and assesses Facebook/Instagram without making him listen to every page or issue a command per item. The previous voice-control prototype did not meet that requirement. Version0.2 changes the normal interaction to **start once → quietly capture → assess → scroll → repeat → show a short result**.

**This is not the finished community engagement system.** This development build adds autonomous accessible-text scanning and actual on-device Gemini Nano integration. Autonomous outbound likes, follows and published replies remain inactive. No account action was performed during development. Native Samsung operation and real model inference have not been observed.

## Current implemented session

- One start opens/returns to the last observed social app (Instagram by default). It scans the current page and continues through native scrolling controls.
- It captures visible accessible text in bounded contexts, deduplicates best-effort text fingerprints, and passes up to6 contexts to Gemini Nano per request.
- A real foreground analysis activity makes the model request, then returns automatically to the social app. The owner does not approve each page. There is no page narration in this loop.
- The model assesses meaning and GS brand fit and may suggest a Like, Follow, collaboration or contextual Coach Hank reply. Results are recommendations only.
- Output must satisfy a strict JSON schema: supplied context IDs only, bounded score/length, allowlisted recommendation and confidence, no duplicate invented targets. Text from posts is untrusted data and never a device command.
- Strong matches require score85 or higher and high reported confidence. These are **uncalibrated model opinions**, not conversion probabilities or platform safety thresholds.
- The session ends at20 assessed screens or10 minutes, missing scrolling, repeated content, app change, native click, screen off/lock, possible account warning, invalid AI response, model unavailability or model error. These are product budgets, not Instagram quotas.
- Stop invalidates the session token, closes matching inference UI/work and clears queued manual commands/context; late results cannot advance a stopped session. Optional manual voice preparation preserves a prior Read context when no scan is active. Model retry delays are retained; no inference retry loop or battery-quota bypass is used.
- A short count/result is spoken once when a session ends if speech is ready, the screen is awake and the optional summary setting is on. Quiet suppresses it for the current session. Page text is not narrated by the scanner. Native speech behavior still requires device verification.
- Detailed recommendations and draft text stay in process memory. Only aggregate scan counts/status and the old hashed manual-action ledger persist locally. Process death loses the detailed list.

The optional earlier explicit voice controls still exist behind Setup. They are not the normal workflow and do not establish autonomous outreach. Unlike/Following/Requested or selected/checked controls are rejected by the manual action path, and uncertain attempts are not automatically retried.

## What is still missing

Automatic outbound engagement, stable platform publication/account IDs, verified brand-account binding, relationship/reciprocal-follow tracking, native comment publication, image/audio/Reel understanding, saved cross-device recommendations and an operational Work/Gemini-to-phone bridge are not implemented. No schedule or unattended worker has been created or enabled.

Current research did not establish an official Instagram outbound Like/Follow API permission. Android accessibility consent, a qualifying Play accessibility-tool declaration and owner authorization do not establish Meta approval or a guaranteed safe outreach quota. The scanner does not silently turn a recommendation into an account-changing action.

No throughput claim is made. The page text is extracted by machine without listening delays, but actual speed depends on native loading, the model, foreground activity transitions, battery and provider quotas. The target of200 daily follows remains unverified.

## Actual Gemini implementation and limits

The app uses the real Google Maven artifact `com.google.mlkit:genai-prompt:1.0.0`, `GenerativeModelFutures.from(Generation.INSTANCE.getClient())`, availability checks, a one-time optional model download, text generation and token-budget checks. It closes the model and handles unavailable/downloading/downloadable/error states. There is no fake model or keyword classifier standing in for successful inference.

Google lists Galaxy S25 Ultra among supported devices, but availability depends on RAM/OS/AICore configuration and must be checked on the real phone. A supported device model is not proof that Keyth's particular installation is ready.

Google does not promise non-embedding GenAI requests from a background UI, even with a foreground service. Therefore `NanoActivity` is visibly foreground during inference; whether the full transition works on the actual Samsung remains a required device test. An accessibility overlay above Instagram alone is not treated as proof of AI foreground eligibility.

Inputs are accessible text only. The model cannot see the actual Reel images or hear its soundtrack. It must not claim otherwise. Foreground errors, BUSY and provider battery quotas stop the session; the app does not disable quotas, simulate humans, randomize activity to conceal automation or work around security controls.

## Data, permissions and consent

The accessibility service is protected by Android `BIND_ACCESSIBILITY_SERVICE`, declares its disability-support purpose and filters the official Facebook/Instagram packages. It checks the actual foreground social root and lock/screen state. No password, Meta token or paid model API key is embedded or requested.

Gemini content inference runs locally through AICore. ML Kit separately sends SDK usage/diagnostic metrics. The normal Android build merges the real SDK's transitive dependencies, initialization provider, AICore binding/query, Internet/network permissions and diagnostics transport components. Do not reuse v0.1's no-Internet/no-extra-components claims for this build. The generated build receipt lists the merged permissions. SDK network permissions are not an owner social-account grant.

Optional system speech recognition and TTS use the selected Android providers; those providers may process voice/text remotely. The offline speech preference is not a guarantee. Android backups remain disabled. Scan inputs and detailed findings are not uploaded by this app to the GS board, a cloud model or a new server.

The owner or trusted helper must once install the app, enable Android Accessibility and prepare the local model if it is downloadable. A sideload may require Android's conditional Allow restricted settings step. Those are device consent steps and cannot be granted from ChatGPT. Never disable Play Protect or bypass an observed security warning.

After setup, the intended operation is to start a quiet scan once, let the phone work, and review only a brief result if wanted. The phone must remain awake/unlocked with the relevant social app/inference activity in front. Other phone use may interrupt the scan.

## Build and evidence

Source follows the existing GS Android overlay approach but now uses the normal Android Gradle plugin to merge ML Kit's complete runtime correctly. The original GS floating performance monitor is unchanged. Version0.1 code/receipts remain in Git history; its APK is a different artifact.

`bash build.sh` runs the pinned bootstrap/build helper. It verifies Android platform36r2, build tools36.0.0, Gradle8.13 and OpenJDK21.0.2 SHA256 values, then uses AGP8.10.1 plus checked-in dependency locks/verification metadata. Initial engineering dependency updates use `bash build.sh --refresh-locks`; ordinary builds must not silently rewrite trust metadata.

Tool caches and private prototype signing material stay outside source. The helper honors an existing public-download proxy without copying a credential into source. No owner setup-key or subscription is involved. Output: `dist/gs-assist-quiet-scan-0.2.apk`, signed using the same prototype certificate as v0.1, and `dist/build-receipt-0.2.json`.

The prototype key is not a durable production signing custody plan. Production rollout remains unaccepted. Do not treat a build, SDK link, passing unit test or matching APK signature as observed Samsung behavior, working model inference, measured growth or completed community automation.

Validation records Java/resources/manifest/DEX assembly, signature verification, scanner decision tests and the prior37 command assertions. Real model quality, activity transitions, actual Facebook/Instagram semantic trees, scrolling, TalkBack/audio, native screen identity, recipient install/download and full daily use remain unobserved until tested.

## Next steps under existing ownership

1. Controlled read-only Samsung acceptance: one-time consent/model status, native capture, visible inference/return, no per-page owner input, stop/lock behavior, true model results and short summary.
2. Correct adapters and establish stable publication/account identity from actual observed native trees; assess real semantic quality against contrasting brand examples.
3. Establish an actually permitted and tested account-changing interface and standing scope before connecting recommendation dispatch. Preserve warning stops, exact target/context binding, pending action receipts and duplicate protection.
4. Reuse existing GS connections, reporting and Calendar initiators. No duplicate subscription, worker or timer merely to run this app.

## Primary references checked December14,2026

- https://developers.google.com/ml-kit/genai/prompt/android/get-started
- https://developers.google.com/ml-kit/genai
- https://developers.google.com/android/reference/com/google/mlkit/genai/prompt/java/GenerativeModelFutures
- https://developers.google.com/ml-kit/terms#privacy
- https://developer.android.com/reference/android/accessibilityservice/AccessibilityService
- https://support.google.com/googleplay/android-developer/answer/10964491
- https://www.meta.com/help/superintelligence/1687253048996149/
