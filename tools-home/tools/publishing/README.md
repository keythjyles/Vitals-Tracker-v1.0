# Publication preflight

## Current owner publish-first direction

December 2, 2026: for an already approved organic release, Keyth explicitly directs publishing now and cleaning up routine issues afterward. This owner direction supersedes a broad hold for additional legacy-history searches, optional scoring, unrelated cleanup or routine metadata/cover uncertainty. Do not manufacture a complete history check to force an ALLOW result. Record a scoped `owner_directed_release` intent and actual native/provider receipts while preserving unresolved historical evidence, prior attempts and all existing task owners. Use one controlled submission per target, reconcile actual results and hide a positively identified accidental duplicate afterward. Required platform authentication, explicit spending holds and exact reviewed email drafts remain binding. This does not authorize resending a confirmed live release or changing protected access. See the current shared [operating instructions](../command-center/OPERATING_INSTRUCTIONS.md).

The five GS agents must consult this registry before every **new** organic submission. An unchanged creative has a 30-day cooldown on the same platform and account. One batch may crosspost once to each different target. Account aliases bind native and publisher identities to one target. This process applies through the agents' operating instructions and saved receipts; external MCP tools, native apps and owner actions are not intercepted by this module.

No provider, scheduling, advertising, credential or deployment calls run from these files. They reuse the existing repository and connected GitHub access. Engineering owns the reusable preflight implementation; Distribution owns source/queue reconciliation and rotation inputs; Command coordinates activation and assignments. Existing agent identities, owners, scheduled worker timing and provider grants remain intact.

## Canonical state

After merge, the one live registry is `keythjyles/Vitals-Tracker-v1.0`, branch `main`, path `tools-home/tools/publishing/registry.json`. Read that current file before each transition. A checkout, a Drive evidence copy or a PR branch is not live state. The seed's `storage.status` records its pre-integration origin; Command records integration and activates the internal policy using its registered identity and the existing owner's implementation direction.

| File | Purpose |
| --- | --- |
| `registry.json` | Canonical creative identities, target bindings, publication history/queues, leases, policy and event receipts |
| `registry.schema.json` | Formal data contract; additive evidence fields remain allowed |
| `preflight.mjs` | Pure inspection/transitions and a durable SHA/CAS client with verified immutable-blob readback |
| `preflight-cli.mjs` | Local validation, plan-only inspection and staging; never claims a remote save |
| `va-assets.json` | Curated VA inventory and stage mapping; metadata alone does not verify finished media |
| `rotation-candidates.json` | Review candidates and repeat flags; no posting authorization |
| `seed-provenance.json` | Bounded source coverage, exact owner exceptions, evidence and corrections |

The integrated seed contains 419 publication rows, 360 creative/source identities, four verified native targets and a separate unresolved Metricool Facebook destination. All five queue checks are initially incomplete. They remain blocking for new organic submissions even after organic policy activation. Existing exact owner queue exceptions remain in place and flagged for review. No queue entries or prior approved archive placements are removed by activation.

## Mandatory agent sequence

