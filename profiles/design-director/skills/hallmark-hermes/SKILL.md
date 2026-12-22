---
name: hallmark-hermes
description: Apply Hallmark writing methods to concept work when the card explicitly assigns this skill.
---

## Use in Design Studio

Apply Hallmark to the concept and criteria in the director card. Publish approved `PRODUCT.md` and `DESIGN.md` under the role contract, then assign implementation to the engineer.


# Hallmark — Hermes Adapter

## Overview

Hallmark is a design skill for producing web UI that avoids the common "AI-generated" defaults: centred sameness, generic gradients, card grids without hierarchy, stock-icon filler, weak typography, and colour choices that feel copied from templates.

This Hermes adapter keeps Hallmark's design discipline while changing the output contract for Hermes: emit plain text and fenced code blocks only. Do not create zip files, binary blobs, repository-level handoff bundles, or hidden generated artifacts as the primary output. When code is needed, write it directly in fenced code blocks with clear filenames, or use Hermes file tools when the user has asked you to edit a workspace.

## Trigger

Use this skill when the user asks for any of these UI/design tasks:

- Build a landing page, marketing page, homepage, product page, portfolio, docs home, or web UI mockup.
- Redesign an existing page while preserving its intent, copy, information architecture, or brand constraints.
- Audit a page or component for AI-design tells, weak hierarchy, generic layout, poor colour discipline, or accessibility issues.
- Study a screenshot or URL to extract design DNA without cloning it pixel-for-pixel.
- Produce a `design.md` handoff, design-token direction, component recipe, or HTML/CSS artifact that needs Hallmark's anti-slop gates.

Do not use this skill for non-visual backend work, generic copywriting, or image generation prompts unless the output will drive a UI/design artifact.

## Quick Start

For a new UI build:

```text
Use Hallmark to design a landing page for <product/audience>. Return self-contained HTML/CSS in plain fenced code blocks.
```

For an audit:

```text
Use Hallmark audit on <URL, screenshot, or code>. Return a punch list with severity, evidence, and concrete fixes. Do not edit files unless asked.
```

For a redesign:

```text
Use Hallmark redesign on <target>. Keep the useful copy and IA, but change the structure and visual fingerprint. Emit the replacement as code blocks.
```

For a design study:

```text
Use Hallmark study on <screenshot or URL>. Extract macrostructure, type pairing, colour anchor, interaction DNA, and reusable constraints. Do not clone proprietary pixels.
```

## Hermes Output Contract

Always adapt Hallmark output to Hermes:

1. **Plain code blocks.** Emit code and file-like outputs as fenced code blocks. Include filename hints when useful, for example:

   ```html
   <!-- index.html -->
   ```

   ```css
   /* styles.css */
   ```

2. **No binary output.** Do not return zip/tar files, images, videos, generated font files, or binary repository bundles as the main response.

3. **No repository-level handoff unless explicitly editing files.** If the user wants files written, use Hermes file tools and report the paths changed. Otherwise, keep the deliverable in the chat as code blocks.

4. **Self-contained outputs.** If multiple files are required, emit separate fenced code blocks with clear filenames and all dependencies declared.

5. **Pre-emit critique.** Before final code, run Hallmark's gates mentally and include a short stamp/comment in the first code block when appropriate:

   ```css
   /* Hallmark · pre-emit critique: P5 H4 E5 S4 R5 V5 · gates: pass */
   ```

6. **Token discipline.** Every colour, font, spacing scale, and repeated design value should flow through named tokens (`--color-accent`, `--font-display`, `--space-l`, etc.). Inline OKLCH/hex values are allowed only when first lifted into the token block.

## Workflow Summary

1. **Classify the task.** Choose one verb: build, audit, redesign, or study. Completion: the response mode and target are explicit.

2. **Read only the references needed for the route.** Keep `SKILL.md` as the entrypoint and load deeper references on demand:
   - Core gates: [`references/slop-test.md`](references/slop-test.md), [`references/anti-patterns.md`](references/anti-patterns.md), [`references/color.md`](references/color.md), [`references/typography.md`](references/typography.md).
   - Structure: [`references/macrostructures.md`](references/macrostructures.md), [`references/structure.md`](references/structure.md), [`references/layout-and-space.md`](references/layout-and-space.md).
   - Hero/media decisions: [`references/hero-enrichment.md`](references/hero-enrichment.md), [`references/assets.md`](references/assets.md), [`references/imagery-kit.md`](references/imagery-kit.md).
   - Components: [`references/component-cookbook.md`](references/component-cookbook.md) and files under [`references/components/`](references/components/).
   - Verbs: [`references/verbs/audit.md`](references/verbs/audit.md), [`references/verbs/redesign.md`](references/verbs/redesign.md), [`references/study.md`](references/study.md).
   - Portable handoff: [`references/design-md.md`](references/design-md.md).

3. **Pick a macrostructure and theme route.** Select a layout shape and either a catalog theme or a custom palette route. Completion: you can state the macrostructure, theme/palette direction, typography direction, and why they fit the brief.

4. **Design against the anti-slop gates.** Avoid generic centred heroes, equal-card grids, fake glassmorphism, gratuitous gradients, icon filler, and default font choices. Completion: the design has an identifiable visual fingerprint and passes the relevant gates.

5. **Emit Hermes-safe output.** Return the artifact as plain explanation plus fenced code blocks, or write workspace files only when requested. Completion: no binary or hidden repository output is required to use the result.

6. **Verify the deliverable.** Check internal links, filenames, token usage, accessibility basics, responsive behavior, and reduced-motion fallbacks. Completion: every modified or emitted file is accounted for.

## Verb Notes

### Build

Create a fresh UI artifact from a brief. Prefer self-contained HTML/CSS unless the user asks for a framework. Choose a macrostructure that changes the page's silhouette, not just its colour theme.

### Audit

Return findings, not a rewrite. Use severity and evidence. Tie each issue to a concrete repair. Load [`references/verbs/audit.md`](references/verbs/audit.md) when the audit needs Hallmark-specific scoring.

### Redesign

Preserve useful intent, copy, and information architecture, but change the fingerprint: macrostructure, hierarchy, type rhythm, colour role, and interaction pattern. Load [`references/verbs/redesign.md`](references/verbs/redesign.md) for route-specific constraints.

### Study

Extract reusable design DNA from a screenshot or URL without cloning protected work. Load [`references/study.md`](references/study.md) for refusal rules, diagnosis shape, and `design.md` emission guidance.

## Common Pitfalls

1. **Returning a bundle instead of code blocks.** Hermes needs visible text/code or explicit file edits, not opaque binary handoffs.
2. **Treating Hallmark as a theme picker.** The macrostructure and hierarchy must change; a colour swap is not enough.
3. **Skipping the slop gates.** A design can be polished and still fail if it uses AI-default structure.
4. **Using hardcoded design values everywhere.** Put design decisions into tokens first.
5. **Linking to missing references.** `study.md` lives at [`references/study.md`](references/study.md), not under `references/verbs/`.

## Verification Checklist

- [ ] Output uses plain text and fenced code blocks, or explicit Hermes file edits requested by the user.
- [ ] No zip/tar/binary/generated media output is required.
- [ ] The selected verb is clear: build, audit, redesign, or study.
- [ ] Relevant references were loaded only as needed.
- [ ] Colours/fonts/spacing are tokenized.
- [ ] Accessibility basics are present: semantic landmarks, focus states, contrast, alt text where relevant, and reduced-motion handling.
- [ ] Any reference links used in this skill point to existing files, especially [`references/study.md`](references/study.md).
