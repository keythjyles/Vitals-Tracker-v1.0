# Readable portrait thumbnails and crop verification · 1.0.0

Method: **GS-METHOD-THUMBNAIL**. Evidence status: **experimental**.

GS covers, thumbnails, title graphics and their intended phone/platform crops.

## Required inputs

- Exact associated production and intended platform/account.
- Approved recognizable character/source image and owner wording.
- Portrait master, current intended crop shapes and actual placement controls.
- Independent reviewer and phone-size preview.

## Execute

1. Inspect the exact production, existing cover and current owner instructions. Build an individual integrated design for that image.
2. Deliver a portrait 9:16 master. Use dominant large bright yellow and pure white type, no border, and a clear hierarchy unless the owner specifies otherwise.
3. Keep all required lettering inside the intended grid crop while making it as large as readable composition permits. Safe means inside the crop, not tiny.
4. Preview the exact master at phone display size and each actual platform/grid crop; include square and 4:5 only as verification previews when applicable.
5. Check face/subject visibility, line breaks, contrast, text bounds and overlays. Do not infer crop acceptance from the full portrait.
6. Independent reviewer checks exact hash at phone size and every intended crop. Record the real preview references and any native-preview limitation.
7. Install only within the existing authorized scope; verify saved native state. Preserve excluded YouTube thumbnail uploads and never delete/repost just to replace a cover.

## Acceptance criteria

1. Final master is 9:16 portrait and bound to the intended production.
2. Typography is visibly large/readable at the reviewed phone width; all required words survive every intended crop.
3. Bright yellow/white and no border follow current owner direction; image-specific design is retained.
4. Independent review identifies each actual crop/phone preview and any native-overlay limitations.
5. Preparation, installation and actual publication are reported separately.

## Known failure modes

- Safe-zone lettering shrunk until unreadable.
- A square proof delivered as the master.
- Full-frame review substituted for actual grid crops.
- One batch label pasted onto unrelated images.
- Wrong source/cover/account, unrequested YouTube upload or delete/repost.

## Existing examples and limits

- [../OPERATING_INSTRUCTIONS.md](../OPERATING_INSTRUCTIONS.md): Current owner portrait/large saturated yellow and white cover instructions supersede older art directions.
- [../production/PROTOCOL.md](../production/PROTOCOL.md): Existing mobile-crop review requirement; a generated full portrait alone is not acceptance.

These are historical source examples. This R1 package is not labeled validated until real recorded use and independent exact-output review support it.

## Evidence format

- `version`
- `targetSha256`
- `portrait`
- `phoneWidth`
- `phonePreviewRef`
- `crops`
- `observedAt`

Also record exact master width/height and one crop entry per actual intended platform. Crop entries contain platform, shape, previewRef, readable:true and textInside:true. Phone width is the actual reviewed display width (180–430 CSS pixels).

See [the startup and record protocol](README.md). Record only actual evidence and keep all original source assets.
