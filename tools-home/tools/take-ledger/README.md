# GS Take Ledger R1 — operator and maintenance instructions

Identity: `GS-TOOL-TAKE-LEDGER`. User operations are fully documented in [guide.html](guide.html). This is a local browser preservation tool, not a provider-history scraper, audio editor, publication gate or cloud backup.

## Launch and inputs

Open the existing tools directory → Take Ledger, or `/Vitals-Tracker-v1.0/tools-home/tools/take-ledger/` on the existing GitHub Pages site. Requires a modern secure-context browser with Web Crypto, Blob downloads, ES modules and IndexedDB for local saves. A failed IndexedDB connection leaves packet export available. No credential, new account, backend, paid API or Work runner is required to operate it.

Retrieve actual project assets before use. Preserve exact clean script, cue-bearing original script, voice/model/settings, provider/history reference, listening notes and original audio. Unknown provider values remain explicitly unknown. Attach processed derivatives separately. Never change approved spoken copy to match an inferred cue. Put no protected record in public source or a public example.

## Workflow and outputs

1. New take; name exact project and version; choose its owner-reported disposition.
2. Load actual script, cues, source-bound settings and notes. Attach original and supporting files; assign roles.
3. Save on this device and verify the confirmation/time. IndexedDB database is `gs-take-ledger-r1`, store `takes`.
4. Download complete packet. The exporter round-trips its own bytes through the packet reader before initiating download. Verify the resulting native download separately.
5. Preserve the ZIP in the existing private permanent production family. Local save, browser download, provider upload, independently tested recipient delivery and physical Android acceptance are separate observations.
6. Restore a packet; check title and asset count; save the new restored identity. Original local records remain retained.

Packet schema `GS-Take-Packet-1` inventories exact byte size and SHA-256 of project.json, four text copies and all assets. `GS-Take-Ledger-1` version1 records source metadata and attached original names/roles/types. ZIP uses UTF-8 paths, store method0, CRC32 and an explicit full-inventory check. Restore rejects encrypted/compressed/partial or conflicting packets, unsafe/duplicate paths, wrong hashes and inconsistent text copies. No archive member is executed. File attachment limit32/100MiB; total ZIP guard allows bounded metadata overhead. The filename sanitizer changes archive/download path spelling only; source names are retained in the manifest.

## Review and completion

The app permits incomplete preservation exports and labels gaps. Presence of original audio/scripts/settings does not establish performance acceptance. Apply current GS-METHOD-NARRATION/DELIVERY with actual hashes, listening coverage, provider/family identity, tested recipient download and independent exact-version review where applicable. This tool cannot manufacture missing historical prompts or certify that a model used the recorded settings.

## Verification and recovery

Run `node --test tools-home/tools/take-ledger/packet.test.mjs`. Browser acceptance must exercise attach/save/reload/search/export/full ZIP download/restore and malformed packet rejection, plus 320/390px and large-text layouts. Preserve its real receipt in RELEASE_R1.json. Physical Android is UNOBSERVED until tested there. Do not claim that tests used real production media when they used fixtures.

No service worker/background monitor is installed. Reopening requires the hosted static files or an independently preserved source copy. Data remains local; browser storage is not permanent. On quota/permission failure preserve current edits and export a packet. On corrupt import retain current edit and originals. Do not clear storage to repair an unknown state. Roll back this tool's own files only; retained user packets are schema1 and must remain readable by an installed compatible version.

## Rebuild and authority

There is no build step or CDN dependency. Serve this directory over HTTPS or local HTTP for development. `app.mjs` owns browser UI/local storage; `packet.mjs` owns portable encoding/validation; guide.html and this file define operation. Existing adjacent media engines, Command identity, send/approval limits, providers, workers and schedules are untouched. Any later server upload or provider integration needs its own scoped design, reviewed permission boundary and actual receipts.
