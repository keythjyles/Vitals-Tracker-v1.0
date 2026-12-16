# GS Derivative Engine · GS-TOOL-DERIVATIVE · R2

Open **Derivative Engine** from the existing Command Center’s Methods Library. It uses the existing private Command owner connection. There is no publisher, separate service, worker or schedule.

## Operator workflow

1. Select a saved original. **Choose from Google Drive** searches existing video filenames and imports the selected original directly through the existing Drive connection. An optional file upload is also available. Registered originals are immutable, hash-checked and separate from outputs. Source imports are limited to100MiB on the existing service.
2. Select Recipe01 or duplicate it into another number. Recipe01 is protected: seven decoded opening frames, seven decoded ending frames, a subtle centered100%→103% Ken Burns treatment throughout all scenes/B-roll,104% playback with pitch preservation, cleaned inherited metadata and filename `1_[source-name].mp4`.
3. For other numbered recipes, edit trims, speed/ramps/oscillation, per-scene zoom/pan, isolated narration and replacement score, timed animated text, quality and prefix. Save, reopen, duplicate or import/export the recipe without editing code. A score replacement requires an aligned isolated narration stem; a mixed soundtrack cannot be separated by its volume control.
4. Render. The job retains the exact source/recipe snapshot and a stable attempt identity. Refreshing a running job does not create another render. An interrupted attempt requires reconciliation; it is never silently repeated. The finished picture, runtime comparison and private downloads appear with the job.
5. Follow the saved cinematic-poster method and use finished individually designed artwork. Recover approved originals, inspect the exact production and create a distinct emotional concept, composition, palette and integrated typography through the existing creative workflow. The interface preserves source artwork and final composition separately and generates large square/4:5/3:4 proofs. All required lettering must survive crops without becoming tiny. Manual lettering is optional finishing, not original-art generation. The canceled old-thumbnail batch is unrelated and remains canceled.
6. A different reviewer inspects the exact exported video, actual story-specific artwork against the approved examples, and every crop, then records evidence/limits and saves the review. Missing coverage stays incomplete. The updated versioned manifest binds the actual files and review; export success is not artistic acceptance.

If the existing service has insufficient current rendering headroom, the original job stays saved. **Recheck render capacity** reevaluates that same source/recipe and job; it does not create another attempt or run an unattended retry. Downloads, review records and already completed files remain available. No plan upgrade or extra service is authorized by this tool.

The hosted capacity profile accepts H.264 MP4 originals with8-bit4:2:0 picture, at most2,073,600 pixels and a maximum dimension of1920,25fps,65seconds and1,625 video packets/frames. Hosted x264 presets are medium or faster; speed curves are bounded to256 segments. A lightweight packet/profile read checks these limits before full frame decoding. A source or recipe outside them remains preserved as `BLOCKED_PROFILE`; it is not converted silently. The supplied local runner retains broader format and recipe support.

Hosted cover processing accepts still PNG, JPEG or WebP artwork with8-bit channels, at most4,194,304 pixels and a maximum dimension of4096. Bounded image-header reads check dimensions before raster decoding. The builder’s1080×1920 compositions fit this limit.

