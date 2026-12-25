---
name: frontend-design-implementation
description: Implement or fix approved frontend work and hand a specific build to an independent critic.
---

# Implement the design and hand off the build

Take work that needs integration or verification of a complex interaction. Use the goal, approved decision, sources and completion criteria in the handoff to choose the implementation and verification tools. Publish one candidate with its QA evidence.

## First-screen composition

For `concept-proof` with `compositionPlan.firstScreen`, verify the current `concept` result, part map, acquired source files, and insertion points before rendering. Integrate the named source component and its required dependencies at the target. Apply project typography, tokens, and content. Preserve the recorded proportions, hierarchy, or interaction that justified choosing the source. If a source or integration target is unavailable, report the exact gap to the director on the same card.

Build complete `a.html` and `b.html` screens with the same mock data, headline, and primary action. Give each arrangement a deliberate focal point and mobile order. Publish four frames with `npm run qa -- --build <directory> --concept-preview --label <card-id> --review-source a.html --review-source b.html`. Repeat `--review-source` for component files referenced in the block evidence. Return the variant and block IDs, part ID, implementation path inside that snapshot, the two frame keys, and the preserved trait visible there. Give the critic the original source frames or files through scoped review.

Use the approved option and source files in implementation. Run the normal journey QA for the finished build. Identify each reused block's actual implementation path and the desktop and mobile frame keys in that build's handoff. Give the critic the finished snapshot and any applicable visual comparisons when independent review is due.

## Standard build and handoff

1. Read the brief, approved `DESIGN.md` path or confirmed visual criteria from the card. Verify the project directory and primary journey. Preserve existing components, semantic tokens, and the agreed style.
2. Use `visual_card_id` to get the producer's `metadata.asset_receipt`. Read `manifest.path` (`ASSETS.md`), use the required `assets[].path`, preserve the crop, and set alt text. For a missing receipt or file, call `kanban_block` with the ID and gap.
3. Make the primary action's result visible. Check applicable states, focus order, visible focus, error recovery, responsiveness and reduced motion. Apply `motion-effect-adoption` when the brief specifies a primary motion scene. For 3D, verify the static alternative. Use demo data.
4. Run the site's standard QA. For the Studio runner, pass `-- --label <card-id>` and `--brief-dir <approved-directory-for-PRODUCT.md-and-DESIGN.md>` when the work has those documents. For a motion scene, use the command in `motion-effect-adoption`. For a B1 package, pass the producer receipt unchanged via `--asset-manifest <json-path>`. In B1, put `data-scene` with the brief's scene ID on each `img`. Place `house-on-slope` in `.hero .project`.
5. For audits, pass `--review-source` once per required file, relative to the example directory (`examples/landing/site` for B1). Hand off the hash, status, frames, and `metadata.review_snapshot` with the published report from one passing run. Keep the active `HERMES_HOME` when running QA and check `manifest_path` against the shared root in `studio-review-sources.path`. If the critic cannot access the local snapshot, publish the frozen build with the same hash to the configured review root. For B1 with a package, include the unchanged `metadata.package_check` from the same QA run.
6. For final delivery, pass the full `--git-revision` and the approved `--brief-dir` to QA. For external projects, pass `--source-checkout` and `--journey-spec` or `--motion-spec` per the brief. For Vite, use `--build-source`. Verify byte reproducibility and open-state coverage at four widths. Pass `--assets-doc` for a separate `ASSETS.md` required by the brief. Check the package with `preview --review … --verify`. For applicable axe `incomplete` results, record manual observations for the same QA run as directed by the README. Include `git_sha`, the `review.json` path, verification result, and required frame keys. If the QA report is truncated for the critic, publish it in `qa_parts` inside the snapshot per the README.
