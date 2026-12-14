# Интеграции design-director

- [Details.so](mcp/details.yaml), [21st.dev](mcp/21st.yaml) и [HorizonX](mcp/horizonx.yaml) используются директором в [исследовании референсов сайта](../skills/motion-art-direction/REFERENCE_RESEARCH.md). [Конфигурация роли](../config.yaml) содержит точечные допуски поиска и просмотра без расходных операций. Подтверди подключение каждого сервиса в рабочей карточке. Отдельно согласуй `Details.so get_inspiration`, скачивание, экспорт и платную генерацию. [Подключение HorizonX](../../../docs/MOTION_PROFILE_IMPROVEMENTS.md#подключение-horizonx).
- [OpenDesign MCP](mcp/open-design.yaml) для чтения локального прототипа.
- [Playwright MCP](mcp/playwright.yaml) для публичных референсов и браузерной диагностики. Этот же фрагмент использует frontend-engineer. Манифест и lockfile находятся в `mcp/`, зависимости устанавливаются в `.studio/tools/playwright-mcp/` checkout студии.
- [Design Discovery](plugins/design-discovery.yaml) для интерактивного выбора направления в Hermes Desktop.
- [Advanced Delegation](plugins/advanced-delegation.yaml) для отдельного сравнения концепций через `profile_routes`.

Фрагменты MCP подключаются к `mcp_servers` локального `config.yaml` выбранной роли. Плагины подключаются штатными командами `hermes -p design-director plugins`.