The memory diagnostic reports actual process RSS and cgroup limit/current/anon/file/cache accounting. Unknown limits block rendering; an explicitly unlimited cgroup still uses the existing512MiB service cap. Clean filesystem cache can receive bounded reclaim credit on either file LRU; mapped, shared, dirty, writeback and unevictable pages are retained. Unknown mapped classification retains inactive-only accounting; unknown exclusion counters receive no file-cache credit. Process RSS, anonymous/shared/kernel and current-minus-reclaim floors stay in force. This read-only estimate follows the kernel’s [memory.stat definitions](https://docs.kernel.org/admin-guide/cgroup-v2.html) and [automatic cache reclaim description](https://docs.kernel.org/admin-guide/sysctl/vm.html#drop-caches); it issues no reclaim or sysctl writes. The renderer reserve is derived from the measured Recipe01 source family and is not a measured maximum for every possible custom audio/text graph. The exact bundled-toolchain calibration and actual live headroom remain separate acceptance evidence.

The bundled FFmpeg 6.0/FFprobe 4.0.2 calibration recorded retained component maxima of 221,671,424 bytes for FFmpeg and 14,774,272 bytes for Python. Their rounded reserves are 224 MiB and 16 MiB, plus the unchanged 32 MiB safety and 32 MiB Node allocation margins: 304 MiB total. The 50 ms process-tree sample and retained periodic/phase records may miss shorter peaks and exclude unrelated live service caches; fresh live memory admission remains required.

### Conditional 2 GiB capacity support — draft, not deployed

This candidate only prepares the existing renderer for an owner-approved capacity change on the same service. It does not change a plan, start a deployment, create a worker or authorize spending. A finite cgroup limit would be honored up to a hard ceiling of 2 GiB. The existing numeric 512 MiB admission behavior is unchanged; unlimited cgroups retain the 512 MiB fallback, and unknown or malformed limits still block rendering. The 304 MiB reserve, protected memory classes, source-profile bounds and both launch checks remain unchanged. Actual capacity and job acceptance require fresh live readback after any separately approved change.

Use the existing Drive connection for verified primary saves. A durable Dropbox working/recovery copy and private registry are separate from an independently verified Drive mirror. Missing or uncertain provider saves remain visible and can be reconciled by the exact original hash. No setup key or phone-local storage is required as the primary library.

## Review and preservation

The private machine-readable manifest preserves source/output SHA-256 and byte sizes, decoded source frame interval, original and derivative runtimes, numbered recipe parameters, all treatment groups, speed/audio mapping, QC evidence, cover/crop hashes, independent review records and eventual publication identifiers. The cleaned MP4 does not carry this private manifest. Encoders may write technical container tags; metadata cleaning or creative changes never guarantee platform fingerprint avoidance.

Automatic scene detection produces complete treatment groups; soft cuts or montage dissolves may share a group. Every retained frame is still treated. Operators can edit original-frame scene boundaries for other recipes. End frames are exclusive. Variable speed uses a documented shared piecewise time map for picture/audio; VFR originals are explicitly refused instead of silently reinterpreted.

The test is unpublished. Facebook remains manual until the separate required native-upload/publication verification is completed. Tool review cannot grant release or paid-generation authority. Original GS002, Creative, Distribution and independent QA ownership remains unchanged.

## Implementation and checks

The existing `previewlock-api` service mounts `gs-derivative-route.mjs` with the existing Command owner authenticator and private storage/Drive adapters. Binary transfers stream through private scratch files with byte/hash verification. One shared resource queue bounds large transfers and rendering. Original media, recipe versions, immutable output files and versioned manifests are retained separately. The same service contains the phone interface and executes Python/FFmpeg; no new plan, runtime, grant or credentials are introduced.

The engine uses Python’s standard library plus the service’s pinned FFmpeg/FFprobe binaries; the existing bundled headline font supplies deployed text rendering. See [ENGINE_API.md](ENGINE_API.md), the protected [recipe](recipe_01.json), and the [Methods Library method](../command-center/methods/DERIVATIVE_R1.md).

Run the meaningful regression checks from the repository root:

```sh
node --test tools-home/services/previewlock-api/*.test.mjs
python3 tools-home/tools/derivative-engine/tests/test_engine.py
node tools-home/tools/derivative-engine/tests/browser.cjs
```

The Python test suite additionally uses NumPy2.3.5. The browser check uses the existing Command CI Playwright installation and exercises real encoded media, complete operator controls, cover creation, private hash readbacks and390/360/320px layouts. Tests use disposable local provider fixtures; fixture success does not claim actual cloud delivery, listening, physical-device or native-platform acceptance. Deployment/test/media receipts remain separate.

## Permanent production families · R2

An immutable original owns `productions/<original-stem>/`. Its master, direct numbered videos, explicit `branches/`, `covers/`, `recipes/`, `lineage.json` and `delivery_receipts/` remain beneath that root. Same-name originals with different hashes are refused. Each output records exact parent filename/hash, immutable original hash, recipe number/hash and output filename/hash/bytes. Direct recipes always select the immutable original; an explicit branch additionally requires the exact parent job/name/hash and its actual authorization reference. Recipe01 remains original-only. Generic derivative titles and title/runtime guesses cannot set parentage.

Private API `GET /api/gs-derivative/families` lists originals; `/families/<original-id>` returns that exact family's lineage. `POST /families/<original-id>/preserve` copies an existing legacy family into the permanent layout without re-encoding or deleting old objects. Every copy is hash/size checked before the registry changes; alias names and old paths remain in history. A partial copy never authorizes deletion or an automatic rerender.

Downloads use `?download=1` and attachment disposition, distinct from inline preview. The server verifies exact bytes and records `SERVER_TRANSFER_COMPLETED` after a full stream; physical Android saving remains UNOBSERVED. Provider recipient/download rights and actual native download acceptance remain separate delivery checks. New media and covers carry explicit active-family protection metadata for the existing storage process.

For lossless complete-family transfer or recovery, use the bundled `family_archive.py archive FAMILY OUTPUT.zip`, then `verify OUTPUT.zip` and `restore OUTPUT.zip NEW_FAMILY`. It includes every descendant, recipe, cover and receipt in a hash/size inventory, rejects missing/extra/corrupt or unsafe archive members, preserves the original directory and refuses an existing destination. Atomic final restore requires Linux `renameat2`; unsupported systems fail safely. No archiving action deletes an active family.
