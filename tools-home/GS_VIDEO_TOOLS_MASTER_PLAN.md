## December4,2026 — dedicated production Audio Mixer

Extend the existing Mixer, preserving the protected SxLock player and engine. Automatic speech ducking starts OFF; manual passage reductions include silent narration gaps. Layer and channel masters remain independent of project-time progression. Reuse established gain/timestamp/export helpers for preview and final render, with portable source-bound recipes and same-browser crash recovery. See [Mixer v3 operation](tools/mixer/README.md) and exact review/release evidence. No new site, persistent worker, cloud service, paid processing or media release is implied.

## December 3, 2026 — SxLock song-section controls

Owner requests Bent Nails as an underlay beneath five lessons, with flexible source start/end and direct selection playback without speed changes. SxLock R50 exposes native source seek, independent source IN/OUT, source/selection playback and optional natural source OUT in the sound settings card. Its Trim to video end uses the original video's end at the current rate. Source marks never move the timeline insertion. Explicit Fit and rate controls retain their existing purpose; ordinary underlays keep the current composition cutoff. Original source media, earlier projects and R49 timestamp-preserving mixer/renderer behavior are retained. See [SxLock operation](tools/sxlock/README.md) and [release evidence](tools/sxlock/SONG_SECTION_R50.json).

# GS video tools master plan

## December 3, 2026 — media insertion alignment

The existing AspectLock repair team subsequently completed R42 with independent render and delivery verification. R43 supplies the final shared Insert media adapter after that completed repair, preserving its renderer, native overlay flow and R33 recipe. The alignment now carries original bed/overlay bytes, clock and native checkpoint into the common timeline; it does not offer a stale render. See the exact per-tool and integrated release receipts for actual CI/deployment state.

Keyth directed an audit of every tool and consistent insertion of image, video and sound, with every placement visible and editable on the timeline. Use the [shared media insertion contract](shared/MEDIA_INSERT_CONTRACT.md) and [dated audit](audits/MEDIA_INSERT_AUDIT_20261203.md). CapLock supplies the existing multipurpose composition model; SxLock keeps its accepted player, sound and recording controls. Specialist tools retain their native purposes and offer an explicit media-composition handoff that preserves source bytes, playhead and native edits. AspectLock's completed render repair and original engineering/QC provenance remain preserved. Candidate implementation, actual export checks and deployed acceptance must be recorded separately.

## Objective

Build a phone-first production system that can repeat the same editing and motion-graphics method across dozens of elements per chapter and hundreds across the series. Keyth can supply copy and exact frame cues. The operator can build, insert, verify and deliver the graphics in the established bed. Keyth can also open local sources and place an animation directly when desired.

Use SxLock's established player for the tasks all video viewers share. CapLock and AspectLock should feel like the same equipment when loading files, finding a frame, taking a note, or setting up an overlay. Each tool has its own editor and job.

| Tool | Job | Source notes |
| --- | --- | --- |
| CamLock | Perform a touch-directed virtual camera move against a locked stage; save source-timed instructions and render the original. | [CamLock](tools/camlock/AGENTS.md) |
| AspectLock | Frame one animation against a bed, key its background, and set its source trim, scale, placement and timing. | [AspectLock](tools/aspectlock/AGENTS.md) |
| CapLock | Assemble and adjust multiple editable caption, animation, image, video and audio layers on a composition. | [CapLock](tools/caplock/AGENTS.md) |
| SxLock | Place effects, record and mix sound for an edit. Its player and Scribe are the reference for shared controls. | [SxLock](tools/sxlock/AGENTS.md) |
| Clipper | Mark and save named cuts from a source, including numbered caption components. | [Clipper](tools/cliplock/AGENTS.md) |
| FrameLock | Inspect and trim source frames and record frame notes. Preserve the established FrameLock/AnchorLock workflows. | [FrameLock](tools/framelock/AGENTS.md) |
| MotionLock | Prepare intentional camera motion and B-roll placement with its motion timeline. | [MotionLock](tools/motionlock/AGENTS.md) |
| PreviewLock | Open and review the identified saved asset, take notes and hand it to the next editor. | [PreviewLock](tools/previewlock/AGENTS.md) |

