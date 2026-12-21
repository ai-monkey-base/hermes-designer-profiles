# Интеграции frontend-engineer

- [Context7 MCP](mcp/context7.yaml) для документации публичных библиотек. Для подключённого сервера оба указанных метода заранее разрешены в [конфигурации роли](../config.yaml).
- [shadcn MCP](mcp/shadcn.yaml) для проектов с настроенным registry.
- [Storybook MCP](mcp/storybook.yaml) для проектов с запущенным Storybook.
- [Playwright MCP](../../design-director/integrations/mcp/playwright.yaml) для диагностики в браузере. Директор и инженер используют один фрагмент и один npm lockfile.
- [Figma MCP](../../design-director/integrations/mcp/figma.yaml) для чтения слоёв, структуры и стилей из согласованного фрейма. Используй выбранные в брифе узлы и существующие компоненты проекта. [Подключение](../../../README.md#figma-mcp).
- [MotionSites MCP](mcp/motionsites.yaml) для сверки выбранного дизайна, ссылок шаблона или кода существующего проекта по ID из задания. После включения фрагмента добавь `mcp-motionsites` на нужной поверхности, пройди вход через `hermes -p frontend-engineer mcp login motionsites` и проверь `hermes -p frontend-engineer mcp test motionsites`. Для адаптации используй утверждённые локальные материалы по [правилам сцены](../skills/motion-effect-adoption/SKILL.md).

Фрагменты MCP подключаются к `mcp_servers` локального `config.yaml` инженера. Воспроизводимая проверка сборки запускается командой QA из checkout проекта.

## React Bits через shadcn

Добавь запись из [`react-bits.registry.json`](mcp/react-bits.registry.json) в `registries` файла `components.json` только выбранного React-проекта. Сохрани остальные namespaces. Используй уже настроенный [shadcn MCP](mcp/shadcn.yaml) с `STUDIO_PROJECT_ROOT` этого проекта. MCP читает список, поиск и исходники; установка в проект выполняется отдельно закреплённым CLI после просмотра diff. См. [рецепт и резервный публичный путь](../skills/motion-effect-adoption/TOOLING.md#react-bits).
