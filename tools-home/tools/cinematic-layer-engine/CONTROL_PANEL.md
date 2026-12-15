# GS Cinematic Layer Engine · Control Panel R1

The operator opens a real web application connected to the local CPU engine.
Loading, analysis, current-frame preview, five-second playback and native MP4
export execute real jobs. There are no generated actors or artwork controls.

## Operator workflow

1. **Load accepted video**, or reopen a preserved bed. Every distinct SHA256 gets
   a separate project. The application checks actual packet timestamps and
   refuses unsupported variable or offset frame clocks rather than retiming.
2. Initial analysis runs the existing RVM/depth/SAM2/background pipeline once.
   Subsequent changes reuse the masks, depth and coherent scene. The status shows
   when analysis is ready. A restored verified scene pointer is relocated within
   its supplied cache, never followed to an arbitrary external scene.
3. Choose **Intimacy**, **Conviction**, **Revelation**, **Reflection**, **Emotional
   isolation**, **Resolution** or **Combined cinematic**. Control and conventional
   push remain available for comparison. Adjust the large sliders or their
   numerical fields. Strength controls movement; focus and lighting remain
   independently adjustable. Undo/Redo restores settings and cues.
4. Seek an exact source frame. Current-frame pictures update at 360×640 for the
   Courage bed. **Play 5-second preview** renders a real motion window from that
   source position using the *whole performance's* movement progression. Original
   and treatment views share that source clock. Stale results cannot auto-play
   after a new edit. Pending frame jobs are coalesced; completed results are cached.
5. Automatic cue timing estimates emphasis from silhouette movement and source
   audio energy. It does **not** infer emotional meaning or transcribe the film.
   Each suggested marker has its evidence, integer source frame and transition.
   Edit it to create a manual override, add a marker, disable automatic timing,
   restore suggestions or remove a marker. Zero transition means immediate at
   that source frame. Responses offer background emphasis, approach and return
   to the preset look; movement settles using Advanced → Movement settles at.
6. **Render finished video** captures an immutable settings snapshot, uses every
   original frame at the native dimensions and source cadence, then checks the
   encoded result. The shorter source dimension must be at least1080 pixels.
   Each output gets its own numbered MP4, recipe, trace and technical QA record.
   Download the actual MP4 and exact recipe under **Finished renders**.

Advanced settings holds layer travel, composition, anchor, acceleration, settle
and environment focus. Source margins adjust conservatively for pullbacks and
reframing. Presets can be combined and saved by name. Presets omit footage-specific
cues; projects preserve cues bound to the exact original SHA256.

The accepted performance and original audio are locked in the backend. A request
cannot replace an original, edit its timing, add an audio mix or supply arbitrary
protected renderer fields. Full exports retain the source AAC stream. Preview
playback is muted; the owner will replace sound with the existing composed score
in a separate production pass. No sound design or artwork generation is included.

## Start the application

Use the engine installation in README.md, including the pinned models and SAM2.
The panel adds FastAPI, Uvicorn and SciPy from requirements.txt. FFmpeg/FFprobe
must be on PATH. No Node build or CDN is needed for production.

```bash
python control_panel.py --data /durable/gs-cinematic-panel \
  --models /durable/models --cache-root /durable/analysis
```

Open `http://127.0.0.1:8080` on that workstation. To preload an accepted bed and
its already-completed analysis, add:

```bash
  --source /durable/family/originals/26206.mp4 \
  --cache /durable/analysis/475dc5cb74c3c3d2_7d65f9c07a25
```

The default binds loopback. A trusted local production network can run the same
server with `--host 0.0.0.0` and reach its workstation address from a phone.
This application is intended for a local worker or an existing authenticated,
owner-only reverse proxy. It supplies no public Internet authentication layer.
Do not expose its media/job API publicly. No new paid hosting was provisioned.

The development command in package.json is used by the managed preview daemon;
the daemon supplies its own loopback host/port. This session's preview is temporary
QA execution, not an always-on hosted service or proof of a physical Android run.
The worker must be running for analysis, previews and exports.

## Preservation and recovery

Point `--data`, `--models` and `--cache-root` at durable production paths. Under
data, each source SHA prefix contains its read-only original, source-bound project
draft, immutable job journal, previews and numbered final renders. Named presets
are in data/presets.json. A saved draft is a local checkpoint, not a cloud receipt.
**Download project** preserves editable settings/cues; restore requires the same
original SHA. Copy the complete data directory and analysis cache for recovery;
do not commit footage/models/runtime state into the code repository.

Native submission intent is saved in the browser before sending. A transport
failure is reconciled by the same request ID, including after a code upgrade.
Reload reconnects that exact intent; it cannot silently bind different settings.
Worker restart marks unfinished jobs interrupted and retains their files. A new
preview attempt uses a new immutable path. Finished render history cannot be
evicted by preview activity. New final attempts retain prior partial versions.

Server startup binds loaded Python hashes. New work fails clearly if those files
change; restart the worker to adopt a new version. Jobs check analysis fingerprints
before and after rendering. Recipe sidecars include the engine and panel runtime,
actual scene/mask/depth fingerprints, effective settings and original source SHA.
Old R1 recipes still require their pinned original engine for exact replay.

The existing GS source/cache/rebuild family and its native saved-file receipts
remain the recovery authority for Courage. The separately recorded Drive family
Trash recurrence remains unresolved; this panel does not retry those operations.

## Accessibility and validation

Native HTML controls support keyboard and screen-reader navigation, visible focus,
large touch targets, numerical entry and spoken slider values. Text size offers
100/120/140%. Contrast is high; Advanced starts closed. Comparison, seeking and
cue editing require no gesture. Reduced-motion preferences disable UI animation;
the explicit video play command remains under operator control.

Acceptance checks use real uploaded/cache-bound footage and the actual engine:

```bash
python tests/control_panel_acceptance.py
```

The recorded run also tests320/390/430px layouts,140% text, cue keyboard focus,
undo, comparison and real native rendering. Physical Android/TalkBack has not been
observed. Artistic readiness requires independent inspection of the exact output,
including difficult beard/hand frames; a technical check is not artistic approval.
