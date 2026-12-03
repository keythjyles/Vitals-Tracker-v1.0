# FrameLock operating notes

Read the [GS video tools master plan](../../GS_VIDEO_TOOLS_MASTER_PLAN.md) and the [root operating rules](../../../AGENTS.md) before editing this app.

Inspect and trim the original video at native source frames. Preserve the established source notes, AnchorLock relationship and trim/export routes.

The shared player can open the existing Scribe notes from its frame and file readout. Keep source bindings, note history, and trim marks recoverable through handoff.

Follow the master plan's approval process for changes to established behavior. When an approved change affects another tool or a shared contract, update the affected notes and verify those paths in the same work.

See the [shared player contract](../../shared/COMPACT_PLAYER.md).

v1.4.11 puts Clear, Copy and Mark frame below the note field. History, Save TXT and Done appear in the second row. Rollback revision `3e5b257c2601c453747bb7891087762d5958d213`.

v1.4.12 adds Insert media into the existing composition timeline. The original native-frame source and paused position are transferred with trim, repeated-frame and Scribe checkpoints. This original-source route does not pretend pending frame/trim edits were rendered; retain the source tab and use its actual rendered derivative when needed. Existing Insert frames continues to mean frame repeats. See [the shared contract](../../shared/MEDIA_INSERT.md).
