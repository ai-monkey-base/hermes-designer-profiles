# Интеграции design-director

- [OpenDesign MCP](mcp/open-design.yaml) для чтения локального прототипа.
- [Playwright MCP](mcp/playwright.yaml) для публичных референсов и браузерной диагностики. Этот же фрагмент использует frontend-engineer. Манифест и lockfile находятся в `mcp/`, зависимости устанавливаются в `.studio/tools/playwright-mcp/` checkout студии.
- [Design Discovery](plugins/design-discovery.yaml) для интерактивного выбора направления в Hermes Desktop.
- [Advanced Delegation](plugins/advanced-delegation.yaml) для отдельного сравнения концепций через `profile_routes`.

Фрагменты MCP подключаются к `mcp_servers` локального `config.yaml` выбранной роли. Плагины подключаются штатными командами `hermes -p design-director plugins`.
