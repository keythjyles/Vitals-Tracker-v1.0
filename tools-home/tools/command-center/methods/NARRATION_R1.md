# Preserve the complete narration take · 1.0.0

Method: **GS-METHOD-NARRATION**. Evidence status: **experimental**.

Every GS narration audition, selected take and reusable voice/cue lesson.

## Required inputs

- Current owner-approved spoken script and separately cued script.
- Actual provider voice/model/settings and generation/history reference, where exposed.
- Actual generated original audio and the selected take identity.
- Owner assessment/audition notes, listening coverage and save/readback receipts.

## Execute

1. Retrieve the latest authorized script/master. Preserve all approved spoken wording and punctuation; compare the cue-stripped script with that baseline.
2. Separate spoken copy, provider cues and production-only directions. Preserve purposeful pauses/edit spaces; use audition feedback rather than guessing emotive intent.
3. Capture exact voice ID, model, available settings, generation/history ID and observation time. Record unavailable values with a reason; never fabricate or replace exact values from memory.
4. Save clean script, cued script, settings, actual original audio and audition notes as one indexed take package. Keep selected and rejected/historical takes distinct.
5. Preserve actual winning audio; matching settings alone do not preserve a performance. Store originals and separately named processed derivatives with parent hashes and recipe.
6. Independently verify the package manifest, actual saved hashes/readbacks and spoken-copy equality. Listen when capability allows; record honest audio/performance limits.
7. Mark a cue finding experimental until another actual audition supports it. A text review passes the text/package only and cannot establish voice-performance approval.

## Acceptance criteria

1. Clean and cued scripts plus actual audio, settings and notes are present with exact hashes/locations.
2. Selected take/voice/model/settings are source-bound; unavailable provider values have explicit reasons.
3. Approved spoken copy is unchanged after removing only intended cues.
4. Original and processed audio are distinct and recoverable.
5. Review states actual listening/coverage; exceptional cue findings are tied to the heard take.

## Known failure modes

- Script or cues saved without the actual audio.
- Voice/model/settings reconstructed from memory.
- A cue edit changes approved spoken copy.
- Production-only directions accidentally spoken.
- Text/schema pass claimed as listened-to performance acceptance; audition mistaken for release approval.

## Existing examples and limits

- [../protocols/INCHAT_MIXLOCK.md](../protocols/INCHAT_MIXLOCK.md): Exact spoken level/settings and source recovery; no assumed unsubmitted client state.
- [../OPERATING_INSTRUCTIONS.md](../OPERATING_INSTRUCTIONS.md): Existing source-bound audio and current owner copy/cue preferences; project-specific settings override examples.

These are historical source examples. This R1 package is not labeled validated until real recorded use and independent exact-output review support it.

## Evidence format

- `version`
- `targetSha256`
- `voiceId`
- `modelId`
- `settings`
- `generationRef`
- `assets`
- `scriptEqualityRef`
- `observedAt`

Assets must contain exactly one script, cuedScript, audio, settings and notes record, each with SHA-256, byte size, saved URL and independent readbackRef. Capture actual voiceId/modelId/settings. If a provider value is unavailable, use null with voiceUnavailableReason, modelUnavailableReason or settingsUnavailableReason; preserve the observed limitation and never invent a value. Generation/history reference alone may be unavailable with an explicit reason. N/A requires applicable:false, reason and applicabilityRef; never infer absence from a missing file.

See [the startup and record protocol](README.md). Record only actual evidence and keep all original source assets.
