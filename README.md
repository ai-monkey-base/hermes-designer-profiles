# Hermes AI Design Studio

Пилот запускает дизайн-директора, frontend-инженера и критика через штатные карточки Hermes Kanban. Все роли работают на Mac с одним checkout. Лендинг «Слой» использует демонстрационную форму на стороне браузера. Фотография дома — иллюстрация, сгенерированная для этого примера.

## Структура репозитория

| Где смотреть | Что там находится |
|---|---|
| [design-director](profiles/design-director/) | Навык арт-дирекции, OpenDesign и Playwright MCP, параметры Design Discovery и Advanced Delegation |
| [frontend-engineer](profiles/frontend-engineer/) | Навык реализации, Context7, shadcn и Storybook MCP, ссылка на общий Playwright |
| [design-critic](profiles/design-critic/) | Навык визуального ревью и настройки встроенных Kanban и Vision |
| [examples/landing](examples/landing/) | Лендинг B1 и его браузерный сценарий |
| [examples/dashboard](examples/dashboard/) | Дашборд B3 на React, TypeScript и Vite и его браузерный сценарий |
| [examples/technology](examples/technology/) | Пространственная сцена B5 на Three.js, вариант без WebGL и браузерный сценарий |
| [qa](qa/) и [tools.lock.yaml](config/tools.lock.yaml) | Общий запуск проверок, preview, хеширование и закреплённые версии инструментария |

## Локальный QA

```sh
npm ci
npm run qa:install
npm test
npm run qa
```

Команда QA копирует собранный сайт в новый каталог `.studio/builds/`, запускает статический preview и проверяет Chromium на ширинах 1440, 834, 390 и 320 px. В отчёте — хеш файлов сайта, результаты Playwright и axe, пути к кадрам desktop/tablet/mobile. Опция `--break-action` ломает кнопку в тестовой копии для отрицательной пробы.

```sh
npm run qa -- --label broken-action --break-action
npm run preview -- <build_path-из-успешного-отчёта>
```

Отрицательная проба завершается с кодом 1. Обычный preview открывается по напечатанному loopback URL.

## Профили и доска

Выполняйте команды из корня проекта в отдельном студийном `HERMES_HOME`. Используйте штатный Hermes v0.23.6 с локальным backend. Модель и учётные данные задаются в локальной конфигурации, исключённой из Git.

```sh
export HERMES_HOME="$PWD/.studio/hermes"
```

В этом checkout `.studio/bin/hermes` запускает установленные исходники и Python-окружение Hermes с изолированным студийным home. Для использования этого launcher добавьте `export PATH="$PWD/.studio/bin:$PATH"`.

