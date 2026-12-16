## Hosted graphical application · R2

Open [Cinematic Layer Engine](https://keythjyles.github.io/Vitals-Tracker-v1.0/tools-home/tools/cinematic-layer-engine/) from the existing Tools page. It performs browser-local cached analysis, preview and native export. See [hosted operation/recovery](HOSTED_PANEL.md) and [accessible guide](guide.html). The original R1 studio engine below remains preserved. Deployment/review is recorded in HOSTED_RELEASE_R2.json.

# Grill Sergeant Cinematic Layer Engine R1

Accepted acting is the permanent image and sound bed. This engine applies a
separate, editable cinematography recipe. It never generates an actor, changes a
gesture, retimes the performance or applies a per-pixel actor depth warp.

The CPU renderer now also has a functioning accessible control panel. Operators
can load an accepted bed, choose/edit/combine presets, preview, undo and export
native MP4s through large mobile controls. [Control Panel R1](CONTROL_PANEL.md)
documents operation, startup, recovery and the verified local-worker boundary.
Ordinary requests such as “give Hank a stronger lateral move” still map to the
same recipe fields. There is no artwork generation or social publishing route.

## Implemented pipeline

1. Copy the exact original into its immutable production family and bind SHA256.
2. RVM MobileNetV3 FP32 ONNX produces native-resolution animated alpha masks,
   retaining its four recurrent states across every source frame.
3. Depth Anything V2 Small int8 ONNX estimates relative scene depth at keyframes.
4. SAM2.1 Tiny automatic mask generation, prompted by observed background grid
   points, identifies coherent environment objects. Object depth assigns planes;
   individual posts, chair finials and flags are not cut by raw depth thresholds.
5. OpenCV LK/RANSAC registers small existing camera movements. Registered temporal
   background observations, LaMa prop backplates and OpenCV Navier-Stokes fill
   reconstruct the environment exposed by independent layer travel.
6. The OpenCV compositor applies independent rigid plane movement, actor similarity
   transforms, per-plane focus, selective exposure and integer-source-frame cues.
7. FFmpeg exports H264/yuv420p at original dimensions and source frame rate. Whole
   performances packet-copy the original AAC. Explicit excerpts retain a
   sample-accurate audio window, encoded once without level/EQ/tempo changes.
8. Automated decode, resolution, cadence, count, duration, audio and motion checks
   precede independent inspection of actual exported files. A clean export does
   not establish artistic quality.

RVM, SAM2, Depth Anything V2, LaMa and OpenCV are existing technologies. There is
no new computer-vision algorithm, paid provider job or avatar regeneration here.

## Reproduce

Linux, Python3.12, FFmpeg with libx264/drawtext, approximately4GB free RAM and disk
for the source/cache/renders are sufficient for this example. CPU thread counts
are bounded. Models occupy approximately406MB and are cached, checksum verified.

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
pip install torch==2.5.1+cpu torchvision==0.20.1+cpu --index-url https://download.pytorch.org/whl/cpu
git clone https://github.com/facebookresearch/sam2.git vendor/sam2
git -C vendor/sam2 checkout 2b90b9f5ceec907a1c18123530e92e794ad901a4
SAM2_BUILD_CUDA=0 pip install --no-build-isolation --no-deps -e vendor/sam2
python engine.py models --models models
```

The model registry contains exact sizes, SHA256s, upstream URLs and licenses.
Unexpected downloaded bytes stop the job. Preserve upstream license notices;
RVM is GPL-3.0, SAM2/LaMa and the Small depth model are Apache-2.0. Larger depth
models have different terms and are not silently substituted.

Five-second comparison from source F50 through exclusive F175:

```bash
OPENBLAS_NUM_THREADS=1 python engine.py demo --source /path/26206.mp4 \
  --family /path/26206_Courage_The_Messenger --cache /path/cache \
  --models models --start-frame 50 --frames 125 --revision pilot --recipe-number 601
```

Full performance, same accepted original, no output trim:

```bash
OPENBLAS_NUM_THREADS=1 python engine.py demo --source /path/26206.mp4 \
  --family /path/26206_Courage_The_Messenger --cache /path/cache \
  --models models --revision full --recipe-number 701
```

Single combined or composable preset:

```bash
python engine.py render --source /path/26206.mp4 --family /path/family \
  --cache /path/cache --models models --preset conviction+reflection \
  --override /path/treatment.json --recipe-number 801 --output /path/801_26206.mp4
```

Exact cached replay, into a new immutable output:

Use the pinned renderer revision named in the family's `REBUILD.json`. Replay
refuses a different runtime, scene or analysis fingerprint, and verifies exact
output bytes after rendering. The full Courage401–405 run uses source commit
`0c5af4b401a9b25f99ae7960293cce56dd16da46`; later wrapper/instant-cue fixes retain
that original implementation and media. The acceptance run separately verifies
a complete cached C replay against the identical original MP4 hash.

```bash
python engine.py replay --source /path/26206.mp4 --family /path/family \
  --cache /path/cache --models models --recipe /path/reviewed.recipe.json \
  --recipe-number 901 --output /path/901_26206.mp4
```

Native source dimensions are retained automatically. The comparison is1080x1920,
four synchronized540x960 panels with one shared soundtrack. A–D individual files
remain full native resolution. Recipe01 is protected; this engine uses new
recipe numbers and refuses to overwrite an original or existing output.

## Editable recipes

| Preset | Treatment |
| --- | --- |
| intimacy | Dimensional approach, modest lateral travel, softer distant environment |
| conviction | Pronounced lateral travel; near objects move faster |
| revelation | Strong near-object travel; optional foreground-over-actor compositing |
| reflection | Selective environmental softening |
| emotional_isolation | Controlled background exposure reduction and mild face key |
| resolution | Pull back from an overscanned opening and ease into a held ending |

Presets combine with `+`; later specified fields win, unmentioned fields remain.
The `combined` demonstration composes parallax, push, changing composition,
selective exposure and depth of field. `control` applies no picture treatment;
`push` moves the complete flattened image uniformly for comparison.

Parameters include `direction` (1/-1), `intensity`, `travel_px`, `vertical_px`,
`speed`, `acceleration` (linear/smoothstep/smootherstep), `base_scale`, `push`,
`anchor`, `composition_px`, `settle_at`, per-layer `layer_displacement`, per-layer
focus blur and lighting EV/vignette. Pixel values are native-output pixels.
Emotional cues use integer SOURCE frames and explicit transition lengths:

```json
{
  "emotional_cues": [
    {"frame":325,"transition_frames":20,
     "parameters":{"lighting.background_ev":-0.5,"focus.far_blur_px":7}},
    {"frame":460,"transition_frames":25,"parameters":{"travel_px":95}}
  ]
}
```

`foreground_over_actor:true` changes the near plane's compositing order. Use it
only for a scene where the selected object should actually pass in front of the
actor. The Courage demonstration does not assert that the porch/chair objects
are in front of Hank. It keeps their physically appropriate behind-actor order.

## Preservation, QA and recovery

The family contains the unchanged original, separately numbered direct
derivatives, recipes, traces, QA, exact-version reviews and delivery receipts.
Every derivative names the original26206 source; none repeatedly processes a
prior treatment. The finished media archive preserves analysis caches as well.
Code/dependencies/presets stay in the authorized GitHub repository. Media is not
committed as oversized Git blobs. Never Trash an active family or ancestor.

Analysis identity binds original bytes, model hashes and analysis settings.
Recurrent checkpoints support interrupted analysis. A cache is complete only
after required background/depth assets exist. Recipe replay binds the exact
scene identity and every scene asset plus renderer hashes; a changed mask or
backplate requires a new render and independent review.

Each MP4 has `.recipe.json`, `.trace.json` and technical `.qa.json`. Whole-source
audio must match the source AAC bitstream hash. Excerpts must have correlation
at least0.995 and lag no greater than1ms. These checks screen technical defects;
the independent reviewer still examines face, gestures, beard/fingers, edge
stability, reconstruction, temporal behavior, perspective and emotional effect.

Original performance0–20.76s,519frames,1080x1920,25fps is the development case.
Failed experimental pilots remain retained with correction reviews; only the
exact corrected reviewed version may be described as ready.

## Honest R1 limits

This is layered2.5D cinematography from an existing view, not recovery of unseen
3D scene truth. Never-observed environment is estimated and must be reviewed at
the actual chosen travel. Large camera moves, scene cuts, multiple targeted
actors and independently moving environment props need additional scene/tracking
work; they are not silently certified by this one-shot demonstration. Small
existing camera movement is registered without changing acting frames. A
different source must pass analysis and its own exact visual review.

Static prop masks follow measured camera registration. RVM provides the animated
actor silhouette, including hands and beard. The pipeline does not claim to
repair a motion-blurred finger or generate unseen actor surfaces. Background
fill failures are corrected before promotion. Physical Android playback/save
and unobserved native social-platform crops remain separate from exported-file
inspection. This development assignment does not publish a social release.

Command registration, current owner directions, source-family references,
deliverable hashes, actual provider receipts and review results belong on the
existing Command Center, using the preserved actor identity and GitHub OIDC
protocol. No Spaces, account changes, new timers or new charges are required.
