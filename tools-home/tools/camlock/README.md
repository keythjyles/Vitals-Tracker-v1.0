# CamLock · GS-TOOL-CAMLOCK · V1.7

CamLock performs a virtual camera move against an independently composed, locked source-video stage. The November 25, 2026 owner handoff is the implementation authority. It is a working camera engine and source-frame renderer.

## Operation

1. Load a source from the empty viewport or pull the dedicated top handle down. Device files stay original; HTTPS sources require a server that permits browser access.
2. Establish the opening composition. Drag the source, pinch to scale/rotate, or use Stage setup. Position, uniform scale, rotation, horizontal mirror, vertical flip, output aspect/dimensions and opening source timestamp save independently of the camera path.
3. Choose **Wizard** for opening composition → effect → duration. The opening values start locked and collapsed; **Unlock opening** expands and enables them, and **Lock opening** locks and collapses them again. Rotation settings also start collapsed in the wizard and their own popup; expand the row when needed. Saved compositions stay intact. The wizard sits near the top, with source length, elapsed/remaining source time and frame/time visible in its header throughout. Finish with **Arm camera** to make the viewport hot. Manual setup remains available. Settings buttons open popup cards inside the visible screen. Push / Pull offers Push in, Pull out and Hold size, an ending size in percent (100% is the opening size), time in seconds and plain speed choices.
4. Open **Direction** to choose Full, ½, ¼ or ⅛ touch sensitivity. The default ¼ turns one screen pixel of finger movement into a quarter pixel of visible camera travel. Turn **Show joystick** on for a thumb control in the lower-right picture. Its speed is adjustable from 1% to 200% of picture width per source second; it starts at 10%. Hold off-center to travel, farther for faster motion, and release to hold position while Action continues. A 12% center dead zone helps prevent drift. Arrow keys also operate the joystick. Use either direct touch or the joystick for each gesture.
5. With the camera armed, **Play** runs the video bed at normal speed without recording. **Touch the bed** to insert Action at that exact source time without pausing, seeking or jumping. Programmed movement and master durations begin at contact, then use the chosen performance speed. Touching a paused armed viewport or pressing Action also begins recording. The first finger moves the camera, so a downward direction moves the picture upward. Turn **Rotation on** before a second finger can rotate. Rotation starts off on new projects. **Snap to square** starts on and catches angles within 5° of a quarter turn; disable it for free rotation. Radial separation has no effect during Action. Removing either or both fingers does not stop Action. If the primary finger lifts, the remaining finger becomes the direction controller at its present location without a jump.
6. Lift your fingers and press Pause to navigate. Navigation preserves instructions. Starting Action at an earlier time inherits that exact camera state, retains the earlier path, and replaces its subsequent portion. Paused corrections continue the selected performance from its saved source-time origin. Touching during armed playback inserts a fresh performance at the current source time, inheriting the current pose and preserving its earlier instructions.
7. Play runs at normal speed. With touch arming on, the playing bed waits for contact to insert Action; turn **Touch starts / inserts Action** off for touch-safe review. REV toggles frame-by-frame reverse. Start pauses at the opening source timestamp. Frame buttons step one frame, or 25 on a double tap, with explicit 25-frame buttons and Go. Touch-to-Action can be disarmed without unlocking the stage.
8. Scribe uses the existing note editor, source/frame stamps, recoverable Clear, Copy, History, restore and existing shared-history connection. Its source data and current note are included in a project; the original shared history is retained separately.
9. Save stage, Save camera path and Save project download JSON instructions. Render applies the path to the entire original source by default. Under **Duration → Trim output (optional)**, enable **Trim output** and set explicit IN/OUT source seconds to shorten it; **Use entire source** clears the trim without changing the path. Export downloads the resulting video, and Share uses native file sharing when available. The output can be loaded by AspectLock, CapLock or SxLock through their existing file controls. Automatic direct blob handoff is not implemented by those general source-loading routes.

The picture itself starts flush at screen y=0. Tool identity stays below it. Pulling or tapping the overlaid top handle reveals the top menu with **Dock player** and **Unlock player**. Dock closes the menu and pins the picture at y=0; Unlock allows the player to scroll. Pulling upward closes the menu without changing the chosen dock preference. Camera touches cannot open the menu. Settings and Scribe use floating cards rather than rows hidden under the locked player.

