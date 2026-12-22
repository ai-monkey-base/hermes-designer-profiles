# design-director integrations

- [Details.so](mcp/details.yaml), [21st.dev](mcp/21st.yaml), and [HorizonX](mcp/horizonx.yaml) support [site reference research](../skills/motion-art-direction/REFERENCE_RESEARCH.md). The [role config](../config.yaml) grants access by method name. Follow the research rules for the search budget, `21st.dev find` arguments, and approval for code retrieval, downloads, exports, and generation. Confirm 21st.dev and HorizonX access in the active card. Check Details.so when selected for further research. [HorizonX setup](../../../docs/MOTION_PROFILE_IMPROVEMENTS.md#подключение-horizonx).
- [OpenDesign MCP](mcp/open-design.yaml) reads a local prototype.
- [Figma MCP](mcp/figma.yaml) reads layers in a selected frame through the Figma REST API. Record the observed structure in the `referenceFiles` receipt and pass it with the node link. [Setup](../../../README.md#figma-mcp).
- [Playwright MCP](mcp/playwright.yaml) supports public reference research and browser diagnostics. The frontend engineer uses the same fragment. The manifest and lockfile are in `mcp/`. Install dependencies in `.studio/tools/playwright-mcp/` in the Studio checkout.
- [Behance](../skills/motion-art-direction/REFERENCE_RESEARCH.md#behance) uses native `web_search` from the `search` toolset. When upgrading with an existing config, add `search` to `platform_toolsets.cli` and any explicitly configured `platform_toolsets.desktop`. Use the configured search provider and links to public projects.
- [Design Discovery](plugins/design-discovery.yaml) supports interactive direction selection in Hermes Desktop.
- [Advanced Delegation](plugins/advanced-delegation.yaml) compares concepts through `profile_routes`.

Add MCP fragments to `mcp_servers` in the selected role's local `config.yaml`. Configure plugins with the standard `hermes -p design-director plugins` commands.

The `design-director` and `frontend-engineer` configs preapprove six methods from the Playwright fragment. Apply `project-files` approvals after connecting the local file MCP with `--read-only --confine-roots`. Hermes preserves the local `config.yaml` on upgrade. For existing installs, copy the required `command_allowlist` entries from the source role to the live profile's list and open a new chat.

### MotionSites

Include MotionSites in each new `motion-art-direction` shortlist. The [OAuth fragment](mcp/motionsites.yaml) ships disabled. Use the profile's existing sign-in and verify it with `hermes -p design-director mcp test motionsites`. After the owner's selection, obtain the approved format per the [research rules](../skills/motion-art-direction/REFERENCE_RESEARCH.md#motionsites). For the selected design, `get_prompt` and standard Studio import via `create_project` and `read_site` are available. When upgrading, add missing methods from the fragment to `mcp_servers.motionsites.tools.include`. Keep the regular search approvals and obtain separate owner approval for project creation. [Research](../../../docs/MOTIONSITES_RESEARCH.md)
