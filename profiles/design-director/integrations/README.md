# Интеграции design-director

- [Details.so](mcp/details.yaml), [21st.dev](mcp/21st.yaml) и [HorizonX](mcp/horizonx.yaml) используются директором в [исследовании референсов сайта](../skills/motion-art-direction/REFERENCE_RESEARCH.md). Допуски в [конфигурации роли](../config.yaml) действуют на имя метода. Бюджет поиска, аргументы `21st.dev find` и согласие на получение кода, скачивание, экспорт и генерацию проверяй по правилам исследования. В рабочей карточке подтверди подключение 21st.dev и HorizonX. Details.so проверь, если выбран для дополнительного исследования. [Подключение HorizonX](../../../docs/MOTION_PROFILE_IMPROVEMENTS.md#подключение-horizonx).
- [OpenDesign MCP](mcp/open-design.yaml) для чтения локального прототипа.
- [Figma MCP](mcp/figma.yaml) для чтения слоёв выбранного фрейма через Figma REST API. Сохрани наблюдаемую структуру в квитанции `referenceFiles` и передай её вместе со ссылкой на узел. [Подключение](../../../README.md#figma-mcp).
- [Playwright MCP](mcp/playwright.yaml) для публичных референсов и браузерной диагностики. Этот же фрагмент использует frontend-engineer. Манифест и lockfile находятся в `mcp/`, зависимости устанавливаются в `.studio/tools/playwright-mcp/` checkout студии.
- [Behance](../skills/motion-art-direction/REFERENCE_RESEARCH.md#behance) ищется через штатный `web_search` из набора `search`. При обновлении с сохранением конфига добавь `search` к имеющимся спискам `platform_toolsets.cli` и явно настроенного `platform_toolsets.desktop`. Используй настроенного провайдера поиска и ссылки на публичные кейсы.
- [Design Discovery](plugins/design-discovery.yaml) для интерактивного выбора направления в Hermes Desktop.
- [Advanced Delegation](plugins/advanced-delegation.yaml) для отдельного сравнения концепций через `profile_routes`.

Фрагменты MCP подключаются к `mcp_servers` локального `config.yaml` выбранной роли. Плагины подключаются штатными командами `hermes -p design-director plugins`.

Конфигурации `design-director` и `frontend-engineer` заранее разрешают шесть методов из фрагмента Playwright. Разрешения `project-files` применяются после подключения локального файлового MCP в режиме `--read-only --confine-roots`. Hermes сохраняет локальный `config.yaml` при обновлении профиля. Для существующей установки добавьте нужные записи из `command_allowlist` исходной роли в одноимённый список рабочего профиля и откройте новый чат.


### MotionSites

MotionSites участвует в каждой новой подборке `motion-art-direction`. [Фрагмент OAuth](mcp/motionsites.yaml) поставляется выключенным. Используй действующий вход профиля и проверяй его через `hermes -p design-director mcp test motionsites`. После выбора пользователя получи нужный доступный формат по [правилам исследования](../skills/motion-art-direction/REFERENCE_RESEARCH.md#motionsites). Для выбранного дизайна доступны `get_prompt` и штатный импорт в Studio через `create_project` и `read_site`. При обновлении добавь недостающие методы из фрагмента в список `mcp_servers.motionsites.tools.include`. Обычные допуски поиска сохраняются, создание проекта использует отдельное согласие владельца. [Исследование](../../../docs/MOTIONSITES_RESEARCH.md)
