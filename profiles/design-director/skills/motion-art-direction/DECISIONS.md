# Design decisions and transition validation

For a new site or a new round of a changed brief, maintain `briefs/<root>/<round>/DECISIONS.json` in the project. Use the current Kanban `board`, `root`, `round`, and `revision`. Before a card exists, draft in the original chat. Write the file with the actual root ID before first approval. For a live chat without a board, use `board: desktop` and a stable project or session ID. Use the historical decision for finished or dispatched revisions. Validate the next round afresh.

## First impression and reference

Record `visualIntent` with `priority` (`visual`, `interaction`, or `balanced`), `notice`, `action`, `outcome`, and a `references` array. For `visual`, add `subject: {description, desktop, mobile, response}` after showing one subject in two layouts and getting an explicit owner reaction to its suitability. `response` includes the current revision and reply reference. In approved `Autonomous`, record `assessmentRef` pointing to the director's assessment of both frames. Each reference has `source`, `evidence` (frame or timecoded clip), and `checks: [{state, expected}]`. For example, at the 390 px starting state, the plate shadow is visible, the rectangular backdrop edge is absent, and one action is active. Map these features to frames in `CONCEPTS.md` and pass them to the critic.

Record a particular source or technique explicitly chosen by the owner as `status: specified` with `choice` (ID, path, URL, or exact description), an `observation` about verified use, and the current revision's `response`. A suggested link stays a candidate in an open comparison.

For an exact local adaptation of a chosen composition, use `researchScope: reuse` and `baseline: {ref, comparisonDigest}` with the verified choice. Set `composition` to `retained` with the same `previousChoiceRef`. All decisions must be `retained`, `specified`, or `not_applicable`. For an open visual choice, use `focused` or `full`. Transfer also requires an updated brief and verification of the new snapshot.

When the product gesture depends on frame completeness or order, add `visualIntent.imageSeries` with `states: [{id, change}]` in presentation order, `fixed: {camera, lighting, framing}`, and `route: {kind, ref}`. Use `existing` for a verified set or a source with separable layers, `local` for an agreed local production method, `generate` for generation allowed by the brief, or `search` for targeted research with the incomplete-set action in `onMiss`. For `generate`, set `provider` only if the owner chose one. Otherwise, use the configured route with the required capabilities. `ref` links to the source or production decision. Give the record to the proof assignee. Use one frame to establish appearance and a series to establish state transitions.

## Decision list

| ID | Compare |
| --- | --- |
| `theme` | Character, palette, materials, and anti-references. |
| `typography` | Fonts on actual copy, roles, and mobile wrapping. |
| `composition` | Focal point, order, and CTA on desktop and mobile. |
| `icons` | Consistent set for required actions, readable size, and labels. |
| `controls` | CTA and key controls in required states. |
| `navigation` | Visitor journey and how to return to the previous step. |
| `motion` | Trigger, information revealed by movement, touch, and reduced motion. |
| `assets` | Ready-made or original visual, photo, illustration, or 3D. For 3D, compare angle, inspection, format, and static view. |
| `catalog`, `product`, `cart` | For stores, also compare product selection, detail inspection, and cart states. Use `scope: storefront`. |

Set `scope` from the agreed current version. A single exhibit without catalog, product page, or ordering is `scope: site` even if a store is planned later. Add decisions that materially affect the project. Use `cinematic-hero`, `3d-scene`, and `video-background` for distinct choices in those areas. For example, separate 3D when choosing among renders, an interactive model, and a ready-made scene. Group independent decisions when one reply can resolve each one. For an out-of-scope area, record the reason and obtain explicit agreement to exclude it. One response can approve the entire displayed exclusion list.

When two areas share one answer, link each to its own comparison and explicitly picked use. One case can serve different questions when each shows a different technique. On a new `brief` check, matching preview sets, uses, and response references leave the repeated choice open for clarification. For an approved snapshot, resume against its checksum.

## Record the answer

Use `board`, `root`, numeric `round`, `revision`, `scope`, `mode` (`interactive` or `autonomous`), and the `decisions` array. For autonomous mode add `delegation: {"revision":"rev2","ref":"<owner-reply>"}`. Point `ref` to an observable original chat reply or the exact Kanban comment that quotes or links it. Check the original reply before recording it. File validation checks completeness and linkage. Use the reply reference from chat or the card.

<a id="доказательства-поиска-и-показа"></a>

## Search and presentation evidence

Use `researchScope: full` in a new file for a new site or a changed overall direction. Use `researchScope: focused` for a local change. Set `mainDecision` to the main open question's ID. In a full brief, compare ready-made templates under `composition` or a separate `site-template` decision.

Add at least one targeted search to `searches` for each open decision.

