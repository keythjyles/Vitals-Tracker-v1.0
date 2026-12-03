# AspectLock R43 media insertion

R43 adds the existing shared **Insert media** route after the independently completed R42 render repair. The original single-animation command is labeled **Overlay**. Its ID, handler, position and control dimensions are preserved; source loading, single-overlay placement and the native video-only Toolbox keep their established behavior.

Insert media pauses at the current composition frame and opens explicit original-source choices:

| Choice | Common composition source | Preserved native work |
| --- | --- | --- |
| Original bed video | Exact original bed bytes at the captured composition frame | Overlay, framing, key treatment, audio, fades and timing remain in AspectLock and its checkpoint |
| Original overlay video | Exact original animation bytes at its paused source time | Placement, source trim/rate, key treatment, audio and fades remain in AspectLock and its checkpoint |

These choices are deliberately identified as unrendered source routes. R42 retains completed render results after ordinary edits and does not establish their currentness. R43 therefore offers no completed-render choice and changes no renderer or existing result. Loading an already-rendered output as a source remains available through the ordinary native file workflow.

The shared handoff verifies actual bytes, size and SHA-256, preserves the original AspectLock frame/time clock, and opens an isolated CapLock composition with the image/video/sound Toolbox. Source seconds remain exact in provenance; composition navigation rounds to the nearest 25fps frame, at most 20ms away. For example, an animation paused at .38s on AspectLock's source F9 opens the composition at F10 (.40s), while .38s/F9 remain recoverable in the checkpoint. This clock mapping does not change source bytes, trim or speed. Original-source choices require available metadata and a source URL; they do not require a currently decoded picture. A valid positive-PTS source can be at metadata readyState1 while seeking its first picture after a successful native render, and its original bytes remain insertable. The existing AspectLock tab and native saved edit remain intact. No cloud asset, provider operation, publication or paid generation is performed by this route.

The checkpoint schema is `GS-AspectLock-MediaCheckpoint-1`. To reconstruct the exact normalized native R33 recipe after the shared credential filter:

```js
const recipe = {
  ...checkpoint.nativeRecipe,
  key: checkpoint.backgroundTreatment,
  playbackRate: checkpoint.sourceRate,
};
```

`nativeRecipeFieldMap` explicitly records both aliases. All geometry, key/replacement settings, bed/overlay audio, picture/audio fades, source trim, placement, rate and layer order remain represented. This is checkpoint mapping, not an R33 saved-recipe change.

Recovery base: completed R42 merge `5a8ae19bf68cf829017bfd3191ef5919bafafe73`, incorporated before the all-tools alignment merge `f422`. Restore only the R43 adapter/HTML/label change if rollback is needed. Preserve original files, native R33 saved edits, all staging/isolated composition data and the reviewed R42 render.

Scoped verification: `media-insert-browser.cjs` exercises actual original bed/overlay handoffs, exact SHA-256/time and recipient acknowledgments, reconstructed R33 recipe equality after sanitization, cancellation, native Overlay operation and unchanged native control geometry. The existing `first-pts-browser.cjs` separately checks R42 real-media positive-PTS, alpha, first picture and retained audio behavior. Physical-phone and authenticated production-cloud checks remain separate.

R43 release accepted December3: merge `0d24a37b4658d3c62ae4851ed24088f6c0e4f2c5`, Pages47162074554 success, all final-head checks passed. Independent live review passed source/clock/recipe handoffs, post-render availability, native controls/phone viewports and actual decoded first-PTS/alpha/OUT8 exports. [Live receipt](../../audits/qc/LIVE_ASPECTLOCK_R43_20261203.json) and [integrated release](../../audits/MEDIA_INSERT_RELEASE_20261203.json).
