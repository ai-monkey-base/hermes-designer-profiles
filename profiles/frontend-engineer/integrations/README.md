# Интеграции frontend-engineer

- [Context7 MCP](mcp/context7.yaml) для документации публичных библиотек.
- [shadcn MCP](mcp/shadcn.yaml) для проектов с настроенным registry.
- [Storybook MCP](mcp/storybook.yaml) для проектов с запущенным Storybook.
- [Playwright MCP](../../design-director/integrations/mcp/playwright.yaml) для диагностики в браузере. Директор и инженер используют один фрагмент и один npm lockfile.

Фрагменты MCP подключаются к `mcp_servers` локального `config.yaml` инженера. Воспроизводимая проверка сборки запускается командой QA из checkout проекта.
