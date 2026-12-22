---
name: review-animations
description: Review motion using the diff, sources, and browser frames on the assigned card.
---

# Motion review

1. Check the manifest and full QA report under the critic contract. Match sources, state PNGs, and browser reduced-motion measurements to the same build. Block the review and name the gap if evidence is missing.
2. For portable motion QA, read the exact specification in `review_snapshot.motion_spec`. Match `motion_scenes` results for scenes in the brief against the transition spec. Open before, emphasis, and after frames on desktop and mobile from the same snapshot. Verify the trigger and visible change, including interruption, replay, and reduced motion. For a scroll scene, check `input` and recorded actions. `wheel` proves wheel input and `swipe` proves emulated touch. Verify any specified reverse gesture and final state. For GSAP or canvas, tie the visible frame to measured progress or a DOM marker and the build hash. Use a separate operator measurement for physical phone smoothness. A stable final PNG proves the state. Assess pacing through intermediate frames and actual browser actions. For key or complex scenes, read `normal.recording`, open the PNG filmstrip, and tie findings to one action and observed pacing. The operator plays WebM by key from `review_snapshot.recordings`. If the card requires an independent fresh run, read the published rerun report and verify its hash. This profile reviews evidence via `review-files`. If evidence is complete and the promised transition is absent, give `REQUEST_CHANGES` with the affected frame and retest method.
3. Apply the [Emil criteria](STANDARDS.md) to relevant sources, frames, and the specified browser measurement. For grouped entrances, use [choreograph](CHOREOGRAPH.md).
4. In Kanban, record the observation, source location or frame, and retest method. In `metadata.motion_review`, include `build_sha256`, `manifest_path`, files read, and viewports checked. Record confirmed browser measurements as engineering QA evidence. Assign fixes to the engineer.

For a 3D narrative, use the static/3D pair to identify where the hidden detail is visible. Verify forward and reverse steps, normal and reduced motion, and the fallback without WebGL from published sources, PNGs, filmstrips, and the report for the same SHA. In device reports, distinguish cold load from activation, network textures from posters, and active-phase p95 frame intervals from idle frame counts. Confirm smoothness only for the measured device.
