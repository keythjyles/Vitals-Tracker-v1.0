# Derivative render engine 1.3.0

`render(source, recipe, outdir, *, source_record=None, scenes=None, narration=None, score=None)` returns `(output_path, manifest)` and writes an MP4 plus adjacent `.manifest.json`. It never publishes. Existing outputs are refused. `probe`, `sha` and `rat` retain prototype compatibility. `validate_recipe` validates; `normalized_recipe` returns filled defaults.

`source_record` binds the selected original: `{ "kind": "original", "immutable": true, "sha256": "..." }`. Additional registry fields are preserved in the private manifest. A mismatched hash, derivative-style numeric prefix or derivative sidecar is refused. With no record, the compatibility CLI checks filename/sidecar and unchanged source bytes; the authenticated application must supply its immutable registry record. A registry declaration is not independent proof of historical originality.

`inspect_source(path)` decodes every frame timestamp and returns a serializable inspection, including full `frames`/`pts`; do not expose those unbounded arrays in the phone UI. `detect_scenes(path, inspection=None, threshold=0.30, min_scene_seconds=0.4)` returns a complete original-frame partition. The bounded CLI `python3 engine.py --inspect original.mp4` returns dimensions, FPS, decoded count, duration, CFR result and scenes. VFR originals are explicitly refused; no silent CFR conversion is performed.

Recipe 01 protects decoded trims 7/7, constant 1.04, original audio with pitch preservation, every-scene centered 1.00→1.03 zoom, no new text/score and the `1_` prefix. Duplicate it under another number to edit these parameters. Export CRF/preset may be selected without changing performance. All retained decoded frames receive their scene treatment, including B-roll. Cut detection must still be independently inspected for soft/missed cuts.

Editable recipe fields:

```json
{
  "number": 2,
  "name": "Custom variant",
  "trim_start_frames": 7,
  "trim_end_frames": 7,
  "speed": 1.04,
  "speed_mode": "oscillate",
  "speed_start": 0.95,
  "speed_end": 1.15,
  "speed_amplitude": 0.03,
  "speed_period": 4,
  "speed_chunk_seconds": 0.5,
  "preserve_pitch": true,
  "ken_burns": {
    "enabled": true,
    "zoom_start": 1,
    "zoom_end": 1.03,
    "direction": "center",
    "pan_start": [0.5, 0.5],
    "pan_end": [0.5, 0.5]
  },
  "score": {"enabled": false, "volume": 0.3},
  "narration_volume": 1,
  "text_overlays": [{
    "text": "SAY WHAT MATTERS",
    "start_seconds": 1,
    "end_seconds": 3,
    "x": "center",
    "y": "bottom",
    "font_size": 80,
    "color": "#FFDA18",
    "animation": "fade"
  }],
  "crf": 18,
  "preset": "medium",
  "filename_prefix": "2"
}
```

Speed modes: `constant`, `accelerate`, `decelerate`, `oscillate`. Speeds are playback factors, not percentages. Ramps and oscillation use a piecewise constant midpoint-sampled map with at most 0.5-second source intervals (oscillation at most period/16). The exact same map drives picture and audio; this is an approximation to a continuous curve. Audio preservation uses FFmpeg `atempo`; the unchecked pitch option changes sample rate intentionally. Independent listening remains required.

Scene coordinates are original decoded frame indices, zero-based, end-exclusive. Optional `scenes` must partition the whole original with no gaps/overlaps: `[{"start_frame":0,"end_frame":100,"label":"Scene 1","ken_burns":{...overrides}}]`. Ken Burns directions: `center`, `left`, `right`, `up`, `down`, `diagonal`, `custom`; pans are normalized coordinates within the available crop margin. The working image is upscaled 2x with Lanczos before zoompan to reduce integer crop stepping. This can be resource intensive; the application should queue one render at a time.

Text timing is output seconds after speed changes. Positions accept normalized fractions or `left`, `center`, `right`, `top`, `bottom`; color accepts `#RRGGBB`, white, yellow, black; animation accepts `none`, `fade`, `slide_up`. Text is loaded from a private UTF-8 file with FFmpeg expansion disabled, rather than interpolated into filter syntax. Application previews must still inspect layout/crops.

Score replacement requires `score.enabled=true` plus both `narration=` and `score=` paths. Narration must be the aligned isolated original narration stem; a mixed master cannot be separated by a volume slider. A registry `narration_sha256`, when present, is verified. Music loops to derivative duration, mixes at the chosen gain and passes a limiter. Recipe 01 retains the master mix unchanged apart from trim/time stretch/re-encoding.

`FFMPEG_PATH`, `FFPROBE_PATH` and optional `GS_DERIVATIVE_FONT_PATH` can point to deployed binaries/font. The default font is DejaVu Sans Bold. Python standard library is sufficient for the engine; regression tests additionally use NumPy.

All child processes receive argument arrays with no shell. Inherited global/stream metadata, chapters, subtitles, data and extra audio/video tracks are removed. Encoders may write technical tags. The private manifest contains full lineage, exact source/output hashes/bytes/runtimes, retained frame interval, scene and speed plans, soundtrack references and pending independent review fields. Transformations do not guarantee platform similarity/fingerprint avoidance. A full decode/timing match does not establish artistic quality, perceptual sync or spoken pitch fidelity.

Run regression checks with `python3 test_engine.py`; exact results are written to `test_results.json`. Five actual FFmpeg tests cover 7/7 decoded trims, original hash preservation, 104% pitch preservation, source-aligned AV marker timing, scene treatment, oscillation, acceleration/deceleration, score replacement, text/animation, metadata removal and safety guards.

An explicitly authorized derivative branch supplies `source_record.kind="explicit_derivative_branch"`, `immutable:true`, `explicit_branch:true`, actual `branch_authorization_ref`, exact `name`, `sha256`, `parent_filename`, `parent_sha256`, `parent_job_id`, and the immutable `root_filename`/`original_root_sha256`. The actual parent bytes must match. This is required before accepting a numeric-prefixed source; Recipe01 continues to refuse branches. The branch output is `N_<parent-name>.mp4` and remains under the original's family `branches/`. Numbered direct recipes use exactly `N_<original-name>.mp4`; custom textual prefixes are refused. The manifest contains an explicit `GS-Production-Lineage-1` record.
