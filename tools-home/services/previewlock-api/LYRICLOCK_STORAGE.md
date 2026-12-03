# LyricLock R1 storage and private access

LyricLock runs at `/lyriclock/` inside the existing `gs-previewlock-api` service. Its public source contains application code only. Songs, editing journals and performance recordings are private. No new service, credential, OAuth client or scheduled worker is added.

The existing GS Command owner session authenticates `/api/lyriclock/*`. Existing bearer support workers, PreviewLock setup keys and unrelated audio grants do not become LyricLock owner access. Browser changes require the same service origin and the existing `x-gs-command: 1` CSRF header. HTTP responses are private and `no-store`; no cross-origin public data access is added.

## API

| Request | Body / result |
| --- | --- |
| `GET /api/lyriclock/status` | `{connected,driveAvailable,version,connect}`; no song or credential data |
| `GET /api/lyriclock/songs` | `{songs:[{id,title,artist,author,version,status,updatedAt,archived,revision,storage}]}` |
| `GET /api/lyriclock/song?id=ID` | `{song,revision,rev,storage,persisted}` |
| `POST` or `PUT /api/lyriclock/song` | `{song,expectedRevision,requestId}`; `rev` is accepted as an alias for `expectedRevision` |
| `POST /api/lyriclock/recording?songId=ID&id=RECORDING` | Raw audio; content type matches bytes; encoded JSON `x-lyriclock-info` contains `{versionId,blockId,name,sha256}` |
| `GET /api/lyriclock/recording?songId=ID&id=RECORDING` | Verified original private audio bytes |
| `GET /api/lyriclock/recording-info?songId=ID&id=RECORDING` | Original metadata and destination receipts after checking current Dropbox size/content hash; no audio download |

`requestId` is a stable 16–100 character identifier using letters, numbers, underscores or hyphens. Repeat an uncertain save with the same identifier and bytes. A different payload cannot reuse it. A mismatched expected revision returns 409 and does not overwrite the other device’s state. Retain the browser recovery draft and reopen/merge as a new version.

## Persistence and recovery

The established Dropbox connection holds `/Grill Sergeant/LyricLock/songs/ID.json` as a compare-and-swap envelope. Every accepted song snapshot is also immutable at `history/ID/SHA256.json`; original recordings are immutable at `recordings/SONG/RECORDING.audio` with separate metadata. Provider metadata must verify the exact byte size and Dropbox content hash. Opening verifies document schema, complete historical replay and the saved song checksum. The original `historyBase`, every prior journal entry and all prior locked versions are immutable.

The existing Drive Manager’s encrypted owner session supplies the private Drive adapter when already present. It discovers one app-marked LyricLock folder, preserves immutable SHA-bound snapshots, coalesces concurrent saves, and verifies size, MD5 and a fresh complete SHA-256 byte readback. Credentials remain inside the existing adapter. The unrelated globally configured read-only Drive grant is never reused for writes.

`storage.primary: "drive"` and `storage.status: "verified"` require both verified destinations. Without a usable Drive session, the response explicitly reports Dropbox recovery storage and a pending Drive receipt. A stable retry can finish the pending Drive mirror without creating another edit or re-uploading a confirmed original. A partial save is never a verified dual-destination backup. Recording storage is verified independently; a saved song JSON is not proof that every referenced recording has been uploaded.

Archive/recover operations retain the song and journal through the core model. Original audio upload requires its matching ID, SHA-256, byte count and song/version/block reference to have been saved first. This includes archived blocks. A master locked before its first audio upload may finish saving the exact already-declared original without changing its immutable document. A newly invented performance cannot be attached to a locked master. Removing a recording detaches its reference; this API never destroys a cloud original. Replacing a performance uses a new stable recording ID. Copied songs may retain original `songId`/`sourceRecordingId` references; private playback and receipt lookup use that exact original identity.

## Verification boundaries

Creator and independent acceptance tests exercise the real HTTP/storage handlers with disposable provider doubles: concurrent writers, idempotent save retries, historical replay, locked-master protection, initial-history immutability, complete recording bytes, stable block association, private access, CSRF and pending Drive recovery. Existing Drive Manager and service regressions are also run. These tests upload no fixtures to production and establish no live owner-session, Google Drive, Dropbox, microphone or physical-phone acceptance. Record actual live receipts separately before claiming those outcomes.