1. Read current `main` registry and its actual content blob SHA. Preserve the batch ID, registered session ID, exact approved creative/version, destination, text hash and intended time. Check finished source media and the applicable owner approval. A caption, cover, file rename, re-encode or new byte hash alone does not establish new creative.
2. Reconcile native history and pending native/manual/known publisher queues for the target. Record positive source evidence and exact record IDs using `queue_check`. A bounded planner query or stale analytics cannot establish complete absence. The default check must be complete and at most 15 minutes old; unknown recent identities and unknown times remain blocking until resolved.
3. Run `inspectPublication`. Use review mode for planning; `allowed:false` in review mode is intentional and can never reserve. For a new creative, Command records verified hash/identity evidence with `register_asset`; verified renditions use `register_rendition` on the **existing** key. Unresolved similar versions require identity review. Material creative revisions record their predecessor, description and actual approval reference. Topic/family rotation is a separate planning decision.
4. Commit a `reserve` event with a unique 16–100 character ID through the durable client. It uses the current content SHA and sequence, re-evaluates after a conflict and verifies the exact saved blob. A same-creative/same-target race allows only one reservation. Different targets may each reserve one copy. The unused lease lasts 15 minutes. `persisted:true` and `readbackVerified:true` are required before continuing.
5. Commit `begin_submission` for that publication ID and exact `requestFingerprint` through the same SHA/CAS path **before** the one provider call. Require a first application, verified save and `dispatchReady:true`. Immediately before dispatch call `submissionReadiness` with current time and the verified registry; expiry or stale evidence blocks dispatch. If other work or authorization/token I/O intervenes, recheck immediately at the actual dispatch boundary. Never dispatch on an idempotent/replayed begin event. A restart after a durable begin requires reconciliation, even if it might have crashed before sending.
6. Call the existing authorized publisher once with that exact request. Save the actual provider/native ID, time, URL and evidence via `outcome`. A timeout, disconnected call or uncertain result becomes `UNKNOWN`; no automatic retry and no fresh event/batch ID to evade it. `SUBMITTING` and `UNKNOWN` never auto-expire. Reconcile actual native/provider state before any resend.
7. Reconciliation to `PUBLISHED`/`PLANNED` binds the native evidence to the same creative, platform and canonical account. Native absence or stale analytics alone cannot become `FAILED`. Failure that would permit a retry requires positive proof that the provider rejected before acceptance or its exact job ended without publication. Never reconcile an actively executing call as failed. A late original provider response is retained alongside earlier reconciliation evidence; a conflicting success after a failed conclusion becomes `UNKNOWN` and blocks resend. Independently verify the actual native result and report the durable receipt to Command.

Only unused `RESERVED` records can be cancelled locally or expire. Unknown, submitting and existing approved queue rows cannot be cancelled by this process. An existing owner exception authorizes preservation of its exact row; it does not authorize a copy, edit, reschedule or new destination.

## Bounded legacy-history review

A legacy native record can have an unknown creative and an unknown exact publication timezone. Those facts must not make every unrelated new creative permanently impossible. Command can append a `review_history` event, using the same SHA/CAS and immutable receipt path, to record positive, bounded evidence. The event never changes native status, creative identity, raw source time, or existing publication rows.

Each batch carries shared `evidence` (`source`, `observedAt`, `verificationRef`, `method`) and at most 200 explicit `records` with `publicationId`, `recordFingerprint`, `finding` and `evidenceRef`. Compute `recordFingerprint` with `publicationReviewFingerprint(actualCurrentRecord)` immediately before staging; it binds the entire current record. A changed record invalidates a prior review. The supported findings are:

| Finding / method | Required evidence and effect |
| --- | --- |
| `TIME_BOUNDED` / `source_timestamp_bounds` | Retained `sourceTime.raw` in `YYYYMMDDHHMMSS`, a provider metric-definition reference, and `publishedAtBounds:{earliest,latest}` encompassing at least ±14 hours around the floating source time. Wider ±24-hour bounds are supported. No UTC timezone is invented. Only a full interval outside the 30-day window ages a historical row out. An overlapping interval stays blocking. |
| `TIME_BOUNDED` / `native_timestamp` | Actual native timestamp evidence: exact matching `nativePostId`, per-record `nativeTimestampRef`, and equal earliest/latest timestamps. It does not upgrade the creative identity. |
| `NOT_SAME_CREATIVE` / `media_comparison` | One verified target `contentKey` and registered `assetHash`, plus each exact native ID, `comparisonRef`, `videoCompared:true` and `audioCompared:true`. These flags attest an actual complete media-identity review, including verified presence/absence of streams; title, caption, filename or duration alone is insufficient. The negative applies only to that creative identity. |
| `NOT_SAME_CREATIVE` / `material_availability_and_native_window` | An actual proven first-material-version availability bound (`creativeAvailableNotBefore`, `materialCreationEvidenceRef`, `firstMaterialVersionVerified:true`) and an exhaustive account/creative-bound `nativeWindow`. Approval dates, first YouTube publication, and container timestamps alone are not creation evidence. The record must already have positive time bounds proving it predates that material version or falls fully inside the exhausted native window. |