The [tool registry](TOOL_REGISTRY.md) documents entry points, versions and render paths. [Studio](tools/studio/GS_STUDIO_MASTER_HANDOFF_2026-10-31.md) retains project identity across native phases. [WavLock and Sound Scrubber](tools/GS_TOOL_REFINEMENT_INDEX.md) have their own audio workflows and change history.

## Shared editing behavior

- Keep compact right-hand transport and accessible Files/Photos access. When media is loaded, put the filename and frame/time/fps readout at the bottom of the player. Open Scribe from its own section in AspectLock. Reuse the real SxLock behavior and shared components. Capture the source and the paused frame with each note. Keep existing note history recoverable. Put **Clear**, **Copy**, and **Mark frame** together directly below each Scribe note box. Put the available secondary actions in a smaller row.
- Keep a clearly named **Scribe** button beside the SxLock player readout, as the other video tools do. It opens the original note editor directly below the player, including when another section is docked. Restore an open Scribe after reload; honor an explicit Hide. Upgrade old hidden Scribe docks without an open/hidden preference to visible access. Preserve note history and keep other modules collapsed on launch.
- WavLock has a short audio waveform with pinch zoom, panning and controls underneath. Open device audio from the empty waveform, then use the pull-down picker for another source. Saved WAV cuts appear beneath the player and can reopen for playback, trim edits or renaming. Shared Scribe also sits underneath and records the clip name and IN/OUT seconds with **Mark time**. History can restore that selection when its source is open.
- Put **Start** at the top of the main transport and **Play** directly below it. Start pauses at the first source or composition frame. Play toggles playback.
- AspectLock and CapLock should use the same terms and controls for Toolbox, frame navigation, background color, and layer and background opacity. A single step moves one frame. A double-tap on a step button moves 25 frames from the starting frame. Dedicated 25-frame controls and numeric frame entry make the same moves available without a gesture. Keep pinned sections and temporary view state separate from the edit.
- **Insert** in the right-hand controls pauses at the current frame and opens the existing Toolbox for placement. The **Toolbox** control below the player gives access to the same clips.
- AspectLock, CapLock and SxLock visual insertions use the same settings box. Keep the current timeline frame, editable IN/OUT and Mark IN/OUT near the top. Mark IN moves the insertion. AspectLock recalculates OUT from the full selected source span at its current rate. Typing or marking OUT fits the selected source span to the new end. The yellow dashed outline and resize handle remain reachable from the player while editing. Keep device media identifiable by thumbnail and an editable display name in the Toolbox.
- Put a collapsed **Audio** section in visual insertion settings. New video overlays start with **No sound**. **Sound on** restores the last audible level. Use the same volume slider, percent field and 5% steps in each editor. Keep the clip's sound aligned with its placement and playback rate in preview and export.
- Provide separate **Fade in** and **Fade out** durations in clip Audio. The fades follow the placement's IN and exclusive OUT. In AspectLock give the bed its level and fades in **Bed settings → Audio**.
- Give AspectLock's bed and visual insertion separate **Picture fades** and **Audio** sections with independently adjustable durations. Apply both in preview and export.
- Keep the AspectLock file picker to filenames and compact selection controls. Load a single preview when requested. Show down arrows on collapsed AspectLock sections and up arrows when expanded.
- Show **Mix cues** under SxLock's Mixer. A cue captures the timeline position and can set the bed, Effects, or both. Use a zero transition for an immediate change. A timed ramp starts from the channel's level at the cue. Save cues with the edit and apply them during playback and export.
- Identify whether a frame belongs to the source or composition. Chapter 3 and the AspectLock/CapLock composition clocks use 25 fps. Native source cutters retain the source frame rate. IN is the first included frame. OUT is the first clear frame. When a timestamp and an F-number disagree in a production cue, use the F-number.
- AspectLock's blue outline shows the bed extent. The fixed viewport is the exported picture. Shade material outside the viewport so it is visible while placing a layer. Pan, zoom or resize the editor view separately from any change to the bed or animation. Make the reset choice clear so a user can start fresh or keep the bed and clear its insertion.
- Use **Keep**, **Replace** and **Transparent** for a clip's background in CapLock and AspectLock. Set a replacement color with the common color wheel. Use separate percentage controls for layer opacity and background opacity. Read 0% as transparent and 100% as opaque. Match framing, keying, opacity and audio timing between preview and export. Keep tool identity and release visible.
- Preserve originals, saved placement and cut recipes, and earlier review versions. Follow the repository's asset-storage and review procedures. Use descriptive names and a source/index record so the active asset is identifiable by more than a screenshot or a download timestamp.

