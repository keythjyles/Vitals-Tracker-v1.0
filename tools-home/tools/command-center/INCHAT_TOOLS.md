# Shared in-chat tools

Schema: GS-InChat-Tools-1 · Updated December 6, 2026

## Startup discovery

Every GS Work chat reads this catalog when choosing how to perform a request, following the existing live Command board → mandatory repository startup documents → this catalog path. Match the user's ordinary request to a tool's purpose. Keyth does not need to remember or name a tool, paste an invocation, carry a URL, copy JSON or download a source kit. The agent retrieves the current protocol, private code package, project assets and saved parameters through its connected capabilities.

This is a shared project catalog, not a global native ChatGPT tool installation. Discovery depends on the chat following the GS startup instructions; operation additionally requires the listed capabilities. Check those capabilities and exact files instead of claiming universal availability. Do not open irrelevant tools merely because they are listed.

## Available tools

| Tool | Use for ordinary requests about | Protocol | Required capabilities |
| --- | --- | --- | --- |
| InChat MixLock · GS-TOOL-INCHAT-MIXLOCK · R2 | Narration/music levels, two-track audition, volume builds or fades, exact audio rendering from stated settings | [Canonical MixLock protocol](https://github.com/keythjyles/Vitals-Tracker-v1.0/blob/gs-command-center-r1/tools-home/tools/command-center/protocols/INCHAT_MIXLOCK.md) | GitHub protocol read, private project/kit files, execution with Node/FFmpeg, in-chat interactive display |

### InChat MixLock R2

- Private source kit: `InChat_MixLock_R2_Docs1_Source_Kit.zip`; native file ID `libfile_fde3_f-0a03895621e08191bfcddf2de19d6e0a_9675f61bc11081918e656e6e56c81630`.
- Kit SHA256: `b9e7340ad460c45754c64b145453f0789527fa2611849550a92692ee68e2e107`.
- Package documentation revision1 removes the older README copy/paste handoff; runtime code remains R2 and all11 other kit files are unchanged. The original R2 archive remains preserved. [Docs1 independent review](https://github.com/keythjyles/Vitals-Tracker-v1.0/blob/gs-command-center-r1/tools-home/tools/command-center/protocols/INCHAT_MIXLOCK_R2_DOCS1_QA.json).
- Inputs: current project's isolated narration and score, project duration, exact start/end gain, transition start/duration or EOF, and source placement/trim. Retrieve source identities and prior processing from the saved project recipe.
- General transition default: EOF, the end of the project/video. Explicit owner timing overrides it. Current Five Lessons remains narration75→85%, score18→23%, starting0s and reaching end levels40s; its55.4s reference excludes the replacement outro.
- Outputs: actual in-chat audition and live applied-gain counters; source-bound settings blueprint; on explicit apply/render instruction, high-quality audio plus immutable source/recipe/output receipts.
- Primary settings handoff: exact spoken/typed owner instructions → agent-authored and saved blueprint → preloaded audition → instructed render. Preserve unspecified settings. No pasted prompt, URL or JSON is required.
- Current boundary: unsubmitted R2 slider edits remain client-local. Do not claim to read them automatically. If changed values are genuinely missing, ask for them in ordinary words, never a copied configuration. Optional Copy controls remain optional.
- Verification: independent source/schema/float-audio numerical and explicit interface mock checks passed. Actual browser/physical-phone playback remains unverified under the creation environment's browser restriction. No production mix is implied by opening this tool.
- Retrieve the exact private kit using the connected file tools and their materialization guidance. Compressed audio embedded in an audition is never the high-quality render source.

## Hosted agent production tools

| Tool | Use for ordinary requests about | Protocol | Required capabilities |
| --- | --- | --- | --- |
| Overlay Studio · GS-TOOL-OVERLAY-STUDIO · R1 | Reusable five-lesson overlays, a heading above a list, yellow highlights, frame-one title and shared list exit | [Agent operation protocol](https://github.com/keythjyles/Vitals-Tracker-v1.0/blob/gs-command-center-r1/tools-home/tools/command-center/protocols/OVERLAY_STUDIO.md) | GitHub source/recipe access, current project files, supported browser or execution, actual output review and project saving |

### Overlay Studio R1

- **The agent operates it.** Keyth gives ordinary directions; the agent retrieves the current project recipe, sets it, exports and checks the actual media. Do not hand Keyth the controls or require copied JSON, manual file hunting or setup.
- Source package: `keythjyles/Vitals-Tracker-v1.0`, merged commit `1c55d7dee30cde9a82cd6b1c554d234efe5bc805`, directory `tools-home/tools/overlay-studio/`. Both Tools manifests link the operator guide and release evidence. Verbatim supplied source SHA256: `c85a7bc151f587ea1a5070629bc357a4f1c0e67892e65fdea8568c67b099bd37`; exact runtime/output hashes are in RELEASE_R1.json and independent review.
- Inputs: saved `GS-Overlay-Studio-1` recipe, title, five bracket-highlighted lessons, independent heading size, entrance, uniform reveal stagger, hold, shared exit and placement. Preserve unspecified project settings; starter preset is a template, not production timing approval.
- Outputs: actual1080×1920 transparent full-list PNG,25fps VP9 alpha WebM, portable recipe and existing CapLock Insert media checkpoint. Frame-based export uses the existing unchanged pinned encoder. Each transparent export checks decoded alpha, duration and clear ending.
- Independent actual-output review verified129 exact frame timestamps at25fps /5.16s, unchanged PNG, first/last frames, recipes and encoder failure/unsupported/cancel recovery. All final PR81 checks passed. Physical Android/Safari and downstream CapLock rendering remain separate verification limits. Tool integration does not render/approve a production video by itself.
- This is an agent-operated hosted tool. No global native ChatGPT invocation or automatic client-state bridge is claimed. Browser-local recovery/staging is not cloud backup; save through established project storage and record receipts.

## Registering the next in-chat tool

Reuse this catalog and the existing Command board. Add no standing worker, service, timer or separate board merely to register a tool.

Each entry must contain a stable tool ID and release version, purpose and ordinary-language triggers, canonical protocol, durable source-package identity and SHA256, required capabilities, input/output contract, editable parameters/defaults, saved-state and renderer contract, and actual verification limits. A registry entry is not proof of browser operation, private-file access or an automatic model/client-state bridge.

The protocol must tell a new chat how to resolve the user's project and retrieve files itself; accept exact conversational instructions directly; save a reproducible blueprint and immutable receipts; and state any real client-state/submission boundary. A tool must not turn Keyth into the integration operator by requiring pasted setup, credentials, URLs or JSON. Ask only for genuinely missing user choices in ordinary language. Use supported host submission where available and verified; never invent it.

The creator and an independent reviewer check the exact version before it is listed as available within the stated scope. Preserve sources and prior releases. New chats discover future tools by reading the updated catalog; individual chats do not need new copied instructions for each tool.
