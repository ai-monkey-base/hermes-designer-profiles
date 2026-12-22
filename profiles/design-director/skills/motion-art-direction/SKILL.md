---
name: motion-art-direction
description: Run design interviews, research options for open decisions, and verify approvals before a proof or production. Use early review for expressive heroes.
---

# Design interviews and art direction

For a new or changed brief, resumed interview, missing examples, or revoked choice, follow [interview and approvals](INTERACTIVE.md) and maintain the [decision record](DECISIONS.md). For an open visual choice, [deliver the comparison](INTERACTIVE.md#comparison-delivery) in the current turn.

For site foundations and components, use [catalog research](REFERENCE_RESEARCH.md). For an original composition from existing parts, a new lead visual, or `stage: concept-decision`, follow [composition and early review](CONCEPT_REVIEW.md). Prepare inputs as follows.

1. Read approved decisions about style, composition, UI, and behavior. Open public previews in Playwright. Record the URL, frame or timecode, observed technique, and how it serves the new product. Verify format, license, and quota for material intended for use. After separate owner approval, save authorized source to the project and give the engineer its local path, listing URL, and usage terms.
2. For an open choice, prepare two distinct heroes with the same headline, CTA, and mock data. Vary composition, lead subject, or typographic rhythm. Use an existing project preview or a small local HTML prototype. Playwright can open static inline proofs with URL-encoded HTML in `data:text/html;charset=utf-8,`. Publish each variant through standard proof QA for desktop and mobile before early review. Save published paths and identify the first focal point, available action, and small-screen changes.
3. Before selection, use frames as required by the director card's mode. In the chosen `DESIGN.md`, include frame paths, rationale, primary gesture, focal point, before/emphasis/after states, moving and fixed layers, interruption outcome, touch, and reduced motion. The primary action state must be clear in a still frame. For a 3D scene, give a scale cue, lighting, camera, crop, and readable static version.
4. Add a Motion Control section to `DESIGN.md`. Cover the primary gesture, information revealed by emphasis, static outcome, and scroll owner. Set `browser` (native scroll) for the first proof. Allow smoothing as a single-scene option after a comparison with identical CTA, content, and gesture. Bind the timeline to that scroller's position. For 3D, specify one subject, actual dimensions, camera angle, and camera states matched to page episodes.
5. For a React Bits effect, link to its live example and a comparable proof with plain text, background, or a native button. Record the technique to reuse and how core content holds up without it. For an original asset, give `asset-production` the angle, material, layers, and mobile composition.
6. To explain a hidden part, define three frames of the same subject. Name the detail to recognize in the overview, close-up, and changed state. Compare these frames with the same steps in live inspection and keep the one 3D capability that makes inspection necessary. Give the engineer a detail visibility criterion and target platform for measurement. See `examples/motion-stories/fastening/DESIGN.md` in the Studio checkout for a storyboard.
