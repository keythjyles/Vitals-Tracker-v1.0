# Usable Drive downloads and delivery recovery · R1

Reference: **GS-DRIVE-DOWNLOAD-20261211-8B8A3CAC**.

Owner direction, December 11, 2026 (America/Chicago): document the repeated download failure in the methods so agents do not keep hitting the same wall. This is a required operating supplement to GS-METHOD-DELIVERY 1.0.0, not a rewrite of that already used version or its activated catalog. It creates no worker, schedule, service, spending, publication or wider sharing authority.

## Before presenting a media download

1. Resolve the exact approved file, production/version, byte size, SHA-256, intended recipient and existing delivery destination. Reuse the saved media; do not render it again to fix a link.
2. Verify that the exact provider object is active and available in its intended folder, and inspect trash/deletion state when exposed. A successful metadata or API read can still retrieve an object that is unavailable through the recipient's ordinary file interface. A menu saying “Delete forever” is a clue to investigate; it alone does not prove that the file is in Trash.
3. Verify download permission in the intended recipient's account/role. Record `capabilities.canDownload` or the connector's `can_download` when available. Inspect `copyRequiresWriterPermission`, item download restrictions and effective restrictions, plus applicable parent/shared-drive policies. Missing fields mean unknown. Google Drive's folder-list tool can expose `can_download` even when its single-file metadata tool omits it.
4. If a restriction is observed, correct only the download access already authorized for the intended recipient using a supported tool or the native Share > Settings controls, then reopen/read back the setting. Do not grant public access, new recipients, edit access or ownership to work around a download problem. A broader permission change retains its existing approval boundary.
5. Test an actual complete download through the intended delivery surface and authorized account/role where access allows. Compare downloaded bytes/size/hash with the exact approved output. Record the tested surface and account/role scope. An agent/API download, an enabled permission, a playable preview and the owner's successful phone save are different observations.
6. Give the owner a clearly labeled, clickable provider link in the final response. A temporary progress message or a URL inside a question card is not the only delivery. Label playback links as previews. Prefer a provider-returned download link/control when available; a rewritten `export=download` URL is not a fix until its actual behavior is checked. Do not expose signed bearer URLs.
7. Preserve the individual completion-email rule. Use the verified Drive delivery route for files above the mail provider's attachment limit; do not repeatedly attempt an oversized attachment. Record the exact link/file identity and real send receipt separately from download success.

## When the owner reports that it will not download

- Treat the recipient outcome as failed or unconfirmed immediately. Do not repeat the same link, create another unchecked URL, or claim that a successful internal fetch disproves the report.
- Inspect the actual screen and establish which application/surface it shows. Check exact file identity, active folder/trash state, intended role, visible Download control and actual error. Do not assert a permission, trash, sign-in or phone fault from an assumption.
- Reconcile previous operations before retrying. Preserve the original file, link, hashes and failed attempts.
- If the original object cannot be recovered through available tools, a single bounded, owner-authorized recovery copy of the exact existing bytes may be used in the established private destination. Confirm the new object is active, its download permission is allowed, its hash/size match and its recipient access is preserved. Record the old-to-new provider IDs and which link is current. A copy alone does not prove the owner's download now works.
- If native inspection requires sign-in or authorization that the connector cannot supply, save the exact blocker and follow [the standing sign-in email rule](SIGNIN_AUTHORIZATION_EMAIL_R1.md). Do not request sign-in as a substitute for checking available connected tools. If a verified independent recovery removes that dependency, cancel the obsolete request with one scoped update.
- Continue independent authorized work. A recipient's reported failure stays unresolved until a supported test in that context or the recipient's actual response establishes success. Never turn an optional reply timeout into acceptance.

## Required record

Keep filename/version, byte size/hash, old/current provider IDs and parent, active/trash evidence or honest unknown, intended recipient-role scope, observed download permission, actual test surface/result, any corrected setting and readback, primary owner-facing link, email receipt when applicable, owner-reported result, and the next action. Keep credentials, private correspondence and signed URLs out of public records.

The corrected copy's `can_download:true` is permission evidence, not physical-phone acceptance. Preserve this distinction in Command and delivery receipts.

## Incident and verification status

[The December 11 incident record](examples/DRIVE_DOWNLOAD_RECOVERY_20261211.json) binds the actual original and recovered MP4. The original was absent from the active folder listing; its exact trash flag was not exposed. The recovered copy was listed in the existing folder, Google reported download allowed, and its size/hash matched. The owner has **not yet confirmed a successful phone download**. This is not a validated successful mobile-delivery example.

## Primary provider references

- [Drive sharing and download controls](https://support.google.com/drive/answer/7166529).
- [Drive File resource: download capability and restriction metadata](https://developers.google.com/workspace/drive/api/reference/rest/v3/files).

Independent review of this supplement checks the exact text, links, incident evidence and claim limits. It does not certify a phone download, a changed native setting or another agent's adoption.

