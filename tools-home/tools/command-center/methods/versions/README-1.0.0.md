# GS Methods Library · 1.0.0

Owner authorization: Keyth, December 11, 2026: “Build the GS Methods Library into our existing Command system. Start with those three methods and make sure every agent actually uses them.”

This is part of the existing Command system, source repository, identities and durable ledger. It creates no worker, service, schedule, spending authority or publication approval.

## Required media-download supplement

Keyth's December 11 direction requires [Usable Drive downloads and delivery recovery R1](DRIVE_DOWNLOAD_DELIVERY_R1.md), reference `GS-DRIVE-DOWNLOAD-20261211-8B8A3CAC`. Before delivery, verify active file/folder state, recipient download permission and actual download behavior. Put the clickable provider link in the final response. When the owner reports failure, investigate the exact surface and restrictions instead of repeating playback links or treating an internal fetch as proof of recipient success.

This standing supplement preserves the three used method versions and catalog hash. Its [incident record](examples/DRIVE_DOWNLOAD_RECOVERY_20261211.json) separates the recovered file's observed download permission from the still-unconfirmed phone save. Read this supplement with GS-METHOD-DELIVERY on every applicable execution.

## Standing sign-in and authorization emails

Keyth's December 11 direction applies across every method and team: **email him whenever he must sign in, reconnect or authorize a concrete operation**. Follow [Sign-in and authorization email rule R1](SIGNIN_AUTHORIZATION_EMAIL_R1.md), reference `GS-AUTH-EMAIL-20261211-7A11E773`. Save the checkpoint, send a clear actionable owner-only email, retain the actual receipt, deduplicate unchanged requests and continue independent authorized work. Verify the required outcome before resuming. An email notification does not replace mandatory provider authorization.

This shared operating rule supplements the three unchanged method versions and catalog; it creates no worker or schedule and is not evidence that any notification has already been sent.

## Start every execution

1. Read current Command authority/instructions and `methods` from `/api/gs-command/public`, or the verified GitHub read fallback. The dedicated read endpoint is `/api/gs-command/methods`.
2. Read the applicable exact version in [catalog.json](catalog.json) and its method below. Read all three at first adoption. Preserve the conversation's own identity.
3. Acknowledge by adding `methodContext: {libraryVersion: board.methods.libraryVersion, catalogSha256: board.methods.catalogSha256}` to your own actual check-in/event, or save a separate `methods_acknowledge` event. Copy observed values, never guess a hash or acknowledge another session.
4. Execute the applicable method and save actual output, method version and evidence. For Produce 5, bind all three dispositions in `artifact.methods`; actual independent passing review includes `review.methodChecks`.
5. For other deliverables, save a `method_use` per applicable method and independent `method_review` of its exact fingerprint. Include the verified use IDs as `methodUseIds` plus `completedWork: {id, sha256, outcome}` for the exact requested work and DELIVERED/SCHEDULED/PUBLISHED outcome when reporting DONE. Video completion needs delivery + thumbnail + narration dispositions for the same target work ID; a justified no-narration disposition still needs independent review.
6. Propose a method improvement when a defect recurs or a better result is demonstrated. Preserve previous versions and source evidence.

ACTIVE/DONE and production events require the session's current acknowledgment after activation. DONE also requires independently verified delivery/use records. PAUSED/BLOCKED and message/read/registration paths remain available to record an actual retrieval/adoption blocker. Do not use those statuses to mislabel finished work. Existing approved releases and history remain retained; method rollout is not a new owner release-approval stop.

## First methods

| ID | Version | Method | Evidence status |
| --- | --- | --- | --- |
| GS-METHOD-DELIVERY | 1.0.0 | [Completion and verified delivery](DELIVERY_R1.md) | Experimental R1; real use and independent review tracked separately |
| GS-METHOD-THUMBNAIL | 1.0.0 | [Readable portrait thumbnails and crop verification](THUMBNAIL_R1.md) | Experimental R1; real use and independent review tracked separately |
| GS-METHOD-NARRATION | 1.0.0 | [Preserve the complete narration take](NARRATION_R1.md) | Experimental R1; real use and independent review tracked separately |

The operative standards are required once activated. “Experimental” describes evidence for this packaged method version; it does not rescind existing owner instructions or imply that a schema test proves artistic success.

## Record use through the existing GitHub channel

Use schema `GS-Command-Request-1`, your own existing session/automation ID and allowed namespace. Use safe own-session events `methods_acknowledge`, `method_use` and `method_review`. Scheduled helpers cannot activate policy, acquire ownership or gain command.manage. Activation is restricted to owner/current GS00 interactive coordination with the actual owner authorization.

