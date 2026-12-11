# Completion and verified delivery · 1.0.0

Method: **GS-METHOD-DELIVERY**. Evidence status: **experimental**.

Every GS deliverable, handoff, publication and completion claim.

## Required inputs

- Exact authorized scope and expected destination/outcome.
- Original owner and creator identities; independent reviewer.
- Exact output names, immutable versions, SHA-256 and byte sizes; rebuild/source manifest.
- Actual provider save, destination and independent readback evidence.

## Execute

1. Read current Command authority, owner instructions and this exact method version; reconcile prior uncertain operations before retry.
2. Define the requested outcome and its evidence before execution. Keep prepared, exported, reviewed, delivered, scheduled and published states separate.
3. Preserve originals, final and reusable components, recipe and index in the existing destinations; follow project backup requirements.
4. Bind independent review to exact output/hash plus associated cover and metadata; send routine defects to the creator and recheck the corrected version.
5. Verify the destination save/identity and independent readback against exact source bytes; public board records carry only sanitized references.
6. For finished GS media, send the individual product through the existing authorized owner-email workflow and retain its actual receipt. Preserve exact email draft review requirements.
7. Record the actual outcome and per-destination receipts. A social release requires real native/provider IDs and visibility; a private draft or pending scheduler row is not published.
8. At interruption save exact completed work, pending operation, stable attempt ID, blocker and next action. Reconcile outcome before retry.

## Acceptance criteria

1. Manifest hash/size/name/version match the exact output.
2. Destination, provider object/receipt and independent readback are recorded.
3. Independent exact-version review passed within stated capability limits.
4. Requested outcome is supported by real evidence; pending dependencies remain explicit.
5. Individual completion email and required backups are separately evidenced where applicable.

## Known failure modes

- Completion claimed from a saved prompt, render, link or submitted request.
- Private draft or scheduled post reported as live.
- Creator review passed off as independent review.
- Unknown delivery retried with a new ID, creating duplicates.
- Old review or receipt applied to revised bytes; originals or rebuild kit omitted.

## Existing examples and limits

- [../production/PROTOCOL.md](../production/PROTOCOL.md): Existing exact-artifact/four-platform/delivery gates; this R1 adds common method evidence.
- [../production/bundle_requests.py](../production/bundle_requests.py): Existing provider metadata and raw-download verification helper; validate its exact current output before use.

These are historical source examples. This R1 package is not labeled validated until real recorded use and independent exact-output review support it.

## Evidence format

- `version`
- `targetSha256`
- `destination`
- `providerReceiptRef`
- `readbackRef`
- `observedAt`
- `outcome`

Outcome is DELIVERED, SCHEDULED or PUBLISHED as actually observed. Scheduled/published records require nativeId, nativeUrl and nativeReadbackRef. Five-unit packages require DELIVERED for the exact media URL, coverSha256/coverReadbackRef and packageReadbackRef.

See [the startup and record protocol](README.md). Record only actual evidence and keep all original source assets.
