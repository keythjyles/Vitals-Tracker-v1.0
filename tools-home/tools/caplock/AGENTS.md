# CapLock operating notes

R39: Insert accepts images, video and sound through the same Toolbox in standalone, saved-project and Studio contexts. Preserve typed timeline rows, image preview/dimensions, genuine still/sound-first portrait compositions, content-specific controls, and new audio Trim/explicit Fit OUT behavior. Schema11 retains sound OUT mode and sanitized specialist origin/checkpoint while reading versions1–10 unchanged. Each mediaInsert handoff has its own draft/archive namespace; same-ID refresh must restore later insertions, and the ordinary composer draft must remain intact. Keep the legacy recovery route and all source media. Read MEDIA_INSERT_R39.json and the current README before changing this contract.

R38: explicit Transparent/Sample clip can find an internal green or blue screen when scene edges are not uniform. Green screen and Blue screen directly choose the key and 0% background opacity. Ordinary import detection remains edge-only. Preserve the existing saved edit and original media; see SCREEN_BACKGROUND_R38.json for evidence and rollback.

Read the [GS video tools master plan](../../GS_VIDEO_TOOLS_MASTER_PLAN.md) and the [root operating rules](../../../AGENTS.md) before editing this app.

Assemble multiple independent caption, graphic and media placements. Keep Layer 0, source trim, the editable timeline and the existing CapLock project and export paths.

Match AspectLock for common playback, Toolbox, Scribe, opacity and keying controls. Preserve the approved built-in caption lock, local and saved-project entry, undo, draft recovery, editable tracks, and prior project compatibility.

Follow the master plan's approval process for changes to established behavior. When an approved change affects another tool or a shared contract, update the affected notes and verify those paths in the same work.

See the [CapLock behavior and release notes](README.md).

R33 uses the same **Keep**, **Replace** and **Transparent** controls as AspectLock. The background mode affects the selected visual layer and is stored with its key settings. Layer opacity is a separate control. Use the same source color match and replacement rendering in preview, local saves and caption handoffs.

R35 uses the shared insertion settings layout for placement timing, renaming and Move / size. Mark IN shifts the current placement and Mark OUT uses the established fit calculation. The Source trim button opens the existing source editor. Toolbox names and thumbnails identify imported assets. The project retains each original file reference and frame range.

R36 uses the shared **Audio** section for media insertions. It recalls the last audible level when sound is turned back on. Earlier projects keep their saved levels. The existing source-audio diagnostics and offline mix still read the selected clip. Rollback is `fee523aa67c127f233e8e6143b1f3531ac1be190`.

R37 adds frame-based audio fades at each placement edge and uses the saved envelope for both preview and MP4 export. Rollback revision `3e5b257c2601c453747bb7891087762d5958d213`.