## Camera and timing contract

- T is absolute source seconds. X and Y use viewport width and height, centered at zero. Z is relative to the locked stage's opening magnification. R is an unwrapped clockwise camera angle; the inverse camera transform moves the visible picture. Stage rotation is separate.
- No source-edge bounds, automatic fit, recentering, compensating zoom or crop corrections are applied. Outside content is opaque black.
- Enabled manual rotation is added to the inherited/programmed angle. Programmed rotation also requires Rotation on. Manual square snapping retains the unsnapped angle in each affected sample as optional `rawR`; saved poses and rendering use `r`. Snapping accounts for the stage angle and does not rewrite existing paths. The first finger retains exclusive translation authority. Primary movement rebases the rotation reference; only secondary movement changes its manual offset.
- Raw samples use the actual media currentTime, on touch events, preview frames and a 60 Hz sampling timer. The timer continues when the browser throttles preview painting. Equal-time samples retain their latest pose. No smoothing is applied; timestamp interpolation is piecewise linear with no overshoot and no angle wrapping.
- Performance rates are 1, 1/2, 1/4 and 1/8. They change operator time only. Review and rendering use 1x source time. Performance muting is separate from the saved soundtrack level/fades.
- Individual zoom and rotation durations hold their final components. Only the master Action endpoint, source EOF, explicit Pause, or leaving the active document stops Action. Leaving a hidden/background document pauses and preserves the performance for recovery.
- Rendering covers source time zero through the final source frame by default, independently of the Action opening, Action duration or last camera sample. Before/after the sampled path, hold its first/final camera pose while source frames and audio continue. Only an explicitly enabled output trim changes the output interval. The exclusive output boundary rounds up to a whole output frame. Source audio is decoded with its timestamps and re-encoded at normal speed, retaining its offset, gaps and intended level; it is not a bit-for-bit audio stream copy. Preview sound fades follow this output interval too.

## Implementation and reuse

`core.mjs` owns camera math, touch roles, trajectory branching, normalized JSON contracts and the shared scene painter. `app.mjs` owns media playback, Action lifecycle, stage setup, docking, file saving and integration. `render.mjs` reads original frames through the existing patched Mediabunny decoder, paints the saved transform and calls SxLock's independent visual-composition export hook. No screen capture or re-performance is used.

Existing Scribe/history, frame-stamp, clip-audio, player-profile and export modules are consumed without modification. The normal paths and saved projects of the existing tools are unchanged. The new app has its own draft namespace, with a separate namespace for the browser acceptance fixture. JSON saves contain source references and SHA-256, not original media bytes. Reconnecting the identical original retains the edit. Loading a different source starts a new project and retains the immediately preceding browser draft separately.

## Verification

Base/rollback commit: `7b4d955e739f08a7169bf5ec3679df9f8ba9507c`; implementation branch: `camlock-v1`.

Run core checks with `node --test tools-home/tools/camlock/tests/core.test.mjs`. The 16 checks cover independent endpoints/curves, all four performance-speed source clocks, raw interpolation, partial replacement and resumed programs, both finger roles, release/reacquisition/promotion, angle wrap, EOF, JSON preservation/validation, black space and inverse camera translation.

[Browser receipt](tests/BROWSER_ACCEPTANCE_V1.json) records a passing run against a real four-second 180×320 / 25 fps H.264/AAC fixture with gated tones. The harness is [tests/browser.html](tests/browser.html); supply `?source=/your-fixture.mp4`. It uses the production app and renderer with simulated touch PointerEvents in 320/390/430px frames. The receipt verifies:

- Stage manipulation/lock, touch/button Action, disabled navigation, both finger roles, separation isolation, primary promotion and reacquisition.
- Independent movement holds, explicit Pause, preserved navigation, continuous partial replacement and exact master endpoint.
- Original Scribe Mark frame, recoverable Clear and History, normal-speed review and reverse navigation.
- MP4 encoding of 30 frames / 1.2 seconds from source 0.4–1.6 seconds, source audio alignment and unchanged camera instructions after rendering.
- Decoded rendered-frame comparisons at three times, with mean channel error below 3/255 against the saved composition, and no recording UI in the image.
- WebM rendering with the camera completely outside the source, producing intentional black without edge correction.

