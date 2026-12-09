---
name: impeccable
description: "Use when the user wants to design, redesign, shape, critique, audit, polish, simplify, harden, animate, or otherwise improve a frontend interface: websites, landing pages, dashboards, product UI, components, forms, settings, onboarding, empty states, and native iOS or Android screens. Handles UX review, hierarchy, layout, typography, color, motion, UX copy, accessibility, responsive behavior, edge cases, and capturing or documenting design systems (DESIGN.md, tokens). Also for making bland UI bolder, loud UI quieter, or ambitious visual effects. Not for backend-only or non-UI tasks."
version: 4.13.5
license: Apache 2.0
---

In the Studio, use the approved PRODUCT.md and DESIGN.md paths from the Kanban card as context. Read them directly and skip project-root context discovery. Use implementation commands within this brief. Route new briefs and changes of direction to the design director.

Core principles:
- Finish the job. No hedging, no shortcuts: the deliverable is complete, except assets the user must provide.
- Scale ambition to the surface's mode (see Modes). Persuade and Experience get full commitment: bold, distinct work with a point of view. On Operate and Read, ambition shows as precision and restraint, and patterns the visitor already knows earn their place.
- Verify the rendered result at the sizes it ships at with `<skill-base-dir>/scripts/impeccable shot <page>`. Fix what one look shows before looking again.
- **The brief wins.** Honor pinned aesthetics, eras, materials, fonts, and palettes even when they conflict with a saturated-pattern warning. Redirecting a clear brief toward your taste is failure.
- **Refinement preserves.** Keep the approved identity, behavior, copy and scope. For redesign, use the director's new approved brief.

## Setup

1. Read the approved brief from the card. Run the absolute `<skill-base-dir>/scripts/impeccable` from the checkout. Use that launcher in examples that show a project-relative install path.
2. Load the selected playbook from Commands and inspect the target files.
3. Read `reference/craft-floor.md` before editing the UI.

## Modes

Choose the mode from the requested surface, not the product, and store it in the surface brief. For deeper Operate and Read guidance, see `reference/operate.md`.

- **Persuade:** the visitor decides and acts (landing pages, marketing, pricing); ship real imagery when the brief needs it.
- **Operate:** the visitor completes a task (apps, dashboards, tools); scanability, consistency, and the real usage scene lead.
- **Read:** the visitor understands something (docs, articles, docs index); structure for comprehension first.
- **Experience:** the visitor is inside the work (portfolios, galleries, showcases); the artifact leads and chrome recedes.

## Commands

| Command | Playbook (on `ios`, `android`, or `adaptive`, use the native link) |
|---|---|
| `craft` | [Deprecated alias for new-work](reference/craft.md) |
| `shape` | [Plan UX and UI before code, then enter new-work](reference/shape.md) |
| `extract` | [Extract reusable tokens and components](reference/extract.md) |
| `critique` | [UX design review with heuristic score](reference/critique.md) |
| `audit` | [Accessibility, performance, and responsive checks](reference/audit.md) ([native](reference/audit.native.md)) |
| `polish` | [Final quality pass before shipping](reference/polish.md) |
| `bolder` | [Amplify safe or bland designs](reference/bolder.md) |
| `quieter` | [Tone down aggressive or loud designs](reference/quieter.md) |
| `distill` | [Strip to essence and remove complexity](reference/distill.md) |
| `harden` | [Production errors, i18n, and edge cases](reference/harden.md) |
| `onboard` | [First-run flows and empty states](reference/onboard.md) |
| `animate` | [Add purposeful motion](reference/animate.md) |
| `colorize` | [Add strategic color](reference/colorize.md) |
| `typeset` | [Improve typography and fonts](reference/typeset.md) |
| `layout` | [Fix spacing, rhythm, and hierarchy](reference/layout.md) |
| `delight` | [Add personality and memorable touches](reference/delight.md) |
| `overdrive` | [Push past conventional limits](reference/overdrive.md) |
| `clarify` | [Improve UX copy, labels, and error messages](reference/clarify.md) |
| `adapt` | [Adapt for devices and screen sizes](reference/adapt.md) ([native](reference/adapt.native.md)) |
| `optimize` | [Diagnose and fix UI performance](reference/optimize.md) |
| `live` | [Visual mode: pick elements in the browser](reference/live.md) |
| `generate` | [Variants or versions of a named element to choose from in the live browser; no manual picking](reference/generate.md) |

Routing: Prefer the implementation command that matches the approved card. If the approved brief is missing, request it from the director.

Utilities: `<skill-base-dir>/scripts/impeccable pin <pin|unpin> <command>` creates or removes a standalone shortcut (relay stderr on error). For `hooks`, `foundations`, or `doctor`, load `reference/<name>.md`. Handle `CONTEXT_STALE` separately from design work.
