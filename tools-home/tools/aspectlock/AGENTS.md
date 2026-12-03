# AspectLock operating notes

Read the [GS video tools master plan](../../GS_VIDEO_TOOLS_MASTER_PLAN.md) and the [root operating rules](../../../AGENTS.md) before editing this app.

Fit and key one animation over an identified bed. Keep bed-frame IN/OUT separate from source trim, playback speed, and geometry.

Use the shared SxLock-derived navigation and Scribe conventions. Preserve device import, saved placements, fixed portrait output and the difference between viewing the scene and changing its composition. Keep the bed outline and off-canvas shading in the editor view.

Follow the master plan's approval process for changes to established behavior. When an approved change affects another tool or a shared contract, update the affected notes and verify those paths in the same work.

See the [shared player contract](../../shared/COMPACT_PLAYER.md).

## R34 clip names and insertion

Tap the active device bed name under the player or a Toolbox clip name to edit it inline. Save stores the label with the existing Toolbox ID, and active labels update in the player and Insertions. Source file identity still anchors recovery and Scribe. R34 uses the R33 edit recipe format. The R33 rollback revision is `e7fad69f6a3f9095b98c6bd6e6fa6d86089b9f6c`.

Insert opens the Toolbox and pauses the bed at its current playhead. The panel shows the insertion frame and moves it one frame per tap. Overlay here uses the displayed bed frame.

## R35 viewport stability

Keep the insertion controls visible while the list scrolls. Open Insert in place when its controls are visible or the Toolbox is pinned. Editing the bed name fits the existing player row. Saving a name updates its existing row in the clip list and leaves the scroll position and playhead in place. R34 rollback revision `c446e6ece63a0a8aa36761d79eff4c7af2ae8373`.

## R36 clip backgrounds

The animation properties use **Keep**, **Replace** and **Transparent** like CapLock. Color sampling and replacement use the same rendering code. Existing green and blue presets can also supply the source mask. Store the background treatment separately from layer opacity and use it for preview and export. R35 rollback revision `109f62a8355682cf394a39518f62a6c1372648b1`.

## R37 frame readout and appearance controls

On a paused seek, keep the last picture and its frame number until the requested bed and active animation are decoded. Update the preview, frame clock and insertion cue together. Consecutive step commands use the latest requested frame. Start is above Play and appearance buttons wrap to fit the phone. R36 rollback revision `8f93dac918b30885dde8c261207ae8aedc3719ad`.

## R38 insertion settings

Tap an insertion to edit its name, view the paused bed frame and mark or type IN/OUT. The settings stay open while the yellow dashed outline moves and resizes the animation. OUT fits the selected source span and is exclusive. Source trim opens the existing source controls. In Toolbox, Add video shows a thumbnail and editable name, and Place here uses the indicated bed frame. Saved device names travel with each Toolbox ID and cloud labels can be saved in the local edit. Rollback is `bb01ce180129414f5d4df026299fc57f8bbac9d7`.

## R39 insertion audio

Open **Audio** in insertion settings to mute the overlay or set its level. **Sound on** restores the prior level. Bed audio is a separate control in the same section. Saved edits keep both settings and continue to read earlier on/off overlay settings. Preview and the WebM mix follow the overlay's placement, source trim and rate. Rollback is `fee523aa67c127f233e8e6143b1f3531ac1be190`.

## R40 clip audio and file picker

Use **Bed settings → Audio** for the bed's level and fades. Insertions use **Edit insertion → Audio**. The picker lists names and opens a preview only when requested. **Collapse** closes the Toolbox at the current frame. Rollback revision `3e5b257c2601c453747bb7891087762d5958d213`.

## R41 placement, picture fades and section controls

Set or mark IN to calculate OUT from the full source selection at its current speed. The visible span ends at the bed's boundary when it runs out of room. Moving the insertion earlier recovers the full span. Edit or mark the exclusive OUT to fit the source selection to the new span. The edit sheet and Animation timing apply these same rules.

**Picture fades** and **Audio** appear near IN and OUT in Edit insertion and in Bed settings. Each fade has its own duration in 25 fps frames. Zero turns a fade off. The bed picture fades to black, or reveals a layer beneath it. An insertion picture fade reduces the layer's opacity and reveals the underlying picture. Audio fades use the shared clip controls and follow the placed audio in preview and export. Both fade types are saved in the R33 recipe.

An up arrow closes an open section and a down arrow opens a closed one. Insertions has its own arrow. Open Scribe from its section. In the picker, Preview and Use sit beside each filename and open a video only on request. The R40 rollback revision is `275cccbacb784f731ff12e4e0ef089c442f7604e`.

## R42 first picture at composition zero

Valid source tracks may begin a few milliseconds after zero. Native preview holds their first picture, while the offline decoder returned no canvas and stopped rendering at frame0. The AspectLock export adapter now clamps only leading picture requests to each track's first timestamp. Existing timeline, source trim/rate, alpha/key treatment, placement, bed soundtrack and R33 saved recipes stay intact. Shared SxLock engine and vendor files are unchanged.

Animation decoding stays continuous with only the current and next canvas held. Colour and alpha may have independent key-frame boundaries; restarting the alpha decoder at a colour-only key made a transparent ending opaque. Continuous decoding preserves that alpha state while selecting pictures at the saved source trim and rate.

A real-media browser regression remuxes an audio-bearing MP4 and a true-alpha WebM with different positive first timestamps, restores a saved placement, presses Render video, and checks decoded first-picture/background/alpha/geometry and retained audio. The exact owner case is separately retained in the release receipt. R41 rollback base: `a975a2c6d618e707c4c02fa628071a35de11e312`. Preserve original media and saved edits on rollback.

## R43 shared media insertion

The separate **Insert media** action opens the existing image/video/sound composition timeline. The former native Insert button is now **Overlay**; its ID, position, dimensions, handler and single-animation behavior are unchanged. Do not broaden the native video picker to imply unsupported image/audio composition.

Insert media pauses/captures the composition frame and offers the actual original bed or original animation with explicit unrendered-treatment descriptions. It preserves the complete R33 recipe in a sanitized checkpoint. Because the shared privacy filter removes generic `key` and playback-named fields, the checkpoint aliases these legitimate recipe fields to `backgroundTreatment` and `sourceRate`; `nativeRecipeFieldMap` records their exact restoration to R33 `key` and `playbackRate`. No R33 saved-recipe schema or current edit is changed. Existing R42 render results are not offered as current because ordinary edits do not invalidate them.

Keep the R42 renderer, continuous alpha decode, native placement/audio/crop/source timing and original media unchanged. Verify actual handoff bytes/time/checkpoint and native Overlay behavior, then independently recheck the R42 first-picture/alpha export regression. [R43 adapter scope and verification](MEDIA_INSERT_R43.md).
