# Спецификация профилей Hermes

Справочник по профилям и вариантам расширения, 2026-12-07. Обязательный состав установки, порядок запуска и приёмку P0 задаёт [EXECUTION_PLAN.md](EXECUTION_PLAN.md). В рабочую сессию передаются короткий контракт роли, её карточка и нужные входы проекта. Разделы об инструментах, Skills и плагинах используются при выборе расширений. Пилотная версия ядра — v0.23.6, commit a6d60eda2aa6d0bf59189a79647ca8e35600a141.

## Контракт поставки и настройки

Дистрибутив роли для P0 содержит `distribution.yaml`, `SOUL.md` и `config.yaml`. `distribution_owned` перечисляет фактически поставляемые файлы. Сначала установите критика и проверьте его назначенную карточку по P0-00. Затем установите директора и инженера. Та же карточка критика засчитывается при проверке поставки P0-02.

```sh
hermes profile install ./profiles/design-critic
hermes profile info design-critic
# После пробной карточки критика.
hermes profile install ./profiles/design-director
hermes profile install ./profiles/frontend-engineer
hermes profile info design-director
hermes profile info frontend-engineer
```

Команды выполняются в студийном `HERMES_HOME` на Mac. После установки сверяют записанный `Source` и настройки реальной сессии. Учётные данные и выбор модели хранятся в локальной конфигурации Hermes. Для последующих обновлений штатный `hermes profile update` сохраняет `config.yaml` по умолчанию. В поставке P3 роли получают навыки и свои переносимые фрагменты из `profiles/<role>/integrations/`. [Инструкция P3](../README.md#поставка-p3-из-git) · [Profile distributions](https://hermes-agent.nousresearch.com/docs/user-guide/profile-distributions) · [Profile commands](https://hermes-agent.nousresearch.com/docs/reference/profile-commands)

Справочный пример настроек памяти и записи Skills можно использовать при явной настройке этих возможностей.

```yaml
memory:
  memory_enabled: false
  user_profile_enabled: false
  write_approval: true
agent:
  disabled_toolsets: [memory]
skills:
  write_approval: true
```

В P0 инженер использует локальные terminal/file и запускает QA. Критик получает PNG, использует vision и завершает свою карточку с вердиктом. Фактический набор его инструментов проверяется на карточке P0-00. Для интерактивного браузера в расширениях потребуется отдельная проверка инструментов. Встроенный `browser_exec` в v0.23.6 зависит от terminal. [Configuration](https://hermes-agent.nousresearch.com/docs/user-guide/configuration), [Vision](https://hermes-agent.nousresearch.com/docs/user-guide/features/vision), [Browser](https://hermes-agent.nousresearch.com/docs/user-guide/features/browser), [Toolsets](https://hermes-agent.nousresearch.com/docs/reference/toolsets-reference).

## design-director

| Поле | Краткий контракт роли |
|---|---|
| Роль | Выбирает направление и передаёт бриф инженеру штатным `kanban_create` |
| Вход | Цель, аудитория, контент, права на материалы и режим запуска |
| Результат | Решение по направлению и бриф со сценариями. В Interactive учитывает выбор владельца, в Autonomous записывает обоснование своего выбора |
| Когда подключается повторно | Изменение брифа, направления или приоритетов. Для штатного автономного продолжения возможна карточка, которая маршрутизирует замечание инженеру |

Проект SOUL.md:

> Выбери визуальное направление по брифу и режиму запуска. Создай инженерную карточку через `kanban_create` и передай в ней решение, сценарии и границы mock. Для повтора одной выдачи используй тот же ключ. Возвращайся к проектному решению, если замечание меняет бриф, направление или приоритеты.

## frontend-engineer

| Поле | Краткий контракт роли |
|---|---|
| Роль | Реализует frontend в согласованном checkout на Mac. Помещает каждую сборку в новый выходной каталог и запускает одну локальную команду QA |
| Вход | Бриф, выбранное направление, основные сценарии или замечания критика |
| Инструменты | Локальный terminal/file, сборка проекта и команда Playwright с axe |
| Результат | Путь к сборке, её SHA-256 и ссылки на PNG и QA-отчёт в инженерной карточке |

Проект SOUL.md:

> Реализуй утверждённый дизайн в рабочем checkout. Собери frontend в новый каталог и один раз запусти команду QA для этой сборки. Запиши в инженерной карточке путь, хеш и ссылки на PNG и отчёт.

## design-critic

| Поле | Краткий контракт роли |
|---|---|
| Роль | Независимо проверяет реальные кадры и отчёт QA в отдельной сессии |
| Вход | Бриф, инженерная карточка с путём и хешем сборки, PNG и QA-отчёт |
| Инструменты | Vision и штатная выдача результата карточки |
| Результат | `PASS`, `REQUEST_CHANGES` или `BLOCKED`, ID инженерной карточки и хеш просмотренной сборки. При успешном QA и `PASS` здесь же фиксирует `READY_FOR_REVIEW` по плану |

Проект SOUL.md:

> Изучи бриф, скриншоты и QA-отчёт инженера. Укажи в своей карточке ID инженерной карточки, хеш просмотренной сборки и вердикт. При успешном QA и `PASS` зафиксируй здесь же `READY_FOR_REVIEW`. Для замечаний приложи шаги ретеста, при недостающих материалах укажи блокер.

## visual-designer (P1)

Поставка роли для регулярного производства иллюстраций и её взаимодействие с директором, инженером и критиком заданы в [плане P4](P4_EXECUTION_PLAN.md). Ниже сохранена исходная исследовательская спецификация расширений.

| Поле | Спецификация |
|---|---|
| Роль | Visual Designer, Illustrator и Motion Designer на специализированный пакет |
| Модель | Понимание визуальной концепции, управление итерациями, композиция и provenance. Рендерер выбирается по типу raster/vector/motion/3D и условиям лицензии |
| Skills | Asset production, motion workflow и нужный Hairline Skill после квалификации. Отдельная процедура генерации/оптимизации ассетов |
| Инструменты | SVG/editor/browser, ImageMagick/FFmpeg, Blender по задаче, локальный ComfyUI либо один утверждённый cloud provider. Hermes image_gen или официальный API/MCP только после проверки модели и расходов |
| Доступ | Пишет только assets/incoming/<task-id>/ и manifest. Нет доступа к исходникам сайта на запись. Передача референса в облако отдельно ограничена provenance и разрешениями |
| Вход | DESIGN.md, композиционная роль, тип ассета, crops, weight/budget, device targets, правовой режим |
| Выход | Web-ready assets и исходники, варианты, metadata, fallback, доказательство рендера |
| Критерий | Приняты размеры и вес, понятно происхождение, проверены cropped/motion/reduced варианты. Инженер интегрирует принятые файлы |

Проект SOUL.md:

> Создавай визуальные материалы под утверждённую композиционную роль. Подбирай способ производства по формату, лицензии и бюджету. Отдай оптимизированные варианты, исходники, provenance и fallback. Сохраняй коллекцию проекта в выделенном каталоге ассетов.

## Собственные и сторонние Skills

Ниже пять кандидатов для расширения после первого рабочего цикла. Их можно выделять в Skills, когда одна и та же процедура нужна нескольким проектам. Для P0 достаточно коротких контрактов ролей и общего чек-листа приёмки.

| Skill / объединённые операции | Активация и входы | Инструменты и процедура | Выход и критерий | Владелец, ограничения |
|---|---|---|---|---|
| design-studio-workflow / design-acceptance | Повторяющиеся брифы и передачи | Проверить входы, связать решение, карточки и доказательства | Приёмка привязана к проверенной сборке | Директор |
| art-direction / design-discovery / reference-research / design-system | Продукт и задачи, публичные/разрешённые refs | Короткое исследование, две независимые пробы, сравнение, токены и responsive constraints. Vision при доступе | PRODUCT/DESIGN, decision. Изображения различимы, выводы привязаны к брифу | Директор. Один active design-authoring Skill, RIGHTS и provenance |
| asset-production | Повторяемый пакет визуальных материалов | SVG, статика или выбранный генератор. Crop, alt, compression, fallback и визуальный просмотр | Набор ассетов с происхождением и правами | Директор или visual-designer |
| frontend-design-implementation / design-refinement | Бриф и выбранный дизайн либо findings по candidate | Hero, preview, реализации сценариев, responsive, preflight, freeze. При исправлении адресный ретест | Исходники и fixtures, build/candidate hashes, usability smoke | Инженер. Один writer, без server scope |
| visual-qa / design-critique / responsive-validation | Frozen candidate, scope, journeys и evidence directory | Browser clip/screenshots, интеракции, axe/ручные проверки, критика изображения, capture и structured verdict | REVIEW, scores и результаты gates на одном кандидате | Критик. RO кандидата, отдельный outbox, критика отдельно от исправления |

При необходимости можно переиспользовать creative Skills из Hermes или выбрать проверенный внешний справочник. Кандидаты для отдельной квалификации — Anthropic Frontend Design, Impeccable audit, Emil motion references, Vercel guidelines и UI UX Pro Max. Hooks, slash-команды, браузерные зависимости и установочные скрипты проверяются перед подключением. [Каталог Hermes](https://hermes-agent.nousresearch.com/docs/reference/skills-catalog), [Agent Skills](https://agentskills.io/specification), [DESIGN_RULES.md](DESIGN_RULES.md).

## MCP. Установка и примеры подключения

YAML-фрагменты предназначены для изолированного named profile. Сначала проверить релиз upstream и зафиксировать npm version/integrity в lock, затем установить в инструментальный workspace. В production overlay command указывает на локальный pinned executable. Документированные примеры npx поясняют vendor entrypoints. Команды не выполнялись на новых профилях. Для всех optional MCP квалификация включает init → tools/list → ограниченный полезный вызов → readback → отрицательная проба и проверку egress. Env placeholders не содержат секретов.

```yaml
mcp_servers:
  playwright:
    command: npx
    args: ["--yes", "@playwright/mcp@0.0.86", "--headless", "--isolated", "--no-webmcp"]
    tools:
      include: [browser_navigate, browser_snapshot, browser_take_screenshot, browser_click, browser_press_key, browser_resize, browser_close]
      prompts: false
      resources: false
  context7:
    enabled: false
    url: https://mcp.context7.com/mcp
    auth: oauth
  chrome_devtools:
    enabled: false
    command: npx
    args: ["--yes", "chrome-devtools-mcp@REVIEWED_VERSION", "--headless", "--isolated", "--no-usage-statistics", "--no-performance-crux"]
    env:
      CHROME_DEVTOOLS_MCP_NO_UPDATE_CHECKS: "1"
```

Playwright MCP v0.0.86 прошёл локальный handshake, навигацию, клавиатуру и screenshot в прямом stdio smoke. Browser path через новый Hermes worker требует отдельной проверки. Context7 в этой сессии подтвердил чтение публичной документации через доступный коннектор. OAuth целевого Hermes предстоит. Chrome DevTools MCP включать временно при наличии нужного Chrome и установленного лимита; REVIEWED_VERSION заменяется найденным и проверенным релизом. После применения overlay выполнить hermes -p ROLE mcp test SERVER и сверить список фактической сессии. [Playwright MCP](https://github.com/microsoft/playwright-mcp), [Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp), [Context7 Setup](https://context7.com/docs/resources/all-clients), [Hermes MCP config](https://hermes-agent.nousresearch.com/docs/reference/mcp-config-reference).

| Подключение | Профиль и установка | Конфигурация / граница |
|---|---|---|
| shadcn / Astryx | Инженер. Пин соответствующего npm CLI, запуск mcp в cwd тестового проекта | Примеры YAML и версии в [RESEARCH.md](RESEARCH.md#официальные-mcp-и-способы-подключения). Один registry/MCP по выбранной системе |
| 21st.dev | Инженер, optional. Получить ключ в учётной записи вендора. Поддерживаемый generic transport — HTTP | url https://21st.dev/api/mcp, headers x-api-key из переменной окружения. Publish исключается из allowlist. [21st.dev](https://21st.dev/mcp) |
| Details / Mobbin / Refero | Директор. Выбрать один доступный reference service, авторизовать OAuth в отдельном профиле | URL соответственно https://api.details.so/mcp, https://api.mobbin.com/mcp, https://api.refero.design/mcp, auth: oauth. Hermes OAuth и тариф квалифицировать. [Details](https://www.details.so/mcp), [Mobbin](https://github.com/mobbin/skills), [Refero](https://refero.design/mcp) |
| OpenDesign | Директор. Закрепить desktop build/daemon, получить YAML командой od mcp install hermes --print или из UI | Перенести фактический stdio snippet в профиль, оставив read-only tool access. Preview и project read запросы. Reverse ACP отдельная проверка, pinned v0.27.3 не выбирает named profile аргументом. [OpenDesign pinned setup](https://github.com/nexu-io/open-design/blob/open-design-v0.27.3/apps/daemon/src/mcp-agent-install.ts) |
| Paper / Pencil | Директор либо visual-designer. Использовать текущую Desktop дистрибуцию и сгенерированный штатный launch snippet | Paper stdio command: /path/from/desktop/paper, args: [mcp]. Pencil stdio command/args из штатного Desktop Settings, копирование ручное. Remote Paper url https://mcp.paper.design и auth: oauth после проверки клиента. [Paper](https://paper.design/docs/mcp), [Pen.dev](https://docs.pen.dev/getting-started/ai-integration) |
| Figma | Директор по бизнес-требованию. Поддержанный клиент или Desktop Dev Mode для теста | Remote url https://mcp.figma.com/mcp, auth: oauth. Поддержка Hermes eligibility не подтверждена. Desktop url http://127.0.0.1:3845/mcp условен на том же host, надо проверить режим и права. [Remote](https://developers.figma.com/docs/figma-mcp-server/remote-server-installation/), [Desktop](https://developers.figma.com/docs/figma-mcp-server/local-server-installation/) |
| Recraft / Comfy | Visual-designer, P1/P2. Recraft и Comfy Cloud используют hosted OAuth и учёт расходов. Local Comfy MCP отдельный stdio | Recraft url https://mcp.recraft.ai/mcp, cloud Comfy https://cloud.comfy.org/mcp, auth: oauth. Local command: comfy-mcp, точные args/env и venv из зафиксированной документации, локальный ComfyUI отдельный process. [Recraft](https://www.recraft.ai/docs/mcp-reference/remote-server), [Comfy](https://docs.comfy.org/agent-tools/mcp) |

## Плагины Hermes

**Для P0 внешний native plugin не требуется.** Kanban, Vision и Browser относятся к ядру. Для optional плагинов закреплять точный reviewed commit в lock и устанавливать из каталога в соответствующий профиль командой hermes -p ROLE plugins install NAME --ref SHA --enable либо через документированный CLI, если конкретный плагин распространяется иначе. Запускать plugins doctor NAME --ci и readback toolset. Фактический enable новых профилей на этом этапе не делался. [Plugin catalog](https://hermes-agent.nousresearch.com/docs/user-guide/features/plugin-catalog), [Plugins](https://hermes-agent.nousresearch.com/docs/user-guide/features/plugins).

| Плагин | Установка из upstream | Пример конфигурации, qualification |
|---|---|---|
| Advanced Delegation, P1 | Marketplace NAME advanced-delegation, минимальная версия Hermes 0.22.5. Затем hermes -p design-director delegation config --show | delegation.backend: profile_routes и delegation.backends.profile_routes.profiles: [{name: visual-designer, description: "Готовит ограниченный пакет визуальных проб"}]. Проверить отказ неизвестной роли и child toolset |
| Design Discovery, P1 | Marketplace NAME design-discovery, v0.1.1 SHA 374d83b7d69d96d0bbdc04d71265ef39bb25bad3. Новый Desktop chat и команда /design-discovery:design-discovery | plugins.enabled: [design-discovery] в отдельном профиле после штатного enable и Desktop smoke. Проверить совпадение экспортируемого DESIGN.md со схемой проекта перед импортом |
| Details native adapter, P2 | Marketplace NAME details v1.2.0, Node ≥20.18.1, закреплённый mcp-remote. Использовать только вместо прямого Details MCP | plugins.enabled: [details]. Новый чат и штатный OAuth flow адаптера. Check tool list, затем один разрешённый публичный query в пределах бюджета. Дополнительные ключи плагина брать из его зафиксированной версии |
| Hermes Workflows, P2 | Marketplace NAME hermes-workflows. Референс-пин 9d84714f00b7afd7fb69fdecc96139b956a6f37f / 1.4.13 | plugins.enabled: [hermes-workflows] и workflows в эффективном toolset, граф в workflows/library/, явный workflow_team.json. Проверить dry-run, переход через gate, restart и повтор lane_key |
| Impeccable design hook, P2 | Upstream npx impeccable install с проверкой пакета, затем hermes plugins enable impeccable-design-hook в целевом профиле | plugins.enabled: [impeccable-design-hook]. Включать только для проверенного author workflow, если даёт измеримую ценность. Критик использует ручной read-only Skill path |

[Advanced Delegation](https://hermes-agent.nousresearch.com/marketplace/advanced-delegation), [Design Discovery](https://hermes-agent.nousresearch.com/marketplace/design-discovery), [Details adapter](https://hermes-agent.nousresearch.com/marketplace/details), [Hermes Workflows](https://hermes-agent.nousresearch.com/marketplace/hermes-workflows), [Impeccable](https://github.com/pbakaus/impeccable).
