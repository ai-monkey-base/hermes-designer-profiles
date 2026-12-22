---
name: asset-production
description: Source and create visuals for a first proof, a site, or a subject shown in multiple states. Verify and publish the package against the brief.
---

# Produce an illustration package

## Visual proof before approval

For `stage: concept-proof`, use the draft `CONCEPTS.md` and prepare two small local pages, `a.html` and `b.html`, plus `index.html` in `briefs/<root-id>/<round>/concept-preview/`. Show each material in a real composition with a shared `h1`, CTA with `data-primary-action`, and mock data. Use supplied material or create an agreed sketch. For photos, illustrations, and 3D, vary angle, light, scale, and mobile crop where they change the image. One authorized source with different crops is acceptable. For typography, HTML is enough. Account for the actual fonts. Save proof material provenance with the draft brief.

For layer assembly, changes to one subject, or an incomplete set, read the [series workflow](IMAGE_SERIES.md) before motion or layout work. Use the production routes allowed by the brief for a local proof, including native `image_generate`.

From the Studio checkout, run `npm run qa -- --build <concept-preview> --concept-preview --label <card-id>`. Keep the active `HERMES_HOME`. The build stays in the local project. The critic's `review_snapshot.manifest_path` must be under the shared root in that Home's `studio-review-sources.path`. If the snapshot is inaccessible to the critic next to the project, republish the frozen build with the same `build_sha256` to the configured shared root. Open published `concept-a-desktop`, `concept-a-mobile`, `concept-b-desktop`, and `concept-b-mobile` to check crop and readability. Complete via `kanban_complete` with a neutral description, `build_sha256`, `qa_status`, and `metadata.review_snapshot`. The independent critic and director judge preference. Keep proof files for rereading. Publish the approved package through the workflow below.

If `CONCEPTS.md` requires images, crops, or positions, write expectations to `concept-spec.json` next to the proof and pass it with `--concept-spec` in the same command. The Studio README documents the format and negative test. Fix mismatches against the agreed frame. Agree on any criteria changes with the director.

## Controlled 3D proof

For a material comparison on one subject, `stage: material-study`, or a mobile poster, use the [material study recipe](MATERIAL_STUDY.md).

For a subject narrative, fix one master model, cameras, and details to check. Produce hero, close-up, exploded, inspection, and mobile poster views from the same source. For a derived runtime model, compare silhouette, scale, and key fastener details at matching angles. Compare two lighting setups with a fixed camera and name the visible difference. If the brief requires photographic context, compare a direct render with one generated environment or material from the same approved source. Verify shape and lighting. Record the method, tool version, rights, format, mobile crop, fallback, and decision in `ASSETS.md`.

## Package for an approved direction

1. Verify each scene's purpose, series consistency criteria, and required crops against `DESIGN.md` and the card. Use references with verified rights for the intended use. Send a reference to a generator only when transfer is permitted.
2. For original raster artwork, use `image_generate` through the role's Hermes provider with suitable capabilities and approved costs. Save the original. For multiple states of one subject, follow the [series workflow](IMAGE_SERIES.md). For ready-made material, use approved files. On failure, use an authorized substitute and record its provenance.
3. Prepare web assets and review PNGs. For a standalone series, save a PNG per approved crop for the critic to check via Vision. Use FFmpeg for cropping and optimization and ffprobe for codec and actual dimensions. Verify file size and key details on desktop and mobile against the brief. Inspect PNGs via Vision. For motion, prepare the required moving layers, maintain agreed angle, light, and scale, and include a readable poster or still. Map layers and previews to scene IDs in `ASSETS.md`. Verify actual generated dimensions.
4. For each image, record purpose, relative paths to original/web/PNG files, formats, pixel dimensions and byte sizes, crop variants, author or source, license or usage basis, references, and draft alt text or decorative status in `ASSETS.md`. For generated images, include the provider and model from the tool result. Open delivered files at their published paths before closing the card.
5. Save `receipt.json` in the package with `visual_card_id`, `manifest: {path, sha256}` for `ASSETS.md`, `assets: [{scene, path, sha256, viewport?}]` for web files, and `previews: [{path, sha256}]` for PNGs. Use absolute paths, SHA-256, and scene IDs. When reissuing an accepted package, use its files as approved input. Run `npm run qa -- --publish-package <receipt.json>` from the Studio checkout. Reuse the receipt on resume. Include it in `metadata.asset_receipt` and publication output in `metadata.package_review`.
