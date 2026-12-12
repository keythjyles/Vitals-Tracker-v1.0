# Masters, editorial cuts, derivatives and reusable recipes · R1

Reference: GS-PRODUCTION-MODEL-20261212-1C97D305  
Authority: Keyth's direct clarification in the GS00 conversation, December 12, 2026.  
Scope: required production terminology, provenance, automation boundary and performance attribution. This supplements current GS methods; used method versions, stored assets, historical receipts, protected Recipe01, release permissions and existing owners remain intact.

## The governing distinction

Lineage identifies the exact source master and actual processing parent. A recipe identifies the processing instructions applied to that source. Recipe identity does not establish, change or merge lineage.

A1 and B1 may use the same recipe or different recipes. They retain their own source masters, artifact identities and measured publications in either case.

| Term | Definition | Result |
| --- | --- | --- |
| Master | An established editorial composition, preserved as an exact immutable source version | A source identity and its own permanent production family |
| Cut | Deliberate material cutting, splicing or restructuring of an editorial composition | A new master, with its editorial-source provenance retained |
| Derivative | Automated application of a selected, source-compatible recipe to an exact master | A separately identified artifact within that master's lineage |
| Recipe | Reusable processing instructions: trimming, reframing, speed, audio effects, graphics or other permitted transformations | A versioned processing choice, reusable across masters |

A materially edited cut is not merely another derivative of the old master. A derivative remains a derivative unless deliberately cut into a new editorial composition; that cut is then registered as a new master.

A new master is not required for every codec export or recipe adjustment. Masterhood describes the editorial composition. Exact file versions, exports and processed artifacts still retain their own bytes and hashes; changing bytes may never silently replace an already registered immutable source.

## Reuse examples

| Source master | Result | Selected recipe | Lineage / primary comparison reference |
| --- | --- | --- | --- |
| Master A | Derivative A1 | R1, exact selected version | A |
| Master B | Derivative B1 | The same R1 version | B |
| Master A | Derivative A2 | R2 | A |
| Master A | Derivative A3 | R1 again, if deliberately requested | A |
| Derivative A1, deliberately restructured editorially | New Master C | Editorial cut; not a derivative recipe run | C is the new root; A1 and A remain recorded source provenance |
| Master C | Derivative C1 | R1 or another selected recipe | C |

These are illustrative identities, not existing production registrations, release instructions or claimed render results.

The first two rows demonstrate cross-master reuse. The first and third demonstrate different recipes applied to one master. The first and fourth demonstrate that an ordinal output label does not force a recipe choice. A repeated request must first reconcile any existing successful artifact or uncertain run; it is not permission to create accidental duplicates.

The protected production Recipe01 retains its actual saved settings and restrictions. Duplicate it into a new recipe number before changing any of its controls; never revise protected Recipe01 in place. The abstract labels R1/R2 in this example do not redefine or renumber that recipe.

## The editorial boundary

Cuts remain editorial work. A person or authorized creative agent uses discernment to decide what to remove, rearrange, splice or reconstruct and deliberately registers the resulting composition as a new master. Software may render those editorial decisions; that does not convert the editorial cut into an automated derivative job.

Derivative automation operates within the selected recipe and the declared master. It does not independently choose to remove a lesson, reorder a message, combine scenes from several productions or reconstruct the narrative to improve a score.

Classification follows the actual intent and change in composition, not just the name of an editing operation. A predefined leading/trailing trim can be a derivative transform. Selecting and recombining lessons is an editorial cut. An instruction involving graphics or effects can belong to a recipe without giving the executor authority to rewrite the message.

If a requested operation would cross the editorial boundary, the executor stops only that operation and returns it to the existing editorial owner. It must not silently substitute a different cut, master or recipe. Routine technical fixes within the selected recipe remain the creator/reviewer team's work; this rule adds no general owner-approval stop.

## Automation objective

The objective is complete automation of derivative execution:

