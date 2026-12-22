# frontend-engineer integrations

- [Context7 MCP](mcp/context7.yaml) provides public library docs. The [role config](../config.yaml) preapproves both documented methods for the connected server.
- [shadcn MCP](mcp/shadcn.yaml) is for projects with a configured registry.
- [Storybook MCP](mcp/storybook.yaml) is for projects with a running Storybook.
- [Playwright MCP](../../design-director/integrations/mcp/playwright.yaml) provides browser diagnostics. The director and engineer share the fragment and npm lockfile.
- [Figma MCP](../../design-director/integrations/mcp/figma.yaml) reads layers, structure, and styles from an approved frame. Use nodes selected in the brief and existing project components. [Setup](../../../README.md#figma-mcp).
- [MotionSites MCP](mcp/motionsites.yaml) verifies a chosen design, template links, or existing project code by task ID. After enabling the fragment, add `mcp-motionsites` on the intended surface, authenticate with `hermes -p frontend-engineer mcp login motionsites`, and verify with `hermes -p frontend-engineer mcp test motionsites`. Adapt approved local materials per the [scene workflow](../skills/motion-effect-adoption/SKILL.md).

Add MCP fragments to `mcp_servers` in the engineer's local `config.yaml`. Run reproducible build QA from the project checkout.

## React Bits through shadcn

Add the entry from [react-bits.registry.json](mcp/react-bits.registry.json) to `registries` in `components.json` for the selected React project only. Preserve other namespaces. Use the existing [shadcn MCP](mcp/shadcn.yaml) with that project's `STUDIO_PROJECT_ROOT`. MCP lists, searches, and reads source. Review the diff before installing with the pinned CLI. See the [recipe and public fallback](../skills/motion-effect-adoption/TOOLING.md#react-bits).
