# Existing scheduled access — GS 00 implementation

Status: this conversation is GS 00 and owns the authorized implementation work. This is its access/integration record, not a handoff waiting for another commander. The current canonical board, authentication rules, task owners and acceptance requirements remain in place.

The owner permits public GS operating instructions, assignments, progress and deliverables. Board confidentiality is therefore not a migration requirement. Account credentials and unrelated personal correspondence remain protected. [Public operating instructions](OPERATING_INSTRUCTIONS.md) are usable without a Command sign-in.

## Verified evidence

- All six original hourly schedules remain enabled and point at the current Space board. Their available update contract accepts prompts and scheduling/event fields, with no private credential-injection or environment-binding input. Inherited execution-environment details were unavailable.
- A subsequent real Board Watch execution completed at 2026-12-01T09:51:48Z. It reported attempting the newly required saved check-in but being stopped by interactive Space write authorization. Live readback still showed an unregistered coordinator. Its report is evidence of reading and an attempted write, not a saved registration or check-in.
- The existing GitHub connection reads this public repository and performs guarded writes interactively. The actual existing Board Watch subsequently created its bounded receipt at commit `b05078f333cd28d7e0f94f9ccfde8202deced681` and independently read it back. Its actual run completed at 2026-12-01T10:04:00Z and reported an exact JSON match. Work independently inspected the commit: only the authorized acceptance file was added, based on the expected implementation head, with a skip-render message. This proves that coordinator's authenticated scheduled GitHub write/readback; it does not provision Command API principals or verify the other five schedules.
- R6's existing owner session, Gmail and YouTube encrypted grant/restart acceptance remain valid. Those account connections are distinct from a scheduled helper's Command API principal.

## Proposed bounded route

Continue validating the existing GitHub connection as the public-board route. Routine board reads would require no secret. Retain authenticated, revision-guarded writes through the established GitHub app, immutable session references, one explicit task owner and preserved history. Test a real existing scheduled worker's guarded write/readback before relying on unattended check-ins. Do not call an interactive write or an enabled schedule proof of unattended operation.

This route changes the original storage/access plan. Implementation in this session must settle one canonical representation and verify how the existing R6 dashboard reads and writes it before cutover. Do not leave a writable GitHub board and a separately writable Space/Dropbox board competing as authority. Current files are an operating guide and a reviewable decision, not a second board. Keep Gmail, YouTube and account-changing operations on their existing authenticated paths with their current per-action approval requirements.

The bounded check passed on the existing hourly Board Watch: it wrote and independently read back only `tools-home/tools/command-center/acceptance/board-watch-github.json` on the existing implementation branch, with `[skip render]`. Work did not create this receipt interactively. Preserve that receipt and do not repeat the write hourly. This is capability evidence, not a second board, new worker, Command API credential or cutover. Space registration/check-in remains unsaved because its interactive write authorization is separate.

The current Command API plan still requires a supported credential channel for the existing workers. A custom OAuth MCP integration is another possible route, but its availability, exact per-session identity binding and unattended write support are not verified. Official documentation describes host-attached OAuth and plan-dependent custom MCP capabilities; it does not establish this account's eligibility or these six schedules' successful writes. Do not add a service, duplicate app, worker or timer as a speculative workaround.

## Remaining helper checks

The other five existing Pighead, Engineering, Distribution, Turkey and Analytics helpers now have a one-time bounded GitHub receipt/readback check in their existing prompts. Each uses only its own non-sensitive file under this directory's `acceptance/`, the current implementation branch and the established GitHub app. All prompt updates were independently read back with unchanged cadence, timezone, thread and enabled state. They do not redirect the canonical board, impersonate production chats, authorize provider operations or prove execution. The Pighead helper subsequently passed its actual test at 2026-12-01T15:23:32Z with receipt commit 34dbdd838ba3eee21b16e136229fd7fd62c5679d, independently inspected and fetched by Work. Four checks remain pending. Keep successful receipts instead of repeatedly writing them hourly.

## Acceptance before cutover

Preserve a fresh complete source snapshot and reconcile registered identities and explicit task ownership. Confirm one canonical destination, actual guarded scheduled read/write receipts, saved history/readback and restart/recovery behavior, then obtain GS 00's explicit cutover directive. Keep the current board active until that acceptance is complete. Never disable write authentication merely to make board information public.

Primary references: [custom MCP connections](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt), [OAuth authentication](https://developers.openai.com/plugins/build/auth), [scheduled tasks](https://help.openai.com/en/articles/10291617-scheduled-tasks-in-chatgpt). The deployed implementation and observed tool contracts remain the evidence for this account's actual capabilities.
