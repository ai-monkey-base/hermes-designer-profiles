# Motion tools and libraries from video references

| Need | What to open and verify |
| --- | --- |
| 3D with camera | In vanilla projects, reuse Three.js and the B5 approach. For React, check [React Three Fiber](https://github.com/pmndrs/react-three-fiber). R3F 9 matches React 19. Verify target project peer versions and touch controls. |
| Refraction | The Reel's `liquid-glass-js` name is ambiguous. Try SVG-first [`@liquidglassjs/core`](https://github.com/Amir-Abushanab/liquid-glass-js), with CSS for simple frosted glass. Check renderer availability, readability, hit testing, and disposal in each required engine. |
| Animated gradient | Use [`@shadergradient/react`](https://github.com/ruucm/shadergradient) with compatible R3F and Three.js in React. Check local texture provenance, static color, and how to disable motion. |
| Liquid metal | [Paper Liquid Logo](https://github.com/paper-design/liquid-logo) is a demo under [PolyForm Shield](https://github.com/paper-design/liquid-logo/blob/main/LICENSE). For adaptation, use `LiquidMetal` from [Paper Shaders](https://github.com/paper-design/shaders), an Apache-2.0 library for vanilla and React. Provide an original mark and a static equivalent. |
| GitHub | Open the primary repository and get a permalink, license, and original example. Use the browser, `git`, or `gh` to read public code, or the reading section of the built-in `github` skill when available. |
| Claude Code | The standard frontend engineer uses Codex. If the card explicitly chooses Claude Code and CLI access is configured, use the built-in `claude-code` skill or the [CLI](https://code.claude.com/docs/en/cli-reference). Run from the agreed isolated directory. For `claude -p`, use `--tools` with only the required tools, such as `Read,Edit,Write`. Pass the relevant excerpt. Verify diff and browser behavior as for Codex output. |
| Obsidian and Textura starter | For a vault from [Textura starter](https://github.com/textura-agency/next16-claude-starter), select relevant Markdown notes on scenes, assets, and tokens. Save agreed decisions in the project's `DESIGN.md`. If work needs the user's vault, use the built-in `obsidian` skill when available. |

Install only the selected package in the project after the proof. Pin the actual version in the project lockfile. Use public previews for style references.

## Timeline and ScrollTrigger

For complex scenes, try Timeline + ScrollTrigger with native scrolling. Compare the same content and action with CSS or WAAPI. Check actual progress scrolling in both directions, resize, mobile swipe, keyboard, CTA visibility with motion disabled, and `revert()` on media change or scene exit. Pin the container and animate child layers. If selected, follow `gsap-scrolltrigger` and pin GSAP in the lockfile. [ScrollTrigger](https://gsap.com/docs/v3/Plugins/ScrollTrigger/) · [GSAP standard license](https://gsap.com/community/standard-license/).

Keep one scroll owner and update loop per project template. Remove extra smoothing, repeated reveals, and background loops that convey no information. For hold interactions, preserve standard confirmation without a timed hold. Use standard CSS effects and native controls in application forms.

## React Bits

1. Select one component for the approved scene. For React with shadcn, add `"@react-bits": "https://reactbits.dev/r/{name}.json"` to the existing `registries` object in `components.json`. The role ships the fragment in `integrations/mcp/react-bits.registry.json`. Use `view_items_in_registries` or the pinned shadcn CLI with `view @react-bits/SplitText-TS-CSS`, then `add @react-bits/SplitText-TS-CSS --dry-run`. Choose TS or JS and CSS or Tailwind for the project. Inspect proposed files and dependencies before writing. If the endpoint is unavailable, obtain the same item from the pinned revision in [`public/r`](https://github.com/DavidHDev/react-bits/tree/c58b18c20c0ef0e22a22b01fec3ae2ff59f5d5e3/public/r). [Registry setup](https://reactbits.dev/get-started/mcp) · [Installation](https://reactbits.dev/get-started/installation).
2. Record the exact upstream revision link, item name, notice, and license text in the target project. Check the actual diff and peer dependencies after `add`. MIT + Commons Clause allows project integration subject to its terms. The profiles distribute the link and recipe. [Terms](https://github.com/DavidHDev/react-bits/blob/c58b18c20c0ef0e22a22b01fec3ae2ff59f5d5e3/LICENSE.md).
3. For Split Text, start with one heading. Preserve `h1`, the full accessible name, and a visible static variant for reduced motion and late loading. Keep a native button and focus for Star Border and disable the decorative pulse for reduced motion. Use Aurora only when the scene calls for a background. Check a readable static background under reduced motion and without WebGL. [Split Text](https://reactbits.dev/text-animations/split-text) · [Star Border](https://reactbits.dev/animations/star-border) · [Aurora](https://reactbits.dev/backgrounds/aurora).

## Lenis after comparison

Compare A with native scroll and B with Lenis using identical GSAP scenes, CTAs, and data. Reuse `examples/motion-stories/scroll-pilot/README.md` from the Studio checkout. Keep real touch and native scrolling under reduced motion on the first run. Record effects on the gesture, anchor focus, PageDown, nested list, returning to the tab, and re-entry. Keep native scrolling if Lenis provides no benefit on the page.

- Standalone Lenis uses `autoRaf: true` and the recommended CSS. Call `destroy()` on exit. Lenis controls idle behavior.
- Lenis with GSAP uses `autoRaf: false` and a single `gsap.ticker`. Multiply seconds by 1000 for `lenis.raf()`. Update `ScrollTrigger` from the scroll event. On media change or exit, remove the ticker callback, unsubscribe, and destroy the instance. Use the default scroller for ordinary document scroll. If the project uses ScrollSmoother, keep a single active smoothing engine.

With `anchors: true`, check URL and focus transfer. If a smoothed anchor intercepts the next PageDown, call `lenis.reset()` before the native key action and preserve browser behavior. Remove the handler during cleanup. Keep native scrolling for nested lists, for example with `data-lenis-prevent`. [Lenis 1.3.30](https://github.com/darkroomengineering/lenis/blob/v1.3.30/README.md) · [ScrollSmoother](https://gsap.com/docs/v3/Plugins/ScrollSmoother/).