## Field Guide graphics method

1. Build the completed hold frame first. Use the established sharp warm-ivory main type, bright metallic gold accents, measured row sizes and center alignment. Keep gold connectors and their rules optically consistent with each other. Center each rule between the visible edges of the adjacent large words and leave both vertical and horizontal padding. Over a speaking shot, the first row sits over the apron flame when that is the cue, with the face clear. B-roll can use a centered top-down layout. Use the chapter or shot-specific placement.
2. Animate back from that layout. Reveal the whole phrased group in a quick stagger using short, alternating in-frame slides and simultaneous fades. Where a lean is called for, animate individual glyphs after landing and retain the row's alignment. Keep the completed group readable through the hold. Apply individual row cues when supplied. Use audio alignment when Keyth specifically asks for it.
3. Place the group on the established video bed at the supplied frame. Use an exclusive OUT and check the first visible frame, a held frame, and the first clear frame. Save useful transparent elements as separate assets with a rebuildable recipe. Offer an episode-length graphics-only alpha pass with the same time origin and frame rate when the episode is complete.
4. Use the scene-card layout for the closing build. The title lands over the footage and stays in place as it fades to the dark card. The divider, star, Field Guide name, chapter and subtitle complete the card. Follow the current frame cues and the approved final hold for the edit.

Keep the template reusable for multi-line groups, graphic-only inserts, and later chapters. Pick the rendering method that reproduces the approved design and timing reliably. A form or batch run is a way to send the same cues to the established procedure.

## Change approval and recovery

1. Start with the latest user direction, this plan, the relevant app notes and the current source. Confirm the active release, branch and saved edit before touching production. Identify the problem, affected tools, evidence, and recovery or rollback point.
2. An explicit user request authorizes the scoped work it describes. Routine implementation choices, reproduction, validation and repairs that restore the agreed behavior can proceed within that scope. For a proposed departure from the agreed behavior or an expansion into another tool, show the user a concrete change with its effect on the existing workflow and get approval for that change. Record the decision with the affected revision. Carry forward existing approval rules for releases, publication and paid media.
3. Check all consumers when a proposed change touches shared player code, timing semantics, an export path, project or asset storage, or API handoffs. Update this plan, the affected app notes and the registry or relevant contract in the same change when the system's agreed behavior changes. Preserve and test recovery of saved edits created under the previous version. Leave one-off media directions in the project recipe.
4. Keep unfinished changes in an identifiable branch or draft. Record why the change exists, the base and head, the actual tests run, open failures, asset links, and the precise next action. Retain local recovery, original media and usable earlier releases. Check mobile layout and actual frame, color, audio and saved-project behavior where the change affects them. Record repository, test, live deployment, and owner-device evidence separately.
5. Read and act on branch test failures during the work. Use the run log for diagnosis and include its link in the checkpoint. Raise a user alert when the live workflow is affected or a specific user decision is required. Give the impact and next action. Keep development-test diagnostics in the PR and handoff.

See [root operating rules](../AGENTS.md), [AI onboarding](../AI_MUST_READ.md), and the [shared player contract](shared/COMPACT_PLAYER.md) for the existing system instructions.


## CamLock V1.0 — November 25, 2026

Owner handoff authorizes a new touch-performance camera tool alongside the existing editors. CamLock keeps the stage separate from source-timed T/X/Y/Z/R instructions, permits black space, and branches only the subsequent path when Action resumes. First finger directs, second rotates; lifting the primary promotes the remaining finger without a jump. Programmed zoom/rotation have independent endpoints; master Action duration controls the stop.

The new adapter consumes the existing Scribe/history, clip audio controls, pinned decoder and SxLock offline export engine without modifying them. Exports render source frames, then download/share as separate files. Tools R4 and both manifests register the new entry. Save stage/path/project downloads remain distinct from media render/export and cloud backup.

Implementation branch: `camlock-v1`; base/rollback: `7b4d955e739f08a7169bf5ec3679df9f8ba9507c`. See [operation, test receipts and limitations](tools/camlock/README.md). Browser tests use real encoded source media and simulated touch at 320/390/430px, plus standalone native pointer input and an actual MP4 download. Physical Android/iOS and authenticated Scribe cloud sync are separate. No original media or existing editor source is changed.

