# Интеграции design-director

- [HorizonX MCP](mcp/horizonx.yaml) включён в [конфигурацию директора](../config.yaml) для поиска шаблонов и эффектов, просмотра пакета, скачивания и экспорта. Там же заданы постоянные допуски восьми методов для автономных карточек. Нужен OAuth и действующий тариф HorizonX. [Подключение и проверка](../../../docs/MOTION_PROFILE_IMPROVEMENTS.md#подключение-horizonx).
- [OpenDesign MCP](mcp/open-design.yaml) для чтения локального прототипа.
- [Playwright MCP](mcp/playwright.yaml) для публичных референсов и браузерной диагностики. Этот же фрагмент использует frontend-engineer. Манифест и lockfile находятся в `mcp/`, зависимости устанавливаются в `.studio/tools/playwright-mcp/` checkout студии.
- [Design Discovery](plugins/design-discovery.yaml) для интерактивного выбора направления в Hermes Desktop.
- [Advanced Delegation](plugins/advanced-delegation.yaml) для отдельного сравнения концепций через `profile_routes`.

Фрагменты MCP подключаются к `mcp_servers` локального `config.yaml` выбранной роли. Плагины подключаются штатными командами `hermes -p design-director plugins`.