1. Resolve the selected immutable master and selected recipe version.
2. Confirm source identity, authorization, applicability and required assets.
3. Resolve source-dependent values deterministically; freeze those values for this run.
4. Apply the recipe and render the derivative.
5. Validate technical results and compare with the exact recorded source/parent.
6. Preserve the output, lineage, recipe snapshot, references and receipts.
7. Produce the finished artifact and route independent quality verification under existing rules.
8. Hand the verified artifact to the applicable delivery/release process.

No routine manual editing should be necessary to complete a valid derivative run. A reviewer finding a correctable recipe/execution defect sends it to the responsible creator/executor, followed by a new exact-version check. If editorial judgment is required, that task belongs in the cut workflow.

Automatic execution and independent verification are compatible. Neither a successful render nor a pipeline status grants permission to schedule or publish. Preserve the actual current release process, including any required cover and email approval, platform permission and manual Facebook restrictions. Do not infer release approval from a recipe, a reused recipe's prior approval or another master's approval.

This section defines the intended automation contract. It does not claim that every stage is currently implemented, hosted, capacity-cleared, connected or independently accepted. Existing engineering checkpoints and actual run receipts determine operational readiness.

## Keep recipe definitions separate from run bindings

A reusable recipe contains the operations, parameter definitions, compatibility requirements and referenced processing assets. Its version and definition hash identify the instructions. An application/run separately binds those instructions to one exact master, resolved inputs and output.

For example, “remove seven decoded frames at each end” can be the same instruction on two masters with different frame rates. The resolved elapsed seconds and final runtimes can differ while the recipe definition remains the same. Record both the shared instruction and each run's resolved values. Do not change the source or claim the outputs should have the same duration.

If processing instructions or referenced assets change, create a new immutable recipe version or a separately identified recipe, within the established numbering rules. If only the selected master changes, that alone does not require another recipe identity.

Source compatibility must be checked. If a recipe cannot be applied to a master, report the incompatibility and return it to the responsible owner; do not silently alter the recipe to force a render. The owner may deliberately select another compatible recipe or approve a new version.

## Required records

These are a conceptual data contract for implementation reconciliation, not a claim that the current engine exposes every named field.

| Record | Keep separate and source-bound |
| --- | --- |
| Master | Stable master ID, editorial composition identity, immutable source version/asset, filename, bytes/hash, permanent family, and editorial-origin references when it was created by a cut |
| Recipe definition | Stable recipe ID, immutable version, definition/parameter hash, compatibility conditions and referenced asset hashes |
| Derivative application/run | Stable run ID, derivative/output ID, master ID and exact source hash, actual parent ID/hash, recipe ID/version/hash, resolved parameters and assets, executor version, run status and receipts |
| Output artifact | Exact filename/version, byte size/hash, family-relative location, validation findings, independent review and preservation/delivery receipts |
| Publication | Platform/account, actual native publication ID, exact published artifact/version, time, cover identity, release approval/receipt and source-bound observations |
| Comparison/baseline | Exact related master and publication references, actual comparison parent, platform/cohort/window and time/event mapping used |

Store master, recipe and publication identity as separate fields. Do not derive a parent from a title, matching duration, numeric prefix, similar thumbnail or recipe name.

For a direct derivative, the actual processing parent is its selected immutable master. Existing explicitly authorized derivative-on-derivative branches remain valid history and require their exact actual parent. They stay within that master family until a deliberate editorial cut establishes a new master. An implicit cascade remains disallowed.

Output byte hashes and provenance identity are different facts. Two renders can have identical bytes without making their source-master records or publication measurements interchangeable. Preserve intentional source/artifact records and existing deduplication rules; do not erase distinct lineages or active deliveries because their hashes match.

## Cuts establish a new root without erasing history

When a cut creates Master C from A or A1:

- Preserve the source A/A1 unchanged.
- Register the new composition as C with its own immutable source version and permanent root family.
- Retain explicit editorial-origin references to the exact A/A1 assets and any additional sources.
- Place C's derivatives, covers, recipes, lineage and receipts beneath C's family under the existing preservation procedure.
- Keep C's baseline and publication observations separate from A's. A cross-cut comparison can be recorded as an editorial experiment, with the actual sources and limits stated.
- Preserve old families, active objects, provider IDs and receipts. This clarification performs no migration, rename, move, deletion or rerender of existing media.

“Original” in a direct-derivative instruction means the exact registered source master for that family. It does not mean the earliest historical ancestor before all editorial cuts.

Existing N_original-name filenames remain valid and retain the source production name. A1/B1 are explanatory labels, not an instruction to rename files. When an existing prefix denotes a recipe number, retain that historical convention; explicit master/run/recipe fields remain the authority.

## Performance attribution and comparison

Every resulting derivative has its own identity and each publication has its own measured history. Applying R1 to A and B does not let us merge A1 and B1 into one creative or give them a shared master baseline.

Compare a derivative first with the exact master/parent referenced in its lineage, using separately identified actual publications and compatible platform, audience/cohort and observation windows. Where the master has several publications, record which one or defined set supplies the baseline; there is no anonymous universal baseline just because the master is known.

To check unintended changes, compare exact source media with the derivative: scene/order preservation, resolved trim bounds, framing, speed/pitch, narration, score/effects, graphics and ending. For time-series production graphs, retain the recipe's source-time to output-time mapping and identify any non-alignable intervals. A shortened or faster timeline must not be compared at identical timestamps without alignment.

A master's production graph can be a reference or hypothesis about likely engagement patterns. It is not a substitute for the derivative's measured data. Never copy likes, retention, ovation or other publication observations from one platform/publication into another as if measured there.

Recipe-level analysis may group applications to study a reusable transformation, while retaining master and publication strata. Paired within-master comparisons and source-specific evidence are needed before attributing a performance change to the recipe. Cross-master differences alone do not establish a recipe effect.

## Acceptance examples for implementation

| Check | Expected result |
| --- | --- |
| A1 and B1 use the same exact R1 version | Allowed; each preserves its own master, source hash, output and baseline |
| A1 uses R1 while A2 uses R2 | Allowed; both trace to A with distinct application/output identities |
| A1 and A3 deliberately use R1 | Allowed subject to existing run reconciliation; no forced new recipe merely because another derivative exists |
| Recipe settings change | Preserve old version; bind the new exact version/hash to later runs |
| Master B is a materially restructured cut of A | B becomes a new master with editorial-origin A; B1 derives from B |
| A1 is deliberately cut into C | C becomes a new master; C1 derives from C; A/A1 history remains |
| Renderer chooses to remove/reorder a lesson without editorial direction | Not permitted as an automatic derivative decision |
| Same R1, different source frame rates | Same definition can be reused; each run records deterministic resolved values |
| R1 is incompatible with the selected source | Report incompatibility; do not silently mutate recipe/source |
| A1 and B1 happen to have identical output bytes | Hash equality does not merge their recorded lineage or publications |
| A new artifact is rendered successfully | It still requires exact independent verification, preservation and applicable release permission |
| An earlier derivative name or recipe number looks similar | Not sufficient source or parent evidence |

## Adoption and preservation

Apply these owner-defined distinctions when describing or planning new work. The existing GS-METHOD-DERIVATIVE 1.1.0, used 1.0.0/1.1.0 evidence and protected Recipe01 remain preserved. This supplement does not rewrite old method fingerprints or activate a different catalog.

Existing Engineering owns implementation reconciliation and verification against these examples. Existing coordinator/production/distribution/analytics owners retain their duties and schedules. A saved method or board message is not proof that all agents have consumed it or that an inactive chat has started.

For future process findings, record the concrete production/run, exact source/output/recipe versions, what was expected, what actually happened, independent findings, correction and observed platform outcomes. Use that evidence to refine a separately versioned method; distinguish the rule, actual implementation, verified operation and audience result.