## CamLock V1.1 — owner interface corrections

The picture docks at screen y=0 with tool identity below it. The overlaid handle reveals a top menu containing Dock player and Unlock player; explicit unlock and temporary menu reveal are independent. Settings buttons open floating cards over the visible screen. Wizard is optional and asks opening composition, effect and duration before making the viewport hot. Push / Pull uses direction, ending percent, seconds and plain speed descriptions. Rotation must be enabled before secondary-finger gestures or its programmed component operate; square snapping defaults on, can be disabled, and preserves unsnapped angles. Existing saved paths remain intact. Base/rollback: `13ba104d3cfe3f33f61a409c98ea9e452580f293`. See [V1.1 verification](tools/camlock/RELEASE_V1_1.json).

## CamLock V1.2 — fine touch direction and optional joystick

Owner testing finds the camera model working and requests finer manual direction. CamLock adds Full/½/¼/⅛ touch response, with ¼ as the default, plus an optional proportional thumb joystick in its Direction popup. Sensitivity affects new manual X/Y only. Joystick travel uses source seconds and stops on release while Action continues. Existing recorded paths, separate stage transforms, opt-in rotation, Scribe and shared production editors remain intact. Base/rollback: `d1bdd9b7ba31c0e767eaaf407e386eb8e1d48a35`. [Operation and verification](tools/camlock/README.md).

## CamLock V1.3 — safe wizard and whole-source output

Owner direction locks the first wizard screen unless explicitly unlocked and moves its card near the top. Source length, elapsed/remaining time and current frame/source time remain visible in both player and wizard. Render the entire source with the recorded treatment by default. Only explicit output trim IN/OUT may shorten it; Action opening/duration and the last path sample do not trim. Hold endpoint camera poses while the source continues. Keep original media, exact paths, cancellation recovery and all shared/adjacent tool code intact. Base/rollback: `18d6b6ddd99d4c449be6354748776b2868d33548`. [Operation and evidence](tools/camlock/README.md).

## CamLock V1.4 — collapsed settings

Opening parameters start locked and collapsed in Wizard and the manual opening card. Keep Unlock opening outside the disclosure; unlocking expands and relocking collapses it. Rotation settings start collapsed in Wizard and their dedicated popup. Preserve all values, source timing, mathematical paths, whole-source rendering and shared tool code. [Evidence and rollback](tools/camlock/RELEASE_V1_4.json).

## CamLock V1.5 — armed bed-contact insertion

Armed Play runs the source normally and records nothing until video-bed contact. Contact inserts Action at the current source timestamp without a seek, restart or pose jump; programmed and master durations start at contact. Keep each segment's absolute origin for paused correction and saved-project/path recovery. Preserve the opening composition/timestamp, all earlier camera instructions, whole-source rendering, audio and existing tools. Disarmed touches leave review unchanged. [Verification and rollback](tools/camlock/RELEASE_V1_5.json).


## CamLock V1.6 / SxLock R48 — editable timing and movable panels

The November 26 owner request covers CamLock's duration and the pictured SxLock Toolbox/effect controls. CamLock prepopulates Action length from available source time, clamps it to the insertion origin's remaining time, exposes an insertion frame and keeps Pause usable during Action. Existing path, opening and rendering contracts remain intact.

SxLock presents insertion IN/OUT, source trim and item speed. Moving IN preserves the span. Audio OUT defaults to Trim at current speed; visual OUT retains its prior Fit source to OUT default. Each can explicitly choose the other behavior. Changing speed recalculates OUT from the selected source span. Source trim and rate are saved independently from the original media; preview, video export and WAV share the sound mapping. Toolbox provides direct settings for every placed sound as well as visual layers, compact filenames and real preview Play/Pause.

Only these two tools consume the new panel-drag helper. Drag by the heading/grip or move the grip with arrow keys. Constrain cards to the visible viewport and reset their position on close so the wizard reopens high. The locked player profile and other adapters remain unchanged. [CamLock receipt](tools/camlock/RELEASE_V1_6.json); [SxLock receipt](tools/sxlock/INSERTION_CONTROLS_R48.json).

## CamLock V1.7 — Insert captures the current playhead

