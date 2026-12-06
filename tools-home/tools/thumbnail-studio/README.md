# Thumbnail Studio · GS-TOOL-THUMBNAIL-STUDIO · R1

[Full guide](guide.html) · [Open editor](index.html) · [All tools](../../index.html)

Standalone still-image thumbnail and cover editor in the existing Vitals Tracker Tools collection. Keyth supplied a partial Gemini patch describing photo import, text/graphic layers, snap/free positioning and opacity. This implementation completes that workflow; the pasted fragment was not a complete runnable application. His follow-up requires optimized viewing.

## Operation

Import photo opens the background. Add Text creates an independent text layer: each can contain multiple lines with its own font, size, line/letter spacing, alignment, color, outline and shadow. The bundled Anton and Bebas Neue fonts, existing Barlow Condensed heavy italic, Arial Black and Georgia give distinct headline choices. The two bundled fonts retain their SIL Open Font Licenses in `fonts/`; Barlow retains the existing adjacent license and source.

Graphic imports raster artwork with its original transparency. Shape offers box, slant, scrim, rounded badge and oval backings. Use the top-to-bottom stack to select, move forward/back, hide and lock. Duplicate and Delete affect only the selected layer. Names/text are rendered as literal text, never HTML.

Drag a visible unlocked layer, or use exact X/Y and nudge controls. The corner handle resizes; image proportions stay locked unless Keep image proportions is switched off. Text resize scales its font and wrapping width together. Snap to grid starts on; free placement and precise numeric edits remain available. Every layer has independent opacity, shown as 0–100%. Locked layers cannot move, resize, edit or delete; unlock through the stack. Undo/redo includes imports, formatting, reorder, deletion and New blank project.

The large preview sits above controls on phones and beside them on desktop. Phone preview stays visible while settings scroll. Sections collapse; Clean view hides editing marks and disables canvas editing. Expand view uses the available screen for the picture with a Return to editor control. Check crops displays a small thumbnail plus centered square/4:5 crops. These are composition checks, not a promise about any platform's exact UI/crop. Edge guides are a generic 5% margin.

Supported outputs: portrait1080×1920, landscape1920×1080, square1080×1080 and feed portrait1080×1350. Format changes reposition layer centers proportionally and preserve sizes against the canvas short dimension, avoiding repeated shrinkage. Font/image settings remain independent.

PNG/JPG exports use the same renderer as Clean view at the full selected resolution. Grid, selection handles, empty-state buttons and crop UI are excluded. Fonts load before rendering. Reframe the photo with Photo framing → Drag photo, or exact zoom/pan; tone controls affect the photo only.

## Projects and recovery

Save project exports `GS-Thumbnail-Project-1` JSON containing editable layers, settings and exact original imported image data URLs, filenames and SHA256s. Open project validates the complete file and decodes all referenced images before replacing the current edit. Invalid/unsupported projects leave the edit in place. Originals are not resized or rewritten for project storage. PNG/JPG are flattened derivatives.

Same-browser IndexedDB recovery saves the current project, including image data. New/Open also archive the previous recovery before replacement. This is local recovery, not verified cloud backup or cross-device storage. A portable project can reopen on another device. Production assets and their project/output files still follow the established connected project storage/delivery rules; agents perform those saves when producing actual media. No media was published or uploaded by installing this editor.

Import supports PNG, JPG, WebP, GIF and AVIF up to30MB/80MP per image; animated raster input is used as a still. Projects support100 layers and150MB project import. No external image URL, SVG execution, paid generation, new account or backend service is involved. Existing protected media engines are unchanged.

## Agent operation and verification

Translate Keyth's ordinary directions into exact layer controls; retrieve the intended source image through existing connected files. Do not require him to copy a recipe or operate the controls for you. Preserve source/output/project identity and inspect the actual export at full and intended small/crop sizes. The working page accepts device import, drop and clipboard image paste; if a photo exists, drop/paste adds a graphic (Shift-drop explicitly replaces the photo). Text inputs retain ordinary clipboard behavior.

Run `node --test tools-home/tools/thumbnail-studio/tests/model.test.mjs` and `node tools-home/tools/thumbnail-studio/tests/browser.cjs` from the repository. The browser harness starts its own temporary HTTP server; use PLAYWRIGHT_MODULE/REVIEW_CHROMIUM for an installed runtime. Test output defaults to `/tmp/thumbnail-studio-acceptance`. Actual local/independent/CI/Pages evidence belongs in `RELEASE_R1.json` and the independent review. Physical Android/iOS and authenticated cloud preservation require their own evidence.

Base/rollback: `ada9968e3b4b0f608f11a499eeaed5fc9158a698`. Roll back this isolated tool/catalog entry without deleting user project files, original images or recovery data. Installing Thumbnail Studio does not authorize a social release or alter existing assignments/schedules.
