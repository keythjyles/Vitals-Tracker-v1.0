# GS media insertion contract · R1

Owner direction: December 3, 2026. Insert accepts an image, video or sound. Every placed item appears on an editable timeline and exposes the settings that apply to that media type. Audit and implementation are recorded in [the dated audit](../audits/MEDIA_INSERT_AUDIT_20261203.md).

## One composition model

CapLock is the existing multipurpose compositor. SxLock retains its native sound, recording, mixing and visual-placement workspace. Specialist tools use a clearly labeled **Insert media** handoff into the existing composition workspace; their original source and native edit remain recoverable. Camera moves and repeated-frame actions keep explicit names so they cannot be confused with media insertion.

The composer accepts image, video and sound as independent placements. Each placement has a stable ID, source reference, editable display name, first included frame and exclusive OUT. The toolbox retains reusable original assets independently from their placements. Inserting twice creates two independent placements. Removing a placement preserves its original file and any other use of that file.

Insert pauses and captures the current playhead once, before a file picker, preview or asynchronous read. Browsing and previewing do not place an item. The explicit placement action inserts at the captured position; cancellation preserves the edit and playhead. Source cutters retain native frame units; the composition maps seconds to its 25 fps timeline explicitly.

## Controls by content type

| Content | Timeline controls | Picture controls | Sound controls |
| --- | --- | --- | --- |
| Image | Name, IN, exclusive OUT, visibility, selection, ordering and removal | Position, size, rotation, opacity, background/key settings and applicable flips | None |
| Video | Name, IN, exclusive OUT, source trim, speed, loop, visibility, selection, ordering and removal | Position, size, rotation, opacity, background/key settings and applicable flips | Mute/restore, level, fade in and fade out, aligned to source trim and speed |
| Sound | Name, IN, exclusive OUT, source trim, speed, loop, visibility, selection and removal | None | Mute/restore, level, fade in and fade out, aligned to source trim and speed |

Picture and audio settings must have the same effect in preview and rendered output. New video overlays retain their established muted default; explicitly imported sound starts at its established audible default. Earlier saved levels and timings remain unchanged. Audio OUT supports trimming at the current rate; fitting a source to OUT is an explicit mode. Still duration changes do not speed up a nonexistent animation.

All placements must be identifiable and selectable from the timeline and item list, including SxLock visual layers. Settings must open for the selected item and hide irrelevant controls. Undo/redo, saved projects, source reconnection and reopening preserve stable IDs and each item's settings.

## Specialist handoff and preservation

The shared handoff carries the exact source bytes, filename, MIME type, byte count, SHA-256, captured source seconds/FPS and an identified native checkpoint. A unique handoff opens an independent composition and preserves any existing composition workspace. A failed or incomplete transfer retains the original edit and reports the affected step.

When native camera moves, cuts or other edits exist, the handoff identifies whether its media is the original source or an actual completed render. An original-source transfer retains the native recipe but cannot claim that recipe is baked into the picture or sound. A completed render must match the current native edit before it is offered as such. No render, upload, cloud save or backup is inferred from browser staging.

Same-browser handoff staging is temporary recovery storage. Existing project storage and authenticated media routes remain in use. No credentials, temporary provider URLs or media bytes go into navigation query strings. A saved project recipe is distinct from preserved original binaries and verified cloud receipts.

AspectLock's separate engineer and reviewer completed the R42 render repair before its R43 shared-media adapter. Preserve that exact renderer and its R33 recipe. The shared adapter offers original-source choices with the complete native checkpoint; it does not offer a potentially stale render or imply native composition has been baked. Exact adapter implementation and live acceptance are separately recorded.

## Release evidence

Before release, independently review the exact changed files and record their hashes. Exercise actual image/video/sound imports, placement/selection, type-specific controls, intended phone crops, save/reopen/reconnect and representative real exports. Measure soundtrack and inserted-audio timing/levels, source boundaries, color and final-frame duration where affected. Run the protected SxLock default regressions for any change to its mixer or export path.

Record source committed, CI passed, deployed version, live browser result and physical-device result separately. Preserve previous projects, original media, existing approved control geometry and a recoverable rollback. Routine defects go to the creator for correction and independent recheck.