The native-window object includes ISO `from`/`to`, exact `platform`, canonical `accountId`, `contentKey`, and true `complete`, `exhausted`, `allPostTypes`, `noMatchingCreative` flags. Its start must cover the actual material availability bound and its end must cover the native observation. These are source-backed attestations reviewed by Command, not automatic conclusions inferred from a title or missing analytics row. Without those actual sources, the review is refused.

Time bounds and negative reviews apply only to existing native historical `OBSERVED_PUBLISHED`, `PUBLISHED` or `PRIVATE` organic records. They never bypass `UNKNOWN`, `SUBMITTING`, `RESERVED` or `PLANNED`, known same-creative history, unresolved accounts, fresh queue/history requirements, exact approval, or the independent ad hold. A negative review retains the source-only legacy identity. Its stored target-creative fingerprint binds the canonical version, registered byte aliases and AV fingerprints; a changed identity invalidates the review. Another creative needs its own evidence.

Batch timestamp methods separately when source evidence differs. For example, uncertain cached timestamps use one `source_timestamp_bounds` event and actual native anchors use a `native_timestamp` event. Add actual per-record negative comparisons only as they are proved. The regression suite checks aging, timezone overlap, false UTC precision, native/creative/record mismatches, uncertain states, stale reviews and atomic rejection. No initial history is rewritten by this implementation.

## Existing GitHub adapter

`createPublicationRegistryClient` takes these callbacks, backed by the already-connected GitHub tools:

| Callback | Existing tool and required binding |
| --- | --- |
| `read()` | `github.fetch_file` for the canonical path on `main`; return decoded UTF-8 `{content, sha}` where `sha` is the **content blob** SHA |
| `compareAndSwap({expectedSha,content,message})` | `github.update_file` with exact repository/path/branch, `sha:expectedSha`, full `content` and the provided `[skip render]` commit message; return `{sha:result.content_sha}` |
| `readVersion(sha)` | `github.fetch_blob` for that exact immutable blob; return decoded `{content,sha}` |

These are adapter names; full tool names carry the installed GitHub namespace. Normalize provider responses, but do not substitute a commit SHA for a content blob SHA. The module checks the real Git blob hash of all read bytes. Normal content-SHA conflicts reload and re-evaluate; an uncertain write response is reconciled by the **same** event ID, exact event hash and actor. An unverified save returns `REGISTRY_SAVE_UNKNOWN` and never permits dispatch. After a restart, an already-saved begin is idempotent and has `dispatchReady:false`.

The actor's `sessionId` and role are attribution and process checks. Repository access is enforced by the existing GitHub connection, not by trusting a caller-supplied role as authentication. Command-only transitions require role `00`; never borrow another conversation's session ID. Every registry commit includes `[skip render]`; there is no new worker, service, token or ad account.

## CLI and verification

```sh
node tools-home/tools/publishing/preflight-cli.mjs validate
node tools-home/tools/publishing/preflight-cli.mjs inspect --request /tmp/request.json --review
node --test tools-home/tools/publishing/*.test.mjs
```

`validate` performs semantic and reference integrity checks, not a general JSON Schema implementation. The initial five source files separately passed full JSON Schema validation. The regression suite includes real Git blob SHA races, cross-platform reservations, byte aliases, material audio revision, incomplete evidence, expiry crossing during save, begin replay, unknown-result reconciliation and total ad commitment.

For connected-tool execution without an embedded adapter, agents can stage the **same** pure transition using freshly downloaded current registry bytes:

```sh
node tools-home/tools/publishing/preflight-cli.mjs stage-event \
  --registry /tmp/current-registry.json --expected-sha ACTUAL_CONTENT_SHA \
  --event /tmp/exact-event.json --actor /tmp/registered-actor.json \
  --output /tmp/registry-candidate.json
```