A separate standalone check used the actual device file picker and native viewport drag at 1/8 performance speed. Its exported MP4 downloaded successfully. Independent FFprobe reported H.264, AAC, 180×320, 25 fps and 8 frames / 0.320 seconds for a requested 0.3-source-second Action. This is a desktop pointer check, not physical phone acceptance.

## Known limits and explicit differences

- Physical Android/iOS multitouch, long high-resolution device rendering and authenticated Scribe cloud sync are not certified by these checks. Browser WebCodecs support controls available input/output codecs. The existing audio mixer retains its 96 MiB decoded-audio limit; export uses an in-memory target. HDR input is rejected instead of silently changing its color.
- The inspected current tools do not implement the handoff's stated Play/REV double-/triple-tap conventions. SxLock has 1/10-frame taps, AspectLock and CapLock use 1/25-frame taps, and FrameLock REV is a simple reverse toggle. CamLock adopts the visual editors' 1/25-frame navigation, normal Play toggle and existing frame-reverse behavior. No triple-tap action is claimed.
- Optional smoothing is not supplied. The raw path remains the authoritative instructions. There is no screen-recording fallback.
- Save downloads instructions and Export downloads video; neither claims cloud backup. An existing original source location/reference should be retained independently. No production-media upload, source deletion or paid generation is performed by this change.

Keep previously saved JSON and all source/render files when rolling back. Remove the new entry/app or revert its commit; do not delete existing editors or clear Scribe history.

## V1.1 correction — November 25, 2026

Owner corrections: the player must lock at the top, dock controls belong in its revealed top menu, settings buttons must open popup cards, an optional question-driven wizard must guide opening/effect/duration before arming, rotation must be explicitly enabled, square snap must default on, and push/pull wording must be plain. Base/rollback is `13ba104d3cfe3f33f61a409c98ea9e452580f293`; branch `camlock-v1.1-player-dock`.

V1.1 passes 22 camera checks, including opt-in rotation, square snapping, preserved raw angles and old-project migration. [V1.1 browser receipt](tests/BROWSER_ACCEPTANCE_V1_1.json) passes 22 checks including y=0 docking, top controls, popup visibility, guided setup/arming, rotation gating, source-time correction, original Scribe, actual MP4/WebM rendering, decoded picture comparisons and audio timing at 320/390/430px. Native browser clicks also completed the three wizard questions and returned to a hot viewport. V1.0 receipts above remain historical; physical phone and cloud-sync limits still apply.

## V1.2 fine direction — November 25, 2026

The owner reports V1.1 works as intended in gentle phone testing and requests finer finger response plus a toggleable joystick. This is scoped to CamLock. Quarter sensitivity is the new default for subsequent performances, including migrated projects; previously recorded camera positions remain exact. Full, half, quarter and eighth response apply only to manual X/Y direction. They do not alter unlocked-stage manipulation, rotation, programmed magnification or existing paths. No automatic smoothing or position rounding is added.

The optional joystick shares the camera transform and records ordinary source-timed X/Y samples. Its rate follows source time, so slow performance gives more operator time without making a differently paced finished move. Deflection is proportional, circularly bounded and dead-zone adjusted. Releasing, cancelling, losing capture or focus stops joystick travel; Action continues unless its endpoint or existing document-visibility rule pauses it. Direct viewport touches cannot introduce a second translation controller while the joystick is held. The pad is an interface element and is never painted into renders. Project JSON retains operator controls; reusable mathematical paths retain exact poses without applying sensitivity again. Existing drafts migrate in place.

Base/rollback: `d1bdd9b7ba31c0e767eaaf407e386eb8e1d48a35`; branch `camlock-v1.2-fine-direction`. Keep originals and saved paths/projects if reverting. Camera checks cover quarter-pixel motion, independent rotation, source-time joystick speed at all performance rates, no drift, no-jump acquisition, unrestricted travel and saved-project compatibility. Browser checks use actual encoded video and the production renderer, including a separately recorded joystick path. [Browser receipt](tests/BROWSER_ACCEPTANCE_V1_2.json) and [release checkpoint](RELEASE_V1_2.json) separate local evidence from release verification. Physical-phone handling of the new sensitivity and joystick remains unverified.