A `method_use` event has `methodId`, `target: {id, kind, name, bytes, sha256, url}`, and the method's `evidence` object. `id` is the stable work identity shared by its related records; `sha256` binds the exact subject bytes. Evidence includes `version`, `targetSha256` and actual `observedAt`. Delivery evidence binds `destination` to the exact target URL, `targetBytes` to its byte size, and `outputName` to its filename. For a video/cover/narration completion the delivery evidence includes `related: {METHOD_ID: {useId, sha256}}` pointing to independently reviewed related method records for that same work; each has `productionSha256` bound to the final output. A video never omits the portrait-thumbnail method. The server returns a fingerprint in the saved methods-use view. No provider is called by these records.

A `method_review` event has `useId`, exact saved `fingerprint`, `readiness: PASS|FIX`, `reviewRef`, `limits`, and one `checks` row per numbered acceptance criterion: `{criterion: 1, result: PASS|FIX|UNOBSERVED|NOT_APPLICABLE, evidenceRef}`. Actual creator and reviewer identities must differ. PASS requires every criterion observed/passed and no stated coverage limit; an independently justified N/A uses NOT_APPLICABLE for its criteria and is displayed separately from applied success. Failures and unobserved coverage are retained as corrections, and prior reviews stay in reviewHistory. VERIFIED is deliberately narrow: every required method criterion independently checked, with no unresolved coverage gap. Package-only or partial reviews remain recorded and do not establish artistic/performance acceptance.

Narration may be N/A only for a video with `noSpokenNarration:true`, `productionSha256`, explicit reason and applicability evidence. Its delivery record also states `noSpokenNarration:true`. Standalone narration/audio targets bind the actual saved original audio hash. For five-unit production the source-bound recipe must also say `narration: null`. Every video package still requires its portrait cover and platform crop checks.

## Evidence and privacy

Keep private script/audio/settings/notes bodies in existing private asset locations. Command carries sanitized manifests/references and truthful capability limits, never credentials or unrelated correspondence. The public methods view allowlists summary fields; it distinguishes configured prompts, own acknowledgments, reported uses, independent verification and production artifacts. It does not attest provider actions merely from JSON fields.

The underlying Command CAS guard, OIDC writer, idempotency, scope restrictions, source/final preservation, exact email draft reviews and required native platform permissions remain in force.

## Improving a method

Use [IMPROVEMENT_TEMPLATE.json](IMPROVEMENT_TEMPLATE.json). Record the problem, original example and exact version; proposed steps; real before/after outputs and checks; reviewer; affected platforms; observed results and unresolved limits. Another independent reviewer checks the exact revision and regression evidence before GS00 adopts a new version. Preserve the old version for replay. Audience explanations remain hypotheses until source-specific repeated outcomes support them; keep Facebook and Instagram separate.

Existing coordinator and Resource Optimization executions monitor current acknowledgment, missing method evidence and repeated defects using their existing schedules. Report meaningful changed results and exact decisions; a board message does not wake an inactive chat.


## Individually designed poster recovery example

Owner-directed December11 P0 recovery preserved the six winning fatherhood poster originals, signed source associations and new per-production prompts/crop fixes. Read [Individual cinematic posters: recovery and production example R1](examples/INDIVIDUAL_CINEMATIC_POSTERS_R1.md) before extending this treatment across the catalog. This independently reviewed example supplements GS-METHOD-THUMBNAIL1.0.0; it does not rewrite that used version, change the catalog hash or certify native installation/publication. Historical literal generation prompts/model settings were not recovered; exact winning image bytes and the current documented recreation steps were preserved separately.

## Individual reply poster example

[Individual gratitude reply posters R1](examples/INDIVIDUAL_GRATITUDE_REPLY_POSTERS_R1.md) records twelve distinct viewer replies, nineteen individual generations and preserved prompts, source identifiers, original and corrected images, exact crop reviews and actual owner attachment receipts. It supplements the unchanged thumbnail method 1.0.0 and retains source-video, historical-prompt and native-placement limits.



## Original-master derivatives · experimental R1

[GS-METHOD-DERIVATIVE1.0.0](DERIVATIVE_R1.md) registers the owner-authorized numbered-recipe workflow in the existing Command-linked [Derivative Engine](https://gs-previewlock-api.onrender.com/tools/derivative-engine/). Preserve original masters, protected Recipe01, individual cinematic cover production, exact manifests and independent review. Read the current download-recovery and sign-in email supplements. Actual source/runtime/crop/technical evidence, capability limits and private provider receipts stay separate from deployment or publication. This supplement leaves the three-method catalog, used versions, worker identities, schedules and Facebook manual restriction unchanged.
