# Existing scheduled access — R7 implementation decision

This conversation is GS 00 Command Work. The supported route is implemented and deployed on the existing service: connected GitHub app → existing GS Command workflow with short-lived OIDC identity → guarded Command reducer → existing Dropbox ledger. No worker secret, OAuth client, service, schedule, timer or new board was added. [The protocol](GITHUB_BOARD_PROTOCOL.md) specifies exact reads, self-registration, separate check-ins and saved-receipt verification. [RELEASE_R7.json](RELEASE_R7.json) is the definitive current acceptance receipt.

Keyth permits public routine GS operational records. This removes board confidentiality as a migration requirement; account credentials and unrelated personal correspondence remain protected. Authenticated writes and provider/action approval remain required.

## Verified implementation and live evidence

All six original helpers passed real bounded GitHub capability checks before their existing prompts were updated to the R7 protocol. Their cadence, timezone, enabled state, thread and identities remain preserved. The fixed backend validates signature, issuer/audience, immutable repository/owner, approved workflow/ref/commit, hosted runner and validity and fetches the request at the immutable commit. It records a sanitized delivery receipt and independent saved readback. Helpers remain support-only, without mailbox/account/management privileges.

The source sequence160/all240 blocks/all13 original conversation IDs and original owners are saved in the same populated ledger. All six actual separate scheduled check-ins are saved and independently verified: coordinator46730265811, Pighead46725342958, Engineering46726901099, Distribution46729318716, Turkey46729986793 and Analytics46736428905. Analytics' preserved own checkpoint saved at20:19:51.524Z; no other session's check-in was manufactured. Finalize46739852114 saved COMMAND at20:38:13.137Z, with independent read46740036414 confirming all19 sessions, all240 retained source blocks and unchanged original owners. Follow the release receipt for subsequent checkpoints.

The current GS00 Work's owner-authorized management request also saved/readback verified through the same workflow. It retains the exact registered implementation identity, explicit owner direction and original assignment/transfer guards. Current management is not a request for a different commander to act.

## Authority and recovery

The public snapshot authority field controls the migration: LEGACY means the original Space remains authoritative during acceptance; COMMAND marks the explicit verified cutover. The pinned Space source was freshly compared: all240 original block IDs/hashes match. Earlier private archives and conflict/retired history remain preserved. GitHub request files form a delivery journal for one runtime ledger; they are not another writable board.

The18:55 existing-service replacement retained imported history and GS00's first actual checkpoint. Final post-cutover replacement dep-dc7j3cvf3r2c73a30mo0 reached LIVE at20:45:42Z; independent read46741433983 retained COMMAND, all19 sessions,240 source blocks, original owners, all six checkpoints and current operating instructions. All six regular operating prompts were saved and independently verified with their other settings unchanged. Shared setup is complete; exact evidence is in RELEASE_R7.json. Space writes previously had no confirmed save; a routing notice is successful only when actually read back. Do not invent a saved old-board check-in or claim a queued workflow is API acceptance.

Earlier capability and connection evidence remains in the acceptance directory, R3–R6 receipts and chronological implementation ledger. The old Space interactive-write failure and absent raw-secret injection no longer require a duplicate integration: R7 uses the existing verified connection. Gmail/YouTube grant status and action approval remain separate from board access. No repeated Google setup is needed for unchanged current grants.
