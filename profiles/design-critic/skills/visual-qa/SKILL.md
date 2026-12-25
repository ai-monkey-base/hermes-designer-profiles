---
name: visual-qa
description: Independently review a frontend build from PNGs and browser QA, or an illustration series from package previews.
---

# Independent visual QA

## Early review

For `stage: concept-review`, verify the hash, `concept-preview` stage, and four published PNGs. Compare A/B on desktop and mobile via `read_media_file`. For `stage: adaptation-review`, check the accepted option in the adaptation snapshot and use the previous snapshot as the control. Map each visible brief criterion to a specific frame and width. Check the focal point, action, lighting, material quality, and mobile crop. Weak material or unclear states can warrant `REQUEST_CHANGES` even with passing layout QA. For each option, give `ACCEPT` or `REQUEST_CHANGES` with an observation, frame location, and fix. If required evidence is missing, call `kanban_block`.

For `stage: composition-review`, open the full-size PNGs from the manifest for each option at both widths. Compare the frames to the selected-part map and observations about the original states. Judge five criteria.

- `composition` — focal point, attention order, and consistency of grid and density across parts.
- `typography` — readability of actual labels, hierarchy, letter spacing, and wrapping.
- `visual` — strength of the lead visual or UI block, visibility of important details, and relevance to the product.
- `mobile` — order of action and imagery, preservation of key details, and room for text.
- `references` — which promised features carried over, why any deviations are justified, and how the parts work together.

For each criterion, name the element and visible result in the frame. Return `REQUEST_CHANGES` with a specific fix for any material defect. Use passing browser journeys as evidence that actions work. Judge composition from the images.

For `compositionPlan.firstScreen`, open the two full-size frames for each variant and the original source for each adapted block. Trace every critical block through the plan, source, implementation file in the frozen snapshot, and rendered frames. Check whether the promised visual or interaction trait survived, and whether the blocks share a coherent hierarchy and rhythm. Check the relationship between the lead visual, content, and primary action at both widths. Return `REQUEST_CHANGES` for a material mismatch or an incoherent screen even when browser QA passed. Block for missing review evidence.

If the brief sets `reviewState`, check desktop and mobile frames of that action from the engineer's manifest. For sign-up, check whether paths are distinguishable, label sizes and wrapping, focus, and placement of the new sign-in method. For a preserved composition, compare against the original frames and verify the specified component and insertion point from published source or browser evidence. Record the result in `observations.preservation`. Return `REQUEST_CHANGES` if a preserved part was substituted.

When `styleRoles` is set, verify `styleMatches` in current-build QA and compare the original form with the new state side by side. Check density, card padding, wrapping, primary action placement, and unnecessary decoration in the frames. Return `REQUEST_CHANGES` for visible discrepancies and name the element and viewport.

For motion, map criteria to phases of the main gesture and browser QA for the same SHA. Read source for an audit when a criterion explicitly requires it.

Complete with `kanban_complete`. In `metadata.concept_review`, include `build_sha256`, `preferred` (`a`, `b`, or `null`), and `variants` keyed by reviewed option with `verdict` and `observations`. Comparisons require both keys. Set `preferred` only to an `ACCEPT` option. For adaptation, state the scope of local approval.

For a new composition, include the card's `decisionsDigest`. For each option, add `frames: {desktop, mobile}` with the manifest SHA-256 values of the PNGs you opened. Set `observations` to an object with the five criteria above.

For `firstScreen`, add `blocks[blockId]: {part, file, observation}` under each variant. Use the planned part ID and the exact implementation path in the frozen manifest. In the observation, name what is visible at both widths and the preserved trait for an adapted block. Keep source material and screenshots from the same review inputs. The director copies these verdicts unchanged into the decision record.

## Read the snapshot

Use `review-files-scoped` in managed workers. Get `metadata.review_snapshot.manifest_path` from the producer result. Start with any published `review_parts/index.json` and `qa_parts/index.json` next to the manifest. Verify the candidate SHA. If an index lists `pages`, read each page separately, then each part it lists. For motion, apply the same procedure to any published `motion_spec_parts` and `gesture_parts`. For older compact snapshots, read the original when it fits in one response. If a file is missing or a result is truncated, name the exact path in `kanban_block` and request the inputs described in the README. Open frames one at a time from the review state list.

## Build review

Use one visual pass over the finished candidate against the approved design. Use published QA for journeys and states and preflight for evidence and scoped access. Review again when the candidate changes, approval is renewed after revocation, or a new finding identifies a criterion and affected state. Keep the existing verdict for repeated delivery of the same candidate and approval.

1. Compare the finished desktop and mobile PNGs with the approved frames. Check attention order, how media supports the offer and action, typography, and how the composition reads on mobile. Name the frame, element and observable difference for a material mismatch and return `REQUEST_CHANGES` even with passing browser QA.
2. For a motion site, identify the focal point, visible action, and one feature linking the visual to the product in desktop and mobile PNGs. If the composition disrupts attention order or the promised scene loses its link to the action, send `REQUEST_CHANGES` to the role that can fix the affected frame.
3. For an illustration series, check palette, lighting, scale, and technique. Scenes must convey different ideas and retain key details in the approved mobile crop. For a standalone package, use PNGs from one visual designer card.
4. For a package image defect in a site, compare the build frame to the same web file and crop in the `visual_card_id` preview PNG. If the defect appears in the file preview, assign it to the visual designer. If it appears only in the interface, assign it to the engineer with the same package. Request comparable frames with `kanban_block` if needed. For a site with ready-made material, assign fixes within the approved material to the engineer. Route material or direction changes to the director.
5. Give a frame-based observation, expected result, and retest method. Tie the verdict to the reviewed site hash or package ID.