## V1.3 wizard safety, timing and full-source output — November 25, 2026

Owner correction: opening values in the first wizard screen must stay locked unless explicitly unlocked; the wizard must sit higher; source length, elapsed/remaining time, current frame and source time must be visible beneath the video and inside the wizard; rendering must keep the full source unless trimmed. The raised wizard starts 12 CSS pixels below the visible screen top, uses the available height, and keeps its timing header and navigation accessible. Cancel restores the prior stage, settings, opening time and tentative trim.

Action and output have separate ranges. The opening timestamp still selects where camera performance begins, and Action still pauses at its own endpoint. Neither is a trim. Project `trim` is null for the entire source or an explicit `{start,end}` pair in source seconds. Old projects migrate to null without discarding any poses. Path reuse preserves the destination's trim, and clearing a trim preserves every instruction. Normal review can continue beyond the Action endpoint; Start retains its established opening-time behavior.

31 camera checks and 29 real-media browser checks passed. A 4-second / 100-frame source with Action from 0.4–1.6 seconds rendered all 100 frames, including decoded first/final-frame comparisons and synchronized audio. An explicit 0.4–1.6-second trim rendered 30 frames / 1.2 seconds with the matching source-audio offset. The browser also verifies locked defaults, explicit unlock, cancellation recovery, raised cards at 320×640 / 390×844 / 430×844, live wizard clocks, fine touch and joystick movement, Scribe, MP4/WebM and original paths. Native browser clicks confirmed unlock/relock and cancellation. Physical Android/iOS and authenticated Scribe cloud sync remain separate.

Base/rollback: `18d6b6ddd99d4c449be6354748776b2868d33548`; branch `camlock-v1.3-wizard-full-source`. Keep original media and project/path JSON. Reverting to an older client restores its earlier path-length render behavior and does not understand explicit output trims; retain the V1.3 project for recovery. [Browser evidence](tests/BROWSER_ACCEPTANCE_V1_3.json); [release checkpoint](RELEASE_V1_3.json). Commit-specific release verification is recorded in the release pull request.

## V1.4 collapsed opening and rotation — November 25, 2026

Owner request: keep the opening parameters locked and collapsed, and collapse rotation settings. Opening settings now enter as a compact collapsed row in both Wizard and the manual Opening composition popup, with Unlock opening always reachable outside the row. Unlock expands/enables the fields; relock collapses/disables them. Expanding a locked row for inspection does not unlock it. Rotation enters collapsed in both the Effect question and the dedicated popup; its disclosure arrow remains visible. Returning to these panels resets their open state. Values, paths, source timing, original media, rendering and Scribe remain intact.

31 existing camera checks passed. Focused native-browser checks with an actual video verified locked/hidden opening fields, explicit unlock, relock/collapse, folded wizard rotation, deliberate rotation expansion, and folded dedicated rotation/manual opening cards. Media export was not repeated for this interface-only change. [Focused receipt](tests/BROWSER_ACCEPTANCE_V1_4.json); [release checkpoint](RELEASE_V1_4.json). Base/rollback: `e672f23722c6896d7abc2f1b6a00453dadc6fd48`; branch `camlock-v1.4-collapsed-settings`. Preserve all source media and saved projects/paths.

## V1.5 armed Play and contact insertion — November 25, 2026

Owner direction: when the player is armed and Play is pressed, insertion happens on video-bed contact. The playing viewport previously rejected touches. Play now leaves all camera instructions intact and displays ARMED · TOUCH TO INSERT. Bed contact starts the same Action controller at the current media time, without a seek or playback restart. Action-button and enabled-joystick entry during playback use that controller too. Disarmed playback ignores camera touches. Settings/wizard guards and stage locking remain in effect.