The candidate and `.receipt.json` are local only (`persisted:false`, `dispatchReady:false`). Agents must perform the connected `update_file` SHA/CAS, immutable blob readback and current-time dispatch checks themselves; the candidate receipt never authorizes a provider call. On a conflict, discard the candidate and re-run against current bytes using the same event. On an uncertain write, read current state and reconcile the exact event before doing anything else. Do not ask the owner to copy files or operate this sequence.

Every operational write uses compact JSON and checks the 1 MiB storage ceiling before remote CAS. `REGISTRY_STORAGE_LIMIT` stops the candidate with byte counts and a preservation instruction. Stop new submissions, keep live history/unknown outcomes and have Command expand durable storage; never delete evidence to fit. An over-limit candidate does not overwrite the current registry.

CI is read-only and uses no provider credentials. It runs when implementation/schema/docs change. Operational `registry.json` updates alone do not trigger unrelated service builds or repeat the preflight code workflow; `[skip render]` remains mandatory. Check actual CI conclusions separately from local checks.

## Paid ads remain held

The organic 30-day policy is independent of paid launch. A boost references a verified existing post and therefore does not create an organic duplicate. All paid operations remain blocked while `policy.ads.status` is `ON_HOLD`. Command can activate paid launch only after actual presentation/cleanup acceptance and an exact owner-authorized launch commitment; current instructions do not supply that acceptance.

The **$50 aggregate ceiling** spans platforms and campaigns. Reserved, submitting, unknown, planned and active/not-confirmed-ended campaigns retain their full committed cap. A $30 cap with $5 observed spend still commits $30; another $25 request is blocked. Only positive verified evidence that a campaign cannot spend more allows confirmed actual spend to replace its cap. Changing a status or observing partial spend cannot silently release budget.

## Seed provenance, rollback and corrections

The frozen pretty registry source was 1,029,196 bytes, SHA256 `822fa3788ee6f4d6c99a08b90a117ce4be4d7f8d7f7179466115df52e8b73883`. Compact serialization is deep-JSON-equal, 786,018 bytes, SHA256 `68b7c22dfa212c27cfd9e80eced28c37bf58aa1d2c5e3f5d6403d667c98ac793`. Full evidence, sources and final other file hashes are retained in Distribution's handoff, [registry evidence](https://drive.google.com/file/d/1f5snXCpy89BYhj5eEKtUK-uWkNjbUo6F/view) and [evidence ZIP](https://drive.google.com/file/d/1Y3RnhhD9NWlr7OyLRwzQvSu8O5WhRGSV/view). Exact raw byte hashes stay with the correct creative version; identical Pighead pictures with a materially corrected soundtrack remain two versions. Native Facebook Turkey is an alias of V12, not a fresh creative.

Rollback means stop new submissions and revert implementation code to the previous commit while retaining the latest live registry, event receipts and source evidence. Never replace live history with this initial seed, erase unknown submissions, or clear reservations to make a retry pass. No runtime deployment is required by this standalone module.

| Operation / cause | Effect and correction | Proof and prevention |
| --- | --- | --- |
| Initial reservation test encountered batch history before active lease | Changed reason precedence to report the live reservation first; both paths remained blocked | Same-target race and batch/cooldown tests |
| Larger pretty registry approached the Contents API size boundary | Compact JSON only, with every value preserved | Full source hashes and deep JSON equality; compact serialization for future writes |
| Earlier approximate source count said 361 assets | Final frozen bytes contain 360; corrected integration count without deleting or renaming identities | CLI reference checks and exact source comparison |
| Prior executor's early expiry check and in-flight receipt race were independently reproduced | Separate R8.1 fix merged/deployed before this work; no provider operation made by this module | This module also tests expiry across asynchronous save, blocks begin replay, and requires a fresh check at actual dispatch |

Distribution's own corrected seed-generation/caption-transcription diversions are recorded separately in `seed-provenance.json`. Historical statements are evidence, not claims of new provider actions.