```json
{
  "source": "horizonx.so",
  "channel": "library",
  "query": "collectible product launch",
  "outcome": "matched",
  "result": "Three storefronts, two with open demos. The selected one has a separate product view.",
  "ref": "<session record of the call and result or exact comment containing both>"
}
```

- Use `21st.dev`, `horizonx.so`, `behance.net`, or `motionsites.ai` for `source`. MotionSites channels are `designs` and `backgrounds`. 21st.dev channels are `template`, `theme`, `component`, `site`, `logo`, and `inspiration`. HorizonX uses `library` and `tools`. Behance uses `gallery` with a query starting with `site:behance.net/gallery`. For other catalogs, record actual source, method, query, result, and evidence reference.
- Use `matched` for relevant results, `no_match` for inspected but empty or irrelevant results, and `blocked` for access, quota, or budget limits. For `blocked`, record the exact limit, substitute, and `fallbackApproval: {revision, ref}` from explicit owner approval.
- A full brief covers 21st.dev `template`, `theme`, and `component`, HorizonX `library` and `tools`, Behance with two distinct queries, and MotionSites. Record a visual language query in `theme`, `assets`, or `typography` and a UI or motion query in its relevant decision. A focused brief covers 21st.dev, HorizonX, Behance, and MotionSites for the open change. Active `motion`, `cinematic-hero`, and `3d-scene` require MotionSites `designs`. `video-background` requires `backgrounds`. This applies to individual comparisons too. Assign searches to their respective decisions before validating the main question.

For each `candidate`, record `id`, `label`, `source`, `preview`, `observation`, `use`, `useMode`, `format`, and `rights`. For an external source, use the public asset or author URL. Record the package type in `format` and acquisition terms or “public viewing, adaptation terms unverified” in `rights`. Use `reference` for an observed technique, `adapt` for source reuse, and `local` for project or original material. For a source explicitly selected by the owner, use `status: specified` with `useMode: adapt` and put its URL or original path in `choice`.

