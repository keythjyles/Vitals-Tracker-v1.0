# SxLock export regression

Requirements: Node 24, Playwright 1.62.1 with Chromium, Python 3.12, NumPy, SciPy and FFmpeg/FFprobe. CI uses only generated public fixtures; no owner media, browser project, credential or paid service.

```bash
python tools-home/tools/sxlock/tests/make_fixtures.py /tmp/sx-media
DATA_DIR=/tmp/sx-media node tools-home/tools/sxlock/tests/media-regression.cjs
python tools-home/tools/sxlock/tests/measure_regression.py /tmp/sx-media
```

Set `PLAYWRIGHT_MODULE` and optionally `BROWSER_EXECUTABLE` when using a managed runtime. The browser driver runs the shipped engine, `placeSource`, frame placement, real file input, export handler and file download. It uses the original soundtrack and independent effects; file comparison is performed separately with FFmpeg, not inferred from UI status.

Checks: no-op C; single D; multiple E; overlapping F; F863 G; moved/deleted cues; export/reimport H; cancellation/retry; source 44.1 kHz; a positive audio PTS offset; 30→25 fps conversion; full-range BT.709; 1000-frame count, exact encoded video payloads, byte-identical no-op/repeat export, and decoded speech correlation around start/middle/chunk boundaries/F863/end. Effects occupy 2.7 kHz; speech timing is independently measured below 1.5 kHz so the intentional additions do not invalidate the comparison. Allowed audio timing error is at most two samples, approximately 0.042 ms.

Optional `TEST_BASELINE=1` compares the original SxLock capture and unchanged AspectLock. Put the selected baseline SxLock HTML/JS under `<DATA_DIR>/baseline/tools-home/tools/sxlock/`; other unchanged dependencies fall back to the checkout. `BASELINE_ONLY=1` runs just this control. It disables the AspectLock overlay by moving its start beyond the test, preserving the same base frame. A desktop codec result is not an Android codec result.

Physical Android playback/native AAC, sharing and the historical red cast still require owner-device verification. CI/browser emulation does not establish those facts.

R26 adds a 30fps source with audio ending before video. A copied soundtrack is checked against its own source end and must remain packet-copied. Required video conversion uses one sequential timestamp iterator; this retains colour and timing while avoiding repeated GOP decoding.

The shared full-range alpha WebM fixture uses fixed color patches and a transparent strip, independent of browser capture. Both SxLock and CapLock exercise the same decoder with it. The SxLock test compares the HTML-video preview to the decoded VideoFrame (MAE≤0.1) and the finished H.264 display (mean channel bias≤1.5/255 and MAE≤4). FFprobe verifies range, matrix, transfer and primaries. CapLock checks matched color patches after two compositing passes.

R27 adds `node tools-home/tools/sxlock/tests/library-playhead.cjs` after fixture generation. Its isolated browser recovers old audio-only IndexedDB rows using project/back-up names, recovers an orphan without guessing its name, keeps a standalone microphone take, verifies approved and repository-uploaded availability, imports audio before any video, reloads, switches projects without dropping the library, and checks explicit deletion stays deleted. No owner browser data is accessed. First-play and restart checks cover MP4, durationless WebM, and a controlled browser-duration delay. The delay overrides only the test element's metadata getter; real media and time continue normally. The corrected slider must follow currentTime without reaching the end early. `OBSERVE_ONLY=1 REPO_DIR=/path/to/R26` records the prior failure without asserting recovery. `LIVE_URL` runs the same disposable test against the deployed app.

R50 adds `node tools-home/tools/sxlock/tests/song-section-regression.cjs` after the same generated fixtures. It exercises the real source scrubber with pointer/keyboard input, selection/pause/resume/loop/fades, current-position source marks, blank source OUT, same-rate video-end trim, independent uses of a source, legacy and new portable/local recovery. It downloads native WAV and MP4 outputs and independently decodes known segmented tones with FFmpeg to verify source selection, unchanged pitch/speed, gain, silent boundaries and complete source picture duration. Phone viewports are320/390/430px. Evidence and screenshots stay in DATA_DIR. The independent review uses no owner music/video or private cloud state.

R51 adds `node tools-home/tools/sxlock/tests/mixer-controls-regression.cjs`. It measures real Web Audio PCM and independently decodes WAV/MP4 output for master100/50/0 before/after cues; preserves legacy starting levels and enabled video sound, tests portable/local recovery, exact source/video duration and same-speed end trim, nearby controls at320/390/430px and the separate Audio Mixer2.8. Optional cueBase/visualCues preserve upgraded projects; reopening an R51 save in R50 ignores those fields, so source rollback also requires the retained earlier project or compatible metadata. No physical Android or subjective listening acceptance is implied.
