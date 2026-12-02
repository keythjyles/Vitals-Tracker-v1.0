# GS YouTube Access · GS-TOOL-YOUTUBE-ACCESS · R2.1 candidate

## R2.1 release-gate correction

Independent review after R8 found two gaps not exercised by its green188-test
suite: approval could expire during awaited inventory/persistence/token access,
and a concurrent reconciliation could release a live dispatch and discard its
later actual receipt. Four direct Node reproductions failed before the patch.
The R2.1 candidate rechecks approval after inventory and reservation persistence,
and checks approval plus a bounded dispatch deadline immediately before the
actual HTTP call after token access. An expired unsent operation is rejected
without a provider write and releases only its own reservation.

The journal retains a dispatch deadline and a later reconciliation barrier.
A live dispatch is never terminalized by reconciliation; another process also
waits beyond the bounded request window before recovering a stranded MUTATING
record. Legacy R8 pending records without that deadline wait conservatively
beyond their saved approval. VERIFYING already contains an actual returned
provider receipt and can be reconciled by reads. A delayed actual receipt is
retained even after independent recovery, without clearing a newer operation's
reservation. These conditions have clock-crossing, real-adapter and explicit
interleaving regression tests; they do not rely on sleeps or provider calls.

Playlist insertion has no atomic provider-side order precondition. The private
journal serializes this executor, while a separate native/manual client can
still change a list between fresh preflight and the write. The independent
complete-order check therefore remains mandatory and fails closed to UNKNOWN;
this release does not claim to lock external clients.

Command R8.1 also reflects the owner's current role05 assignment as Advertising
Campaigns, with analytics supporting campaign development. Numeric role/session/
ownership guards and original historical receipts are unchanged. Review this
candidate's actual CI before lifting the hold on live controlled writes.

Command R8 adds owner-authorized execution to the existing playlist and visibility
previews. It reuses the established YouTube refresh grant, Google client, owner
session and GS service. No new credentials, worker privileges, advertising access,
media upload or video deletion is introduced. This candidate is separate from
the verified deployed R7 board and its preserved migration history.

## Exact change and saved result

1. Load the channel inventory and create an exact preview. Supported changes are
   `playlist.add`, `playlist.remove` and `video.visibility`; playlist removal
   removes a membership, retaining the uploaded video. Scheduled-video visibility
   changes remain refused. Metadata rewrites, playlist creation/reordering,
   thumbnails, video uploads/deletions and advertising are outside this release.
2. The existing owner session authorizes that original plan/hash with the actual
   owner instruction recorded as `authorizationRef`. Authorization expires after
   15 minutes. A client `approved:true`, the OAuth management grant, a public
   board message or a scheduled helper cannot execute a change.
3. Apply the saved operation. Execution binds to its original hash and independently
   reads current semantic channel, target, ETag, order and before/after values.
   `snapshotAt` is deliberately excluded from the fresh-state comparison: a later
   retrieval time does not change the approved operation. Real state drift fails.
4. A private, compare-and-swap journal reserves the channel before its only provider
   write. The reservation and all outcomes are read back by saved revision. An
   unchanged preview becomes a verified `NOOP` without a provider mutation.
5. A provider acceptance is followed by a separate complete inventory. Only the
   exact intended state becomes `COMPLETED`. A lost response, unverified final
   state or interrupted receipt leaves `UNKNOWN`/`MUTATING`/`VERIFYING` and retains
   the channel reservation. The UI offers Verify saved result, never an automatic
   replacement operation. Reconciliation reads only; it cannot repeat the write.

A repeated request for the same operation returns its saved outcome. A different
operation cannot bypass an unresolved channel reservation. Observing the old
state after uncertainty does not prove that a delayed request cannot apply; it
does not release the reservation or authorize replay. A positive independent
match can reconcile an applied change without another provider call. If a known
insert receipt exists, its new membership ID must match the actual final list.