For a new brief with 21st.dev, HorizonX, Behance, or MotionSites candidates or a chosen adaptation, set `referenceArtifacts: true`. For each such catalog candidate shown, add `capture: {path, sha256}` with a local PNG, JPEG, WebP, GIF, MP4, or WebM within the current `DECISIONS.json` directory. Capture media per [research rules](REFERENCE_RESEARCH.md#local-reference-presentation). Keep the public preview link in `preview`. The presentation validator uses the local `capture`. Use distinct examples. If only one frame is available, obtain approval for the shorter shortlist.

When the owner chooses `adapt`, record `artifactKind` before brief approval. Use `prompt` for a ready prompt, `code` for source code, `figma` for an editable design, and `asset` for original media or a model. Keep the selection preview in `capture`. Use the task's format when the goal is unambiguous. If formats lead to different outcomes, show available formats and ask one question.

After acquisition, add `referenceFiles[<decision-id>]` with `{kind, source, path, sha256, rights, approval: {revision, ref}}`. Match `kind` to `artifactKind` and `source` to the selected URL or path. For `prompt`, save `.txt` or `.md`. For `code`, save source or a ZIP with verified files. For `figma`, save a downloaded `.fig`, or a `designUrl` for the relevant page or frame with `node-id` and local JSON `{fileKey, nodeId, layers, ref}` based on inspected structure. Record visible layer or component names in `layers` and the structure inspection result in `ref`. Use the local file or JSON for `path` and SHA. For `asset`, save the original in the brief's format. In `approval`, cite the current reply permitting acquisition or use. Adding the receipt preserves the approved decisions checksum. `concept` and `production` validate format, source, rights, approval revision, and file.

Show at least six candidates per visual question. Add all verified relevant options that offer a distinct direction. Record `recommendation` and `choice` using displayed IDs. For a shorter shortlist, record `shortlistReason` and at least two distinct search attempts with results. After showing the comparison and getting explicit agreement to the shorter list, use `status: fallback`, `reason`, and `response`. Leave the choice open if nothing can be shown. For `not_applicable`, record `question`, `reason`, `status`, and `response` approving exclusion.

After presentation, record `delivery: {revision, ref, comparisonDigest}`. Use the original Desktop chat message link or stable ID, or the panel that actually opened with the comparison, for `ref`. A worker's relay comment does not prove delivery. Get `comparisonDigest` from `comparisons[ID]` in `interview` output. Record the separate owner answer for `accepted` or `fallback` in `response: {revision, ref}`. For `delegated`, `response` points to explicit delegation. Deliver the shortlist and recommendation in the original chat in all cases. Local validation checks the record and comparison hash. Verify delivery and responses against the actual chat history.

Write the interview's owner-facing questions, option labels, observations, and explanations in Russian before running `interview`. The comparison message renders these fields directly. Keep typography samples in the language of the project copy.

For an open visual question, set `label` and `preview` with a public preview URL or local path. For `typography`, set `sample` to identical copy across previews. For `motion`, record `action` and `result` from a viewed clip, interactive example, or before-and-after frames. Open the actual preview before recording it.

Reopen affected decisions in a new revision. For focused rounds, carry forward unaffected decisions as `status: retained` with `choice`, `previousChoiceRef` pointing to the prior choice, and a current `response` approving retention. One approval can cover the displayed retained list. For a new full brief, revisit active choices for the current direction. Check brief changes and approval of the full list against the new checksum.

## Composition and snapshot

For new placement of major screen parts or a new lead visual, record `compositionPlan: {mode, direction, parts}`. For `mode: assemble`, require at least one part with `useMode: adapt`. Each part has `id`, `use` with placement and intended changes, `source`, and `kind: prompt | code | figma | asset`. Save an acquisition receipt in `referenceFiles[part.id]` under the source selection rules. For `kind: prompt`, save chosen text in `.txt` or `.md` and describe the exact technique and verifiable state in `use`. The engineer implements it in the project's stack. For `useMode: reference`, give `source` and the visible technique in `use`. For `useMode: original`, describe the new part in `use` and results of checking existing options in `reason`. Use `mode: original` when all parts are original work based on references.

For a new first screen, set `composition.impact: first-screen` on its entry in `decisions` and use `compositionPlan.firstScreen` to map every critical block to part IDs in both assembled layouts. For example, `{ "profile-header": { "a": "portrait-header", "b": "compact-header" }, "media": { "a": "media-strip", "b": "media-grid" } }`. Keep the same content and primary action in both. The same part can serve both if its placement or relationship to another block changes.

- Give each mapped part a precise `target` in the implementation. For `adapt`, use an actual `code`, `figma`, or `asset` source. Record its exact file or component in `component`, the visible trait in `preserve`, and the verified source file, SHA, and usage terms in its existing receipt.
- For `original`, record `checked: [{source, reason}]` with the inspected project or external options and their concrete mismatches. Keep supporting references and prompts as separate parts. An adaptation used in a later state belongs to that state.

For this workflow, `visualIntent.subject` includes the static focal point on desktop and mobile and the assessment required by the mode, including with `priority: balanced` or `interaction`. For small interfaces, the main UI block can be the focal point.

With `researchScope: reuse`, a lead visual change still requires `compositionPlan`. Keep the original component in the brief directory and record `baseline.sourceFile` and `baseline.sourceSha256`. List preserved parts in `compositionPlan.preserve` and set `parts[].target` to the precise insertion point for each edit. For local secondary asset edits only, set `assets.impact: secondary` and explain it in `observation`. Record unchanged assets as `retained`.

For a changed journey in a new or preserved composition, set `visualIntent.reviewState` to the browser journey ID, such as `signup`. Use the same ID in `journey-spec` for QA. Eligibility requires desktop and mobile frames after the same step, named `journey-<id>-<viewport>-<motion>-<step>.png` per the manifest. For control copy-only edits, use `controls.impact: copy`.

For a changed journey inside a preserved composition, record reused visual roles in `visualIntent.styleRoles`, for example `["heading", "primary", "field", "back"]`. In `DESIGN.md`, name the original form primitives or classes. In `compositionPreview.qa`, include `{path, sha256}` for the published `qa.json` copy in the brief directory. The validator checks the build SHA, reviewed frames, and coverage of the roles on desktop and mobile in that journey.

For `firstScreen`, copy the frozen `qa.json` as `compositionPreview.qa: {path, sha256}` and the four manifest PNGs as `compositionPreview.frames.a.desktop`, `frames.a.mobile`, `frames.b.desktop` and `frames.b.mobile`, each with `{path, sha256}`. Keep the copies within the brief directory. Set `compositionPreview.build_sha256` to the build from the published snapshot.

For an Interactive owner comparison, approve `compositionPlan.firstScreenReview: "desktop-owner"` for a new Hermes Desktop brief. Use `"owner"` for other channels and ongoing owner comparisons without Desktop journal evidence. Set `compositionPreview.decisionsDigest` and add `blocks.a` and `blocks.b`. Each block entry has `{part, file}` with the planned part ID and its implementation path in the frozen manifest. In Desktop, save each frame at `<frame-sha256>/concept-<variant>-<viewport>.png` within the brief directory. The hash in its path binds the chat attachment identity to those bytes. Run `preview` with the build SHA and send the returned comparison message.

After the Desktop owner replies, run `desktop-choice` with the build SHA and chosen ID. The owner can write `A`, `B` or `Выбираю B` on the first line and give reasons on later lines. Use the returned `conceptApproval` as-is. The gate reads the original profile's native journal in read-only mode. It matches the four frame paths in one completed assistant message and a later submitted owner reply in the same project chat. `production` verifies those message IDs again. The journal records published media directives and the submitted reply. Pixel loading in the renderer is checked in a live Desktop acceptance run.

For `"owner"` comparisons, add the `framesDigest` returned by `preview` and the original message ID as `presentationRef` to `conceptApproval`. Its separate `ref` points to the owner's explicit reply choosing `a` or `b`.

When an early critic reviews the comparison, set `compositionPreview.probeTask` and copy `review: {task, decisionsDigest, build_sha256, variants}` from the critic. For both `a` and `b`, record `{verdict, frames, observations, blocks}`. Use the desktop and mobile SHA values in `frames`. In `blocks[blockId]`, record `{part, file, observation}` with the planned part ID, implementation path from the frozen snapshot, and what the critic saw at both widths. For an adapted block the observation compares the rendered result to the original source. The selected variant must have `ACCEPT`.

For a preserved layout or a previously approved brief using the single-proof route, use `compositionPreview: {build_sha256, desktop, mobile, probeTask, review}`. Use separate `{path, sha256}` PNGs and a critic review of `{task, variant, decisionsDigest, build_sha256, verdict, frames, observations}`. Observations cover `composition`, `typography`, `visual`, `mobile`, `references`, and `preservation` when applicable. Verify producer and critic cards through Kanban for either route. Adding the snapshot preserves the brief hash.

## Validation commands

Run `decision-gate.mjs` from the active installed `motion-art-direction` skill. For a card, pass expected coordinates from the current board and root and the site type from the approved scope. In the handoff, include absolute paths to the decision file and verified script, round coordinates, site type, and returned `decisionsDigest`. For external projects, keep the script in the profile or a trusted Studio checkout.

```sh
node "$studio_decision_gate" interview "$studio_decision_file" "$studio_board" "$studio_root" "$studio_round" "$studio_revision" "$studio_site_scope" typography motion
node "$studio_decision_gate" brief "$studio_decision_file" "$studio_board" "$studio_root" "$studio_round" "$studio_revision" "$studio_site_scope"
node "$studio_decision_gate" concept "$studio_decision_file" "$studio_board" "$studio_root" "$studio_round" "$studio_revision" "$studio_site_scope"
node "$studio_decision_gate" preview "$studio_decision_file" "$studio_board" "$studio_root" "$studio_round" "$studio_revision" "$studio_site_scope" "$studio_comparison_digest" "$studio_comparison_choice"
node "$studio_decision_gate" desktop-choice "$studio_decision_file" "$studio_board" "$studio_root" "$studio_round" "$studio_revision" "$studio_site_scope" "$studio_comparison_digest" "$studio_comparison_choice"
node "$studio_decision_gate" production "$studio_decision_file" "$studio_board" "$studio_root" "$studio_round" "$studio_revision" "$studio_site_scope" "$studio_comparison_digest" "$studio_comparison_choice"
```

- Run `interview` before showing open visual questions. Pass up to three question IDs. It checks coordinates and comparison readiness. Send its complete `message` as a normal reply and wait for the owner to choose in chat. The legacy `questions` field is empty. On failure, complete the shortlist or propose another way to view the examples.
- Run `brief` before requesting brief approval. If there are open decisions, continue the interview. Read `decisionsDigest` from the passing result. Once that exact revision is approved, add `briefApproval: {revision, ref, decisionsDigest}`.
- Run `concept` before rendering the proof or handing it to a producer. The producer uses the approved revision and receipts from the handoff. On failure, report the specific open decision or missing input.
- Run `preview` before showing a new composition or making an autonomous choice after early review. Pass the published proof's `build_sha256`. For an Interactive owner comparison, omit the variant ID to validate the pair. For the critic route, pass the accepted variant ID. Keep the approved build and variant for `production`.
- Run `desktop-choice` during the owner's reply in the original Desktop chat. It uses the current Hermes profile and session when exported by the runtime. If they are missing, append the original profile name and full Desktop session ID after the variant. The first producer uses the captured approval and the same journal through the shared Hermes Home when rerunning `production`.
- Run `production` after the owner chooses and before dispatch. First verify that the displayed pair includes the chosen ID and that the early critic accepted it where required. Record `conceptApproval: {revision, ref, decisionsDigest, comparisonDigest, choice}`. Use the displayed proof's `build_sha256` or, for a compact text comparison, the SHA-256 of the displayed comparison file. Take the expected digest from the proof or saved presentation and expected variant ID from the original reply. In Autonomous, `conceptApproval.ref` points to the director's recorded choice, and `delegation` proves authorization. The first producer reruns `production` before changing the project.

Validation returns `ok`, stage, `decisionsDigest`, and reasons. Exit code `1` requires more interviewing or fixing the record. Reuse a passing result only with matching coordinates and checksums. Local adaptation for comparison is part of the proof. Full implementation requires separate direction approval.