A live insertion gets its own absolute source-time `origin` in segment metadata. Its independent zoom, rotation and master durations start there, including beyond the opening performance's former endpoint. The opening composition and its source timestamp stay unchanged. A paused correction inherits the selected segment's origin and exact pose, preserves the earlier path and replaces only its subsequent portion. Legacy segments without origin use the existing opening timestamp. JSON projects and reusable paths retain origins for continued editing; render still consumes exact recorded T/X/Y/Z/R, preserves the whole source unless explicitly trimmed, and never paints interface indicators.

35 camera checks and 31 real-media browser checks passed. Armed Play left the path untouched; contact at 2.136154s inserted a full 1.2-source-second Action ending at 3.336153s, with zero seek/pause events at insertion, no pose jump, and unchanged opening timestamp. Disarmed touches left playback/path intact. The existing source-frame, full-source/trim, synchronized-audio, Scribe, fine-direction and MP4/WebM checks also passed. Native browser Play showed the armed status and direct bed contact changed Action to Pause. [Browser receipt](tests/BROWSER_ACCEPTANCE_V1_5.json); [release checkpoint](RELEASE_V1_5.json). Physical Android/iOS and authenticated Scribe cloud sync remain unverified.

Base/rollback: `da104a17ae4119f3bc8f04401b4fa88a2dc28926`; branch `camlock-v1.5-play-touch-insert`. Preserve original media, all raw paths and V1.5 project files if reverting. Earlier clients can render saved poses but do not understand the origin of a newly inserted performance when resuming edits.


## V1.6 duration bounds and movable controls — November 26, 2026

Loading a new source prepopulates Action length with the available source time. Its maximum follows the selected insertion origin. A typed duration above that maximum clamps to the available time; a deliberately shorter duration is retained. Recovered settings are bounded without changing recorded poses or segments. Camera, zoom and rotation remain independent and the output still covers the entire source unless explicitly trimmed.

Duration now includes an editable **Insert frame** and **Use current frame**. Choosing an insertion frame positions the source and starts the next Action there, preserving the opening composition and prior instructions. Play shows **Pause** while the bed runs, including during Action; pressing it pauses the performance. Frame navigation stays disabled during Action.

Drag the settings card by its heading or gold grip. The grip also supports arrow keys. The card stays within the visible viewport, remains scrollable and returns to its normal position when closed. Reopening the wizard restores its raised placement. Font sizes retain the compact editor styling.

Verification: the existing source, path, Scribe, live insertion, phone-width and MP4/WebM checks plus new duration/frame/drag checks; Node timing/recovery checks are in `tests/duration.test.mjs`. [Release receipt](RELEASE_V1_6.json). Source/rollback baseline: `a235974a0b52a25de31c094fe988feb4182470f4`. Physical phone testing and authenticated Scribe cloud sync remain separate.

## V1.7 Insert stays at the playhead — November 26, 2026

**Insert** in the right rail pauses at the current frame and opens the camera effect and duration questions. Insert frame is filled from that position. Arming holds the same playhead; the next Action starts its own source-time origin there. The full Wizard also holds the current frame throughout setup and arming. Neither route seeks to the saved opening timestamp. Start and an explicit opening-time edit retain their deliberate navigation behavior.

Cancel restores settings. If the source stayed at the captured point it performs no seek; if the operator deliberately navigated while editing, cancellation returns to the captured point. The original opening, raw path, source video and full-source rendering are preserved.

38 Node checks and 36 real-media browser checks passed. At F30 / 1.2 seconds with a distinct 0.4-second opening, both Insert and Wizard reported zero seek events through setup and arming; Action started and set its origin at 1.2 seconds. During Play, Insert paused at 1.921617 seconds and cancellation held that exact time with no seek. Existing camera, Scribe, phone-width and actual MP4/WebM output checks passed. Physical phone testing remains separate. [Receipt](RELEASE_V1_7.json). Base/rollback: d3775df2bddc29be3a5251b90c897f8d09314e4d.

## V1.8 — shared media insertion

Camera move retains the native camera-action setup. The separate Insert media action opens the existing composition timeline for images, videos and sounds. Choose a current completed camera render to retain the visible treatment, or deliberately choose the unchanged original with its camera-project checkpoint. Capture occurs at the paused source position; rendered time is relative to any output trim. Neither choice replaces the camera project or uploads media. See [the shared insertion contract](../../shared/MEDIA_INSERT.md).