Owner report: selecting insertion can return the playhead to zero. Remove setup/arming seeks to the opening timestamp. The explicit Insert control pauses/captures the current position, prepopulates its frame and opens effect/duration settings. Wizard keeps its selected position too. Arming keeps that playhead and marks the next Action as a fresh insertion origin. Cancelling unchanged selection does not seek; deliberate source navigation and the opening composition remain independent. Preserve existing paths, original media and full-source output. [Evidence and rollback](tools/camlock/RELEASE_V1_7.json).

## SxLock R51 / Audio Mixer 2.8 — visible end times and working master levels

Show original video EOF, source duration and insertion OUT in seconds at the affected controls. Put mix playback beside channel levels and selection audition beside insertion volume. Original video sound is the flattened bed; Added music & effects groups inserted audio and enabled inserted-video sound; Live recordings remains microphone takes. Channel masters attenuate all timeline cues and per-item levels in preview and export. Optional saved cue baselines and legacy visual-cue behavior retain the original combined sound on opening earlier projects. Trim to video end retains rate and selected source bounds; a shorter source is never stretched. Audio Cue Mixer retains its recipe-only export. Preserve the locked shared player, recording, original files and recoverable edits.

## December 6, 2026 — Owner-directed Overlay Studio R1

Keyth supplied a complete Gemini Transparent List Overlay Studio source and directed adding it to Vitals Tracker Tools if working. This scope adds one standalone specialist and a Tools menu entry; it does not change production videos, protected SxLock/shared engines, current task owners, worker schedules or backend services. `tools/overlay-studio/upstream.html` preserves the supplied source exactly. Native exports must be checked using actual decoded bytes; MIME support alone does not prove alpha. Portable JSON recipes preserve settings, and the existing unchanged shared Insert media module carries a completed current overlay plus its recipe to CapLock. See `tools/overlay-studio/README.md` and `RELEASE_R1.json` for tested behavior, release evidence, limits and rollback. Base/rollback: `d16287c19278d443e3e483e10b90d5a3641167a4`.

## December 6, 2026 — Overlay Studio R2 refinement

Owner directly requests individual line cue timing with a paused video bed, preview speed, single1/double25 frame steps, grid/free unlocked overlay/bed movement and resize, AspectLock-style X/Y controls, shadows, independent title/list sections, variable list length, collapsing sections and Scribe. R2 uses the existing shared frame-step and Scribe modules without altering them; it preserves R1 recipes/centered geometry, original source and the pinned transparent frame encoder. Bed picture/sound remains a timing reference excluded from overlay exports. Section disclosure state and preview speed stay separate from the production treatment. See `tools/overlay-studio/README.md`, independent review and `RELEASE_R2.json` for exact behavior, test/deployment evidence and scope limits. No production media, provider release, persistent worker, schedule or adjacent engine changes. Scoped rollback: `04ce7c5aa70b0f5b8758debe358abaefabea453c`.

## December6,2026 — Thumbnail Studio R1

Owner supplied a partial Gemini image-thumbnail editor patch and requests optimized viewing. Add isolated still-image Thumbnail Studio and an existing Tools menu/catalog entry. Preserve independent multiline headline formatting, photo/graphic sources, grid/free placement and opacity; verify clean full-resolution PNG/JPG and portable embedded-original projects/recovery. Large preview, collapsible sections, Expand/Clean view and small/crop checks serve phone viewing. No shared engine, existing media, worker, schedule, backend or social-release change. Source/rollback baseline ada9968e3b4b0f608f11a499eeaed5fc9158a698. See tools/thumbnail-studio/README.md and RELEASE_R1.json for actual review, tests and deployment evidence.

## December 6, 2026 — Overlay Studio R3 user guide

Owner requests a full user guide in the tool. R3 adds a header User guide button, a pausing native dialog with the same-origin complete reader, and a full-page reading/printing link. Eighteen sections cover actual controls, frame timing, video reference, geometry, shadows, Scribe, exports, CapLock, recovery, worked example, troubleshooting, limits and agent operation. It preserves the R2 production recipe schema/recovery keys, original source, media and protected/shared engines. See `tools/overlay-studio/guide.html`, independent guide review and `RELEASE_R3.json` for exact coverage/checks/deployment. Scoped rollback: `4b5d989d1b6ef3ed53519cbfe2b2949e51ac621b`.