Для студии используйте подписку ChatGPT через `openai-codex`. Команда `hermes auth add openai-codex --type oauth --browser` открывает вход для студийного home. Проверьте авторизацию через `hermes auth status openai-codex`. Профили используют учётные данные этого home. [Авторизация Codex в Hermes](https://github.com/NousResearch/hermes-agent/blob/v0.23.6/website/docs/user-guide/skills/bundled/autonomous-ai-agents/autonomous-ai-agents-codex.md#L47-L59)

Задайте маршрут в локальном `config.yaml` студии и её профилей. Параметры `auxiliary.vision` нужны критику для просмотра PNG через ту же подписку.

```yaml
model:
  provider: openai-codex
  default: gpt-6.2-sol
auxiliary:
  vision:
    provider: openai-codex
    model: gpt-6.2-sol
```

```sh
hermes profile install ./profiles/design-critic --yes
hermes profile info design-critic
hermes kanban boards create studio-p0
```

Запустите `hermes gateway run` с тем же `HERMES_HOME` в отдельном терминале. Создайте одну пробную карточку с исполнителем `design-critic` и явным `--workspace "dir:$PWD"`. Передайте абсолютный путь к PNG и вопрос о детали, которая видна на изображении. `hermes kanban --board studio-p0 show <id> --json` показывает результат и событие `owner_admitted` с ID сессии.

После пробы установите директора и инженера через `hermes profile install ./profiles/<имя> --yes`. Проверьте записанный `Source` через `profile info` и задайте тот же маршрут Codex в настройках профилей.

## Один лендинг в двух режимах

Создайте корневую карточку с исполнителем `design-director` и рабочей папкой checkout. Укажите в body режим, продуктовую цель, одно основное действие и требуемый вид на мобильном. Директор записывает решение и через нативный `kanban_create` выпускает инженерную карточку, затем отдельную карточку критика с зависимостью от инженерной.

- **Interactive.** Директор показывает два направления и блокирует свою карточку до выбора. Зафиксируйте выбор комментарием через `hermes kanban --board studio-p0 comment <id> "Выбор: …"`. Возобновите ту же карточку штатным `unblock`, если она осталась в `blocked`.
- **Autonomous.** Директор сам выбирает направление и передаёт бриф инженеру. Для проверки возврата попросите инженера временно добавить мобильный отступ перед `.hero-action` и выпустить сборку с обычным QA. Например, `margin-top: 43rem` при ширине до 700 px выводит CTA за пределы первого мобильного кадра и сохраняет её работу. Критик должен заметить дефект по кадру, вернуть `REQUEST_CHANGES` и назначить следующий круг через Kanban.
- **Итог.** В карточке критика остаются ID инженерной карточки и хеш просмотренной сборки. `READY_FOR_REVIEW` требует успешного отчёта QA, независимого `PASS` и отсутствия открытого major. Пересборка получает собственный каталог и ревью.

При потере ответа о создании карточки сначала искать её по ключу в body через `hermes kanban --board studio-p0 list --archived --json`. Повтор одной последовательной выдачи использует тот же `idempotency_key`. [План приёмки P0](docs/EXECUTION_PLAN.md)

## Дашборд B3

Дашборд использует React, TypeScript, Vite и демонстрационные данные. Реестр показывает три KPI, фильтры, сортировку и карточку проекта. Параметр `?state=error` открывает состояние сбоя для проверки восстановления. [Исходники и тесты B3](examples/dashboard/)

```sh
npm ci
npm run qa:install
npm run qa:b3 -- --label b3-local
```

Команда создаёт новую сборку, проверяет сценарии в Chromium и сохраняет QA, SHA-256 и снимки в `.studio/builds/`. Для ручного просмотра используйте `npm run preview -- <build_path>`, подставив путь из отчёта. Нативное ревью использует тот же handoff и отдельную карточку `design-critic`. [Критерии P1](docs/EXECUTION_PLAN.md#p1-сложный-интерфейс-и-опциональные-инструменты)

## Расширения P1

Подключайте расширения в студийном `HERMES_HOME` по одному. Для обычной сборки и ревью достаточно маршрута из P0.

### OpenDesign

Тестовый маршрут использует демонстрационную папку, отдельный `OD_DATA_DIR` и официальный демон OpenDesign `open-design-v0.27.3` (`2fadcd53`). Версии исходной сборки — Node 24 и pnpm `10.33.2`. Для демонстрационного запуска задайте `metrics`, `content` и `artifactManifest` в `telemetry` файла `$OD_DATA_DIR/app-config.json` значением `false`. После сборки демона запустите его штатным `node <daemon-cli> daemon start --headless --host 127.0.0.1 --port 0`. В логе будет адрес для `project import-folder` и MCP. [Релиз и исходники](https://github.com/nexu-io/open-design/releases/tag/open-design-v0.27.3)

Подключите MCP только в профиле директора. В конфиге замените пути и порт на фактические для этого запуска. Добавьте `mcp-open-design` в существующий `platform_toolsets.cli`.

```yaml
mcp_servers:
  open-design:
    command: /path/to/node-24
    args: [/path/to/open-design/apps/daemon/dist/cli.js, mcp, --daemon-url, "http://127.0.0.1:<port>"]
    trust: untrusted
    tools:
      include: [list_projects, get_project, list_files, get_file]
      resources: false
      prompts: false
```

Проверьте `hermes -p design-director mcp test open-design`, затем прочитайте `index.html` по ID импортированного проекта через `get_file`. `mcp test` показывает каталог сервера целиком. Сверяйте ограничения с реально зарегистрированными инструментами профиля. Для отключения удалите запись `mcp_servers.open-design`, верните прежний список `platform_toolsets.cli` и остановите отдельный демон. [MCP в Hermes](https://hermes-agent.nousresearch.com/docs/reference/mcp-config-reference)

### Design Discovery

Закреплённая версия — `0.1.1`, коммит `374d83b7d69d96d0bbdc04d71265ef39bb25bad3`. Установите через `hermes -p design-director plugins install design-discovery --ref 374d83b7d69d96d0bbdc04d71265ef39bb25bad3`, включите агентскую часть и переключатель Desktop в каталоге возможностей. Начните новый чат с обычного текста брифа, затем попросите запустить Design Discovery и пересказать бриф. После сравнения трёх образцов подтвердите направление и экспорт в указанную папку. Проверьте раздел Brief и токены в `DESIGN.md` перед передачей инженеру. [Документация плагина](https://hermes-agent.nousresearch.com/marketplace/design-discovery)

Экспорт сохраняет выбранное направление. Чтобы снять ограничения дизайн-сеанса, отдельным сообщением попросите завершить его. Для отключения расширения используйте `hermes -p design-director plugins disable design-discovery`.

### Advanced Delegation

Установите `hermes -p design-director plugins install advanced-delegation --ref 610da681bc9d1ce86b7ce600ace33d3e614d09c9` и включите расширение. Пропишите только нужные профили в `delegation.backends.profile_routes.profiles` и выберите `profile_routes` в `delegation.backend`. Для разовой проверки откройте `hermes -p design-director chat --toolsets delegation` и попросите передать короткое сравнение концепций разрешённому профилю. `hermes -p design-director delegation config --show` показывает эффективный маршрут. [Документация расширения](https://github.com/NousResearch/hermes-official-plugins/tree/610da681bc9d1ce86b7ce600ace33d3e614d09c9/advanced-delegation)

Для отдельной пробы достаточно `design-critic` в списке маршрутов. Дочерняя сессия получает его роль, а инструменты определяются разрешениями родительского сеанса и ограничениями Hermes. Откат — отключить расширение и вернуть предыдущие значения `delegation.backend` и списка профилей. Для `plugins install`, `enable` и `disable` используйте Hermes с управляемой средой этого студийного home. Тестовый launcher с `HERMES_INSTALL_STATE_DIR` предназначен для запуска профилей. [Управление плагинами](https://hermes-agent.nousresearch.com/docs/user-guide/features/plugins)

## Пространственная сцена B5

«Фасад в разрезе» открывается как 2D-схема. Кнопка «Открыть 3D» запускает сцену Three.js по запросу. Можно выбрать слой, собрать слои и повернуть узел перетаскиванием, кнопками ракурса или ползунком с клавиатуры. «Вернуться к схеме» выключает 3D. При недоступном WebGL остаются схема, легенда и описание креплений. [Исходники и тесты B5](examples/technology/) · [Рендеринг по запросу в Three.js](https://threejs.org/manual/pages/rendering-on-demand.html)

```sh
npm ci
npm run qa:install
npm run qa:b5 -- --label b5-3d
npm run qa:b5 -- --static-view --label b5-no-webgl
```

Обе проверки сохраняют отчёты и кадры в `.studio/builds/`. Вторая блокирует создание WebGL-контекста в проверочном браузере. Для просмотра откройте `npm run preview -- <build_path>`, подставив путь из отчёта. [Критерии P2](docs/EXECUTION_PLAN.md#p2-пространственная-сцена-b5)

## Поставка P3 из Git

Выберите чистый checkout нужной ревизии и отдельный `HERMES_HOME`. На этом Mac используется Hermes `v0.23.6`. Три дистрибутива поставляют `frontend-design`, `frontend-design-implementation` и `visual-qa`. Состав и версии указаны в [tools.lock.yaml](config/tools.lock.yaml). Установите профили и проверьте `Source` командами из раздела [Профили и доска](#профили-и-доска). В новом home авторизуйте подписку через `hermes auth add openai-codex --type oauth --browser`, затем настройте модель и Vision из того же раздела.

Навык директора можно передать в корневой карточке штатным `--skill frontend-design`. Директор назначает `frontend-design-implementation` инженеру и `visual-qa` критику через `skills` в `kanban_create`. Проверьте `hermes -p ROLE skills list --enabled-only` и `skills` назначенной карточки. Из результата инженерной карточки критик получает критерии дизайна, статус QA и кадры текущего хеша.

### Подключения по запросу

Hermes поставляет фрагменты вместе с соответствующей ролью. Откройте `hermes -p ROLE config edit` и примените выбранный фрагмент к `mcp_servers`. Для активной записи поставьте `enabled: true`. На требуемой поверхности замените `no_mcp` явным `mcp-<name>`, сохранив штатные инструменты. Критик использует `no_mcp` и встроенный Vision. Соединение проверяется через `hermes -p ROLE mcp test SERVER`, затем выполните полезный вызов из выбранного профиля. [Фрагменты директора](profiles/design-director/integrations/README.md) · [Фрагменты инженера](profiles/frontend-engineer/integrations/README.md)

- **Context7** подключается инженеру для справки по публичным библиотекам. Для разовой проверки можно убрать `headers`: в пробе P3 публичный `/mcp` вернул документацию React без ключа. Для авторизованного ключа используйте локальный `CONTEXT7_API_KEY`. Для OAuth замените URL на `https://mcp.context7.com/mcp/oauth`, уберите `headers` и добавьте `auth: oauth`, затем выполните `hermes -p frontend-engineer mcp login context7`. [Настройка Context7](https://context7.com/docs/resources/all-clients)
- **OpenDesign** подключается директору для чтения. Задайте локальные `STUDIO_OD_NODE`, `STUDIO_OD_CLI` и `STUDIO_OD_URL` из фактического запуска. [Подготовка демона и проба](#opendesign)
- **Playwright MCP** подключается на задачу публичных референсов или локальной диагностики. Манифест и lockfile лежат у директора. Установите их зависимости в локальный каталог `.studio/tools/playwright-mcp`, поскольку Hermes проверяет всё дерево поставки и отклоняет симлинки из `node_modules`. Для `STUDIO_PLAYWRIGHT_MCP` укажите `$PWD/.studio/tools/playwright-mcp/node_modules/.bin/playwright-mcp`, для `STUDIO_CHROMIUM` — путь к браузеру после `npm run qa:install`. Открывайте разрешённые публичные ссылки или тестовый preview в изолированном контексте. [Общий фрагмент Playwright](profiles/design-director/integrations/mcp/playwright.yaml) · [Настройка Playwright MCP](https://github.com/microsoft/playwright-mcp)

  ```sh
  mkdir -p .studio/tools/playwright-mcp
  cp profiles/design-director/integrations/mcp/package.json \
     profiles/design-director/integrations/mcp/package-lock.json .studio/tools/playwright-mcp/
  npm ci --prefix .studio/tools/playwright-mcp --ignore-scripts
  ```

- **shadcn и Storybook MCP** относятся к проектам с соответствующим registry или уже установленным Storybook. `STUDIO_SHADCN` и `STUDIO_PROJECT_ROOT` указывают на закреплённый CLI и выбранный checkout. `STUDIO_STORYBOOK_MCP_URL` указывает на локальный `/mcp` запущенного Storybook. Для обычной проверки исходных компонентов сначала используйте инструменты самого проекта.

Некоторые вызовы Playwright MCP, например `browser_resize`, Hermes классифицирует как операции с побочным эффектом. В обычном чате их можно разрешить разово. Для автономной карточки оператор может заранее добавить в локальный `command_allowlist` роли только конкретные вызовы выбранного сценария в формате `mcp:playwright/<tool>`. Удалите эти записи при отключении MCP. [Режим доверия MCP в Hermes](https://github.com/NousResearch/hermes-agent/blob/v0.23.6/website/docs/reference/mcp-config-reference.md)

Команды установки и включения [Design Discovery](#design-discovery) и [Advanced Delegation](#advanced-delegation) выполняйте в том же студийном home штатным launcher с управляемой средой. Для каждого плагина проверьте `hermes -p design-director plugins doctor NAME --ci`. Первый чат Design Discovery начинайте с обычного текста брифа, затем запускайте процедуру обнаружения дизайна. Проверьте чистый `Brief` в экспорте и завершите дизайн-сеанс.

### Обновление и откат

Проверяйте записанный `Source` через `hermes profile info ROLE`. В выделенном checkout этого источника выберите проверенную ревизию и выполните `hermes profile update ROLE`. Навыки обновятся из дистрибутива, локальный `config.yaml` сохранится. Применяйте изменившиеся ключи роли точечно. Если прежняя установка включила стандартный Hermes Mobile App Connector, отключите его в каждой студийной роли штатной командой `hermes -p ROLE plugins disable hermes-mobile-app-connector` и проверьте список инструментов в новой сессии. Для отката отключите выбранные плагины и MCP, верните предыдущий снимок `Source`, обновите профили и восстановите изменённые ключи. Для снятого управляемого навыка сверяйте происхождение копии перед её удалением. [Критерии чистой установки, обновления и отката](docs/EXECUTION_PLAN.md#p3-04-принять-чистую-установку-обновление-и-откат)

## Поставка P4 для иллюстраций

В пробном студийном `HERMES_HOME` установите профиль из checkout и сверьте `Source`. Для `visual-designer` используйте настройки Codex и Vision из раздела [Профили и доска](#профили-и-доска). Для обработки пакета проверьте доступность `ffmpeg` и `ffprobe` из сессии роли. Версия и встроенный провайдер закреплены в [tools.lock.yaml](config/tools.lock.yaml).

```sh
hermes profile install ./profiles/visual-designer --yes
hermes profile info visual-designer
hermes -p visual-designer skills list --enabled-only
```

Директор передаёт `asset-production` в назначенной карточке. Визуальный дизайнер сохраняет исходник, файлы для сайта, PNG для ревью и `ASSETS.md` в `assets/incoming/<ID карточки>/`. Для проверки генерации сопоставьте провайдера из результата `image_generate`, размеры файла и путь в результате той же карточки. [План P4](docs/P4_EXECUTION_PLAN.md#этапы-реализации-и-приёмки)
