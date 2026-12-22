---
name: visual-qa
description: Independently review a frontend build from PNGs and browser QA, or an illustration series from package previews.
---

# Independent visual QA

## Early review

For `stage: concept-review`, verify the hash, `concept-preview` stage, and four published PNGs. Compare A/B on desktop and mobile via `read_media_file`. For `stage: adaptation-review`, check the accepted option in the adaptation snapshot and use the previous snapshot as the control. Map each visible brief criterion to a specific frame and width. Check the focal point, action, lighting, material quality, and mobile crop. Weak material or unclear states can warrant `REQUEST_CHANGES` even with passing layout QA. For each option, give `ACCEPT` or `REQUEST_CHANGES` with an observation, frame location, and fix. If required evidence is missing, call `kanban_block`.

For `stage: composition-review`, open the two full-size PNGs from the manifest. Apply the same check to each A/B variant of a new composition. Compare the frames to the selected-part map and observations about the original states. Judge five criteria.

- `composition` — focal point, attention order, and consistency of grid and density across parts.
- `typography` — readability of actual labels, hierarchy, letter spacing, and wrapping.
- `visual` — strength of the lead visual or UI block, visibility of important details, and relevance to the product.
- `mobile` — order of action and imagery, preservation of key details, and room for text.
- `references` — which promised features carried over, why any deviations are justified, and how the parts work together.

For each criterion, name the element and visible result in the frame. Return `REQUEST_CHANGES` with a specific fix for any material defect. Use passing browser journeys as evidence that actions work. Judge composition from the images.

If the brief sets `reviewState`, check desktop and mobile frames of that action from the engineer's manifest. For sign-up, check whether paths are distinguishable, label sizes and wrapping, focus, and placement of the new sign-in method. For a preserved composition, compare against the original frames and verify the specified component and insertion point from published source or browser evidence. Record the result in `observations.preservation`. Return `REQUEST_CHANGES` if a preserved part was substituted.

When `styleRoles` is set, verify `styleMatches` in current-build QA and compare the original form with the new state side by side. Check density, card padding, wrapping, primary action placement, and unnecessary decoration in the frames. Return `REQUEST_CHANGES` for visible discrepancies and name the element and viewport.

For motion, map criteria to phases of the main gesture and browser QA for the same SHA. Read source for an audit when a criterion explicitly requires it.

Complete with `kanban_complete`. In `metadata.concept_review`, include `build_sha256`, `preferred` (`a`, `b`, or `null`), and `variants` keyed by reviewed option with `verdict` and `observations`. Comparisons require both keys. Set `preferred` only to an `ACCEPT` option. For adaptation, state the scope of local approval.

For a new composition, include the card's `decisionsDigest`. For each option, add `frames: {desktop, mobile}` with the manifest SHA-256 values of the PNGs you opened. Set `observations` to an object with the five criteria above.

## Read the snapshot

Use `review-files-scoped` in managed workers. Get `metadata.review_snapshot.manifest_path` from the producer result. Start with any published `review_parts/index.json` and `qa_parts/index.json` next to the manifest. Verify the candidate SHA. If an index lists `pages`, read each page separately, then each part it lists. For motion, apply the same procedure to any published `motion_spec_parts` and `gesture_parts`. For older compact snapshots, read the original when it fits in one response. If a file is missing or a result is truncated, name the exact path in `kanban_block` and request the inputs described in the README. Open frames one at a time from the review state list.

## Build review

1. Compare actual PNGs to the card criteria. For a site, check composition, typography, attention order, readability, and how imagery works alongside text and the primary action. Name the element, state, and viewport. Use available evidence for contrast, focus, responsiveness, and reduced motion.
2. For a motion site, identify the focal point, visible action, and one feature linking the visual to the product in desktop and mobile PNGs. If the composition disrupts attention order or the promised scene loses its link to the action, send `REQUEST_CHANGES` to the role that can fix the affected frame.
3. For an illustration series, check palette, lighting, scale, and technique. Scenes must convey different ideas and retain key details in the approved mobile crop. For a standalone package, use PNGs from one visual designer card.
4. For a package image defect in a site, compare the build frame to the same web file and crop in the `visual_card_id` preview PNG. If the defect appears in the file preview, assign it to the visual designer. If it appears only in the interface, assign it to the engineer with the same package. Request comparable frames with `kanban_block` if needed. For a site with ready-made material, assign fixes within the approved material to the engineer. Route material or direction changes to the director.
5. Give a frame-based observation, expected result, and retest method. Tie the verdict to the reviewed site hash or package ID.