Video status updates retain every recognized writable status field, omit returned
read-only fields, use `If-Match`, and do not include unrelated resource parts.
Unknown future status fields fail before a write. Playlist inserts preserve the
exact existing membership order; each further insertion in the same list needs
a fresh preview after the previous verified result. Playlist removals use the
exact membership ID and ETag. Redirects and generic provider URLs are disallowed.

## Existing authenticated owner UI

Open [Command](https://gs-previewlock-api.onrender.com/command/), then YouTube
connection. Preview exact change displays the original plan. Authorize this
change records the reference and exact confirmation. Apply authorized change is
a separate action. Editing preview inputs invalidates its apply control. An
uncertain result exposes Verify saved result; the last operation pointer can be
restored when Check YouTube connection is selected after a reload. The operation
itself is durable server data, not browser-only storage. No cookie extraction or
new owner sign-in is part of this workflow.

## HTTP contract

All new routes require the existing authenticated owner. Cookie writes also require
the service Origin and `x-gs-command:1`; `youtube.read` workers are refused.

| Route | Input | Result |
| --- | --- | --- |
| POST `/api/gs-youtube/authorize` | `operationId`, original `plan`, `planHash`, `ownerConfirmed:true`, actual `authorizationRef` | Saved exact authorization |
| POST `/api/gs-youtube/execute` | `operationId`, original `planHash` | Saved result or reconciliation-required state |
| POST `/api/gs-youtube/reconcile` | `operationId`, original `planHash` | Independent read-only final-state verification |
| GET `/api/gs-youtube/operation?id=...` | Existing operation ID | Private saved plan, authorization and receipt |

An operation ID has 16–64 letters, digits, underscores or hyphens. Reuse it after
uncertainty. Never create a fresh ID to replay an unresolved mutation. The private
journal is `/Grill Sergeant/Command Center/youtube-operations.json`, using the
existing Dropbox connection, CAS and saved-revision byte verification. Its bounded
1 MiB capacity fails closed; history is not silently pruned. The separate encrypted
grant remains at its established path with its original 32 KiB bound.

## Validation, current limits and recovery

Focused fixtures cover original-hash binding, timestamp-only refresh versus real
ETag/order drift, expiration, no-op, concurrent/restart at-most-once dispatch,
provider uncertainty, failed receipt persistence, exact independent order/receipt
verification, status-field preservation and owner/CSRF boundaries. The mobile
fixture exercises preview invalidation, actual authorize/apply and read-only
reconciliation using synthetic providers only. Local fixtures never access live
YouTube or Dropbox and are not proof of production cleanup.

Before merge/deployment, review the isolated `gs-002-cleanup-executor-r1` PR and its
actual regression/CI results. The existing GS service alone is the deployment
target; every repository commit uses `[skip render]` to preserve the separate
VA and voice runtimes. Baseline/rollback is
`b050f16b84c58b96bbe61e169b00375414468863`. On rollback retain all encrypted
grants, the populated Command ledger, source history and the new operation
journal; never clear a pending reservation as part of a code rollback.

Official request contracts checked for this implementation:
[videos.update](https://developers.google.com/youtube/v3/docs/videos/update),
[playlistItems.insert](https://developers.google.com/youtube/v3/docs/playlistItems/insert),
[playlistItems.delete](https://developers.google.com/youtube/v3/docs/playlistItems/delete).

## Corrections and prevention

- Inherited finding: regenerating the full timestamp-bearing preview hash would
  reject an otherwise unchanged approved operation. R2 retains the original hash
  and compares fresh semantic state separately; a fixture proves both cases.
- Inherited process problem: read-only support loops did not finish the assigned
  executor. This owner-directed package produces executable code, a reviewed PR,
  tests and a concrete integration route; task ownership remains with GS-002.
- During this execution the initial sparse checkout omitted existing shared test
  dependencies. Fetching those unchanged paths resolved the fixture setup failure;
  no unrelated source was edited. Prevention: include the existing service test
  dependency tree before claiming a full regression result.
- Local browser discovery found a Chromium launcher stub without its binary.
  The official Playwright headless-shell download returned HTTP 403 in this
  executor. Local browser validation is unverified; use the actual PR browser
  fixture result, not package availability, as evidence.
