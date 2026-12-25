# Hermes AI Design Studio

Пилот запускает дизайн-директора, frontend-инженера и критика через штатные карточки Hermes Kanban. Все роли работают на Mac с одним checkout. Лендинг «Слой» использует демонстрационную форму на стороне браузера. Фотография дома — иллюстрация, сгенерированная для этого примера.

## Структура репозитория

| Где смотреть | Что там находится |
|---|---|
| [design-director](profiles/design-director/) | Навык арт-дирекции, OpenDesign и Playwright MCP, параметры Design Discovery и Advanced Delegation |
| [frontend-engineer](profiles/frontend-engineer/) | Навык реализации, Context7, shadcn и Storybook MCP, ссылка на общий Playwright |
| [design-critic](profiles/design-critic/) | Навык визуального ревью, Kanban и ограниченный MCP для доказательств |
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

Задайте маршрут в локальном `config.yaml` студии и её профилей. Параметры `auxiliary.vision` относятся к ролям, которые используют встроенный анализ изображений. [Критик читает PNG через review-files](#чистая-установка-review-files).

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

Подключите [review-files для критика](#чистая-установка-review-files) и запустите `npm run qa -- --label first-critic-smoke`. Возьмите `review_snapshot.manifest_path` и один PNG из опубликованного снимка. Запустите шлюз с тем же Home. Создайте на доске `studio-p0` входную карточку без исполнителя и зависимую пробную карточку `design-critic` с `--parent <ID входной>` и `--workspace "dir:$PWD"`. В теле укажите, что это операторская проверка фиксированного кандидата вне проекта, передайте путь к манифесту, хеш сборки из QA и попросите описать конкретную деталь PNG. Откройте доступ по манифесту для доски и пробной карточки, затем завершите входную через `hermes kanban --board studio-p0 complete <ID входной> --result "Снимок и доступ подготовлены"`. Проверьте ответ о детали и событие `owner_admitted` через `hermes kanban --board studio-p0 show <ID пробной> --json`. Закройте доступ с теми же доской и ID.

После пробы установите директора и инженера через `hermes profile install ./profiles/<имя> --yes`. Проверьте записанный `Source` через `profile info` и задайте тот же маршрут Codex в настройках профилей.

## Один лендинг в двух режимах

Создайте корневую карточку с исполнителем `design-director` и рабочей папкой checkout. Укажите в body режим, продуктовую цель, одно основное действие и требуемый вид на мобильном. Директор записывает решение и через нативный `kanban_create` выпускает инженерную карточку, затем отдельную карточку критика с зависимостью от инженерной.

- **Interactive.** Директор показывает два направления и блокирует свою карточку до выбора. Зафиксируйте выбор комментарием через `hermes kanban --board studio-p0 comment <id> "Выбор: …"`. Возобновите ту же карточку штатным `unblock`, если она осталась в `blocked`.
- **Autonomous.** Директор сам выбирает направление и передаёт бриф инженеру. Для проверки возврата попросите инженера временно добавить мобильный отступ перед `.hero-action` и выпустить сборку с обычным QA. Например, `margin-top: 43rem` при ширине до 700 px выводит CTA за пределы первого мобильного кадра и сохраняет её работу. Критик должен вернуть `REQUEST_CHANGES` и создать новую итерацию реализации и ревью в том же утверждённом круге.
- **Итог.** В карточке критика остаются ID инженерной карточки и хеш просмотренной сборки. `READY_FOR_REVIEW` требует успешного отчёта QA, независимого `PASS` и отсутствия открытого major. Пересборка получает собственный каталог и ревью.

При неизвестном результате выдачи [сверьте точное поле `idempotency_key`](docs/P4_ACCEPTANCE.md#сверка-ключа-на-доске) по всей доске, включая архив. Hermes может сокращать его копию в теле карточки. Продолжайте с ID единственного подходящего совпадения вне архива, включая `done`, после проверки полного набора родителей.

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

### Панель вопросов в Desktop

В исходном Desktop-чате директор показывает визуальные варианты и задаёт вопрос одним обычным сообщением. Для самостоятельных текстовых вопросов доступна штатная панель `clarify` в `platform_toolsets.cli`. Карточка Kanban передаёт материалы и вопрос через `needs_input`. [Правило вопросов](profiles/design-director/skills/motion-art-direction/INTERACTIVE.md#панель-вопросов-в-исходном-чате) · [Проверка P2](docs/STUDIO_P2_ACCEPTANCE.md).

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
PLAYWRIGHT_BROWSERS_PATH=.studio/browsers node --test examples/technology/qa-budget.test.mjs
```

Обе проверки сохраняют отчёты и кадры в `.studio/builds/`. Вторая блокирует создание WebGL-контекста в проверочном браузере. Для просмотра откройте `npm run preview -- <build_path>`, подставив путь из отчёта. [Критерии P2](docs/EXECUTION_PLAN.md#p2-пространственная-сцена-b5)

## Поставка P3 из Git

Выберите чистый checkout нужной ревизии и отдельный `HERMES_HOME`. На этом Mac используется Hermes `v0.23.6`. Три дистрибутива поставляют `frontend-design`, `frontend-design-implementation` и `visual-qa`. Состав и версии указаны в [tools.lock.yaml](config/tools.lock.yaml). Установите профили и проверьте `Source` командами из раздела [Профили и доска](#профили-и-доска). В новом home авторизуйте подписку через `hermes auth add openai-codex --type oauth --browser`, затем настройте модель и Vision из того же раздела.

Навык директора можно передать в корневой карточке штатным `--skill frontend-design`. Директор назначает `frontend-design-implementation` инженеру и `visual-qa` критику через `skills` в `kanban_create`. Проверьте `hermes -p ROLE skills list --enabled-only` и `skills` назначенной карточки. Из результата инженерной карточки критик получает критерии дизайна, статус QA и кадры текущего хеша.

Для motion-лендинга используйте [маршрут арт-дирекции, навыки и инструменты из роликов](docs/MOTION_PROFILE_IMPROVEMENTS.md). Установка, обновление, откат и приёмка motion-поставки собраны в [результатах P3](docs/MOTION_TOOLCHAIN_RESEARCH.md#реализация-p3).

Для Motion P3 из корня студии выполните сверку чистого checkout и установленных ролей. В рабочем Home добавьте `--mirrored-source`, если штатный `profile update` использует отдельный Source. Скрипт проверяет его файлы и версию по переданному checkout и выводит JSON.

```sh
ruby scripts/verify-motion-release.rb "$studio_source_checkout" "$HERMES_HOME"
```

### Раннее ревью первого экрана

Для выразительного первого экрана директор открывает две концепции через `motion-art-direction`. В штатном Kanban цепочка начинается с визуальной пробы A/B, продолжается независимой оценкой и заканчивается решением директора. Визуальный дизайнер рендерит одинаковый контент с разным визуальным решением в `a.html` и `b.html`, держит `index.html` в каталоге пробы и помечает главное действие как `data-primary-action`. Команда из checkout студии:

```sh
npm run qa -- --build /path/to/concept-preview --concept-preview --label card-id
```

Публикация содержит четыре PNG на двух размерах и отметку `stage: concept-preview`. Передайте `--review-source a.html --review-source b.html` и файлы реализации основных блоков. В Interactive директор может показать проверенные кадры владельцу сразу после пробы. Для новых Desktop-брифов `desktop-choice` связывает четыре опубликованных кадра и отдельный ответ по родному журналу Hermes. Проверка `production` перечитывает эти сообщения перед выдачей реализации. Для Autonomous и задач с ранним независимым ревью критик проверяет оба экрана перед выбором. Готовая реализация проходит одно независимое ревью по текущей сборке и согласованию. [Договор о блоках и кадрах](profiles/design-director/skills/motion-art-direction/DECISIONS.md#composition-and-snapshot).

Для пробы с согласованным кадрированием добавьте `--concept-spec <concept-spec.json>`. В объекте `frames` задайте четыре ключа `a-desktop`, `b-desktop`, `a-mobile`, `b-mobile`. Каждый кадр содержит `images` и `positions`. Для позиции укажите `selector`, `box: [x, y, width, height]` и `tolerance` в CSS px. В `positions` включите `[data-primary-action]` и обязательные подписи. Для изображения дополнительно укажите ожидаемые `source` от корня preview, `natural: [width, height]`, `fit` и вычисляемое `position` из `object-position`. Используйте пустой `images` для варианта, где бриф допускает композицию без изображения. Необязательный `fonts` содержит `selector`, `family`, `style` и числовой `weight`. Технический отчёт сохраняет декодирование и выбранный ресурс, геометрию, проверенные точки перекрытия и отдельные сетевые события шрифтов. ZIP-трасса доступна в QA при ошибке. Проверку читаемости деталей внутри изображения выполняет критик по кадру.

```sh
PLAYWRIGHT_BROWSERS_PATH=.studio/browsers node --test examples/concept-check/qa.test.mjs
```

### Проверка финального пакета и возобновление preview

Для финального QA передайте `--git-revision` и `--brief-dir` текущего круга. Для проекта в отдельном репозитории укажите `--source-checkout <корень репозитория>`. Для статичного сайта передайте `--build <каталог сайта внутри checkout>`. Если готовая копия вне checkout, добавьте `--build-source <исходный каталог>` и `--build-recipe static`. Для Vite передайте `--build-source <каталог исходников>`. QA устанавливает зависимости из Git-снимка через `npm ci`, использует закреплённый Vite и записывает версии Vite и Node. Если для Vite также передан `--build`, его байты должны совпасть с воспроизведением. Добавьте `--assets-doc`, если `ASSETS.md` выпускается отдельно от квитанции `--asset-manifest`. В карточке укажите Git SHA, `build_sha256`, `review_snapshot` и обязательные кадры или записи.

Внешняя сборка с обычным сценарием принимает `--journey-spec <файл.json>`. Для основной motion-сцены используйте `--motion-spec`. Journey spec описывает один или несколько сценариев на локальных данных. Поля `before` и `expect` задают видимый элемент и ожидаемое значение его атрибута. Для клавиатуры используйте `press` с именем клавиши, для клика или касания — `click`.

Чтобы опубликовать статичный кадр до действия, задайте `captureBefore: true`. Для проверки только исходного состояния оставьте `steps: []`. В манифесте появятся кадры `journey-<id>-<viewport>-<motion>-before`.

Для сохранения стиля существующей формы добавьте к сценарию `"styleBaseline": {"primary": "#continue"}`, а к шагу после действия — `"styleMatches": {"primary": ".role-button"}`. QA сравнит шрифт, размер, насыщенность, цвет текста, фон и скругление каждого целевого элемента с исходным контролом. Расхождение завершает проверку с указанием роли, ширины и свойств. Имена совпавших ролей сохраняются в отчёте по шагам.

Для передачи результата между ролями добавьте `--summary` к обычной команде QA. В stdout остаются статус, SHA сборки, путь к отчёту и путь к манифесту. Полный JSON и все опубликованные артефакты пишутся как обычно. Для пакетных проверок берите `package_check` из полного отчёта.

Для сравнения расхода запустите `python3 scripts/studio-usage.py design-director:<ID> frontend-engineer:<ID> design-critic:<ID>` с фактическими ID сессий сопоставимой пробы. Скрипт читает локальные счётчики Hermes, разводит основной и вспомогательные вызовы и отдельно показывает кеш. Для продолжающейся сессии снимите показания до и после пробы. Сравнивайте число вызовов и новый вход при том же визуальном допуске. `reasoning_tokens` входит в выход модели.

```json
{
  "journeys": [{
    "id": "settings",
    "path": "/",
    "before": { "selector": "main", "attribute": "data-state", "value": "closed" },
    "steps": [{
      "action": { "type": "press", "selector": "#open", "key": "Enter" },
      "expect": { "selector": "main", "attribute": "data-state", "value": "open" }
    }]
  }]
}
```

Для финальной сверки запустите команду из доверенного checkout источника. Если оператор работает в другом каталоге, укажите доверенный checkout через `--source-checkout`. Подставьте из утверждённого круга каталог брифов и Git SHA, из инженерной карточки — хеш сборки и `manifest_path`.

```sh
npm run preview -- --review "$studio_review_json" --verify \
  --brief-dir "$studio_approved_brief" --git-revision "$studio_git_sha" --build-sha256 "$studio_build_sha256"
npm run preview -- --review "$studio_review_json"
```

Первая команда сверяет брифы, воспроизводит Git-сборку и проверяет доказательства на 1440, 834, 390 и 320 px. Для сценариев она требует открытые состояния на этих ширинах в normal и reduced motion. Motion-видео записываются на 1440 и 390 px. Вторая команда выдаёт URL проверенных байтов и поддерживает исторические снимки. Для `READY_FOR_REVIEW` нужен независимый вердикт по тому же хешу и полный набор доказательств из брифа. [Правило приёмки](docs/EXECUTION_PLAN.md#правило-ready_for_review).

Если axe оставил `incomplete`, откройте указанный кадр и выполните ручную проверку конкретного элемента. Исправьте выявленный дефект и перезапустите QA. Если проверка пройдена, передайте `--axe-review <файл.json>` вместе с `--verify`. Файл содержит `qa_report_sha256` из `review.json` и массив `findings`. У каждой записи есть `frame` из QA, `rule`, точный массив `target` из axe и `observation` с измерением или результатом ручной проверки.

Штатная публикация готовит рядом со снимком `review_parts`, `qa_parts` и части motion-спецификации при её наличии. Индексы фиксируют SHA сборки, SHA исходного документа, размер и SHA каждой части. Для большого документа индекс перечисляет страницы с частями. Критик читает их по одной. Для ручной публикации QA исторического снимка сохранена команда:

```sh
node scripts/publish-review-qa-parts.mjs "$studio_review_json" "$(dirname "$studio_review_json")/qa_parts"
```

В Interactive подтвердите краткий бриф на показ, затем в том же чате выберите визуал после ревью актуального снимка. При изменении решения укажите, что сохранить и что отозвать. Оркестратор продолжает тот же корень на той же доске. Ход рабочего пилота и доказательства сверки версий собраны в [приёмке P0](docs/STUDIO_P0_ACCEPTANCE.md).

### Общий motion QA

Для сайтов с утверждённой motion-сценой инженер описывает жест и проверяемые состояния в `motion-scenes.json` проекта. Общий runner принимает готовую локальную сборку с `index.html`, фиксирует её байты, проходит сцены на 1440×900 и 390×844 в normal и reduced motion и публикует кадры и отчёт тем же `review-files`. Для обычного сайта действует его штатный функциональный QA.

```sh
npm run qa -- --build /path/to/project/dist \
  --motion-spec /path/to/project/motion-scenes.json --label card-id
```

Пути могут быть абсолютными. Runner обслуживает файлы сборки на локальном preview и проверяет сцены внутри одной страницы. Для запросов используй локальные mock-данные. Из брифа берутся только действия и признаки нужных состояний. Например, для кнопки, после которой `.slot` меняет `data-state` и смещается через CSS-переход:

```json
{
  "scenes": [
    {
      "id": "show-slot",
      "action": { "type": "click", "selector": "#choose-time" },
      "before": { "selector": ".slot", "attribute": "data-state", "value": "idle" },
      "accent": { "selector": ".slot", "animation": "transform" },
      "after": { "selector": ".slot", "attribute": "data-state", "value": "selected" }
    }
  ]
}
```

- `path` по умолчанию `/`. Для отдельной страницы укажите путь к HTML-файлу сборки или существующий hash-маршрут, например `/work/index.html` или `/#gallery`.
- `action` принимает `click` с CSS-селектором, `press` с селектором и `key` или `wheel` с вертикальным `dy`. `click` выполняется как tap в мобильном контексте. `wheel` проверяет прокрутку колесом на обоих размерах. Особые жесты, обратную прокрутку или быстрый повтор проверяйте дополнительно, когда их требует сцена.
- `accent.animation` выбирает ровно одну CSS/WAAPI-анимацию по имени, свойству перехода или ID. Runner видит её запущенной после ввода и останавливает на середине по времени, чтобы снять кадр. Для JS или canvas вместо этого укажите `accent` в формате `before`, с DOM-атрибутом видимой промежуточной фазы. Добавьте `reduced` в том же формате, если финальный вид в reduced motion отличается от `after`.
- Для ключевой сцены задайте `record: true`. Runner делает дополнительный прогон без остановки анимации, публикует WebM и PNG-полосу кадров из клипа. В этом же снимке хранится точный `motion-scenes.json` с хешем. `followUp` принимает до четырёх шагов `{ "action": ..., "expect": ... }` для повтора действия или обратной прокрутки после итогового состояния. Для полосы кадров используются локальные `ffmpeg` и `ffprobe`; `review-files` даёт критику PNG, WebM открывает оператор.
- Критик получает `checks[].journey.motion_scenes` в `qa.json` и соответствующие PNG в `metadata.review_snapshot`. Если жест не запустил нужную фазу или она появилась в reduced motion, QA завершится с ошибкой. Измерение относится к указанной анимации или фазе. Критик отдельно смотрит сам кадр и связь движения с намерением пользователя.

[Проверенные приёмы с живыми примерами и статическими вариантами](examples/motion-stories/README.md).

### Touch-режим и P1

Если у сцены свой мобильный жест, задайте `mobileAction` рядом с `action`, например `{ "type": "swipe", "direction": "up", "distance": 396 }`. Для обратного шага используйте `followUp[].mobileAction`. Задавайте `distance` в CSS-пикселях так, чтобы траектория помещалась во viewport. Chromium получает `touchStart`, `touchMove` и затем `touchEnd` после короткой остановки пальца. Настольный вариант сохраняет своё действие, а отчёт явно указывает `input: swipe` или `wheel`. Скрипт B5 использует ту же функцию.

[Пилот Lenis на одинаковой GSAP-сцене](examples/motion-stories/scroll-pilot/README.md#сравнение-lenis) · [Проба материала B5](examples/technology/material-study/README.md).

### Подключения по запросу

Hermes поставляет фрагменты вместе с соответствующей ролью. Откройте `hermes -p ROLE config edit` и примените выбранный фрагмент к `mcp_servers`. Для активной записи поставьте `enabled: true`. На требуемой поверхности замените `no_mcp` явным `mcp-<name>`. Для критика используйте [настройку review-files](#чистая-установка-review-files). Соединение проверяется через `hermes -p ROLE mcp test SERVER`. [Фрагменты директора](profiles/design-director/integrations/README.md) · [Фрагменты инженера](profiles/frontend-engineer/integrations/README.md)

- **Context7** подключается инженеру для справки по публичным библиотекам. Для разовой проверки можно убрать `headers`: в пробе P3 публичный `/mcp` вернул документацию React без ключа. Для авторизованного ключа используйте локальный `CONTEXT7_API_KEY`. Для OAuth замените URL на `https://mcp.context7.com/mcp/oauth`, уберите `headers` и добавьте `auth: oauth`, затем выполните `hermes -p frontend-engineer mcp login context7`. [Настройка Context7](https://context7.com/docs/resources/all-clients)
- **OpenDesign** подключается директору для чтения. Задайте локальные `STUDIO_OD_NODE`, `STUDIO_OD_CLI` и `STUDIO_OD_URL` из фактического запуска. [Подготовка демона и проба](#opendesign)
- **21st.dev и HorizonX** используются во время Grill Me вместе с источниками, подходящими каждому открытому решению. Для готовых витрин директор проверяет HorizonX Library, а для кнопок, секций и тем выбирает соответствующий тип поиска 21st.dev. **Details.so** доступен как дополнительный источник. Директор продолжает подбор до выбора владельца и сверяет запись решений перед пробой и производством. Скачивание, получение кода, экспорт и платную генерацию согласуйте отдельно. [Поиск референсов](profiles/design-director/skills/motion-art-direction/REFERENCE_RESEARCH.md) · [Проверка решений](profiles/design-director/skills/motion-art-direction/DECISIONS.md)
- **Playwright MCP** подключается на задачу публичных референсов или локальной диагностики. Манифест и lockfile лежат у директора. Установите их зависимости в локальный каталог `.studio/tools/playwright-mcp`, поскольку Hermes проверяет всё дерево поставки и отклоняет симлинки из `node_modules`. Для `STUDIO_PLAYWRIGHT_MCP` укажите `$PWD/.studio/tools/playwright-mcp/node_modules/.bin/playwright-mcp`, для `STUDIO_CHROMIUM` — путь к браузеру после `npm run qa:install`. Открывайте разрешённые публичные ссылки или тестовый preview в изолированном контексте. [Общий фрагмент Playwright](profiles/design-director/integrations/mcp/playwright.yaml) · [Настройка Playwright MCP](https://github.com/microsoft/playwright-mcp)
- **Behance** дополняет поиск арт-дирекции, композиции, типографики, motion и 3D авторскими кейсами. Директор ищет публичные проекты через штатный `web_search` и связывает найденный приём с открытым решением брифа. [Порядок поиска](profiles/design-director/skills/motion-art-direction/REFERENCE_RESEARCH.md#behance) · [Включение в установленной роли](profiles/design-director/integrations/README.md)

  ```sh
  mkdir -p .studio/tools/playwright-mcp
  cp profiles/design-director/integrations/mcp/package.json \
     profiles/design-director/integrations/mcp/package-lock.json .studio/tools/playwright-mcp/
  npm ci --prefix .studio/tools/playwright-mcp --ignore-scripts
  ```

- **shadcn и Storybook MCP** относятся к проектам с соответствующим registry или уже установленным Storybook. `STUDIO_SHADCN` и `STUDIO_PROJECT_ROOT` указывают на закреплённый CLI и выбранный checkout. `STUDIO_STORYBOOK_MCP_URL` указывает на локальный `/mcp` запущенного Storybook. Для обычной проверки исходных компонентов сначала используйте инструменты самого проекта.

Некоторые вызовы Playwright MCP, например `browser_resize`, Hermes классифицирует как операции с побочным эффектом. В обычном чате их можно разрешить разово. Для автономной карточки оператор может заранее добавить в локальный `command_allowlist` роли только конкретные вызовы выбранного сценария в формате `mcp:playwright/<tool>`. Удалите эти записи при отключении MCP. [Режим доверия MCP в Hermes](https://github.com/NousResearch/hermes-agent/blob/v0.23.6/website/docs/reference/mcp-config-reference.md)

Команды установки и включения [Design Discovery](#design-discovery) и [Advanced Delegation](#advanced-delegation) выполняйте в том же студийном home штатным launcher с управляемой средой. Для каждого плагина проверьте `hermes -p design-director plugins doctor NAME --ci`. Первый чат Design Discovery начинайте с обычного текста брифа, затем запускайте процедуру обнаружения дизайна. Проверьте чистый `Brief` в экспорте и завершите дизайн-сеанс.

### Figma MCP

Директор читает слои выбранного фрейма, инженер использует его структуру и стили при реализации. В Hermes для этого предусмотрен [общий фрагмент Framelink](profiles/design-director/integrations/mcp/figma.yaml) со штатным Figma REST API. Рабочий инструмент — `get_figma_data`. Официальный удалённый Figma MCP относится к [клиентам из каталога Figma](https://developers.figma.com/docs/figma-mcp-server/remote-server-installation/).

1. Скопируйте `package.json` и `package-lock.json` из `profiles/design-director/integrations/mcp/figma/` в `.studio/tools/figma-mcp/` и выполните `npm ci --ignore-scripts --prefix .studio/tools/figma-mcp`.
2. Откройте настройки безопасности Figma и создайте отдельный [персональный токен](https://help.figma.com/hc/en-us/articles/8085703771159-Manage-personal-access-tokens) со scope `file_content:read`. Храните `FIGMA_API_KEY` в отдельном локальном env-файле с правами `0600`. Укажите его путь как `STUDIO_FIGMA_ENV`, путь Node как `STUDIO_FIGMA_NODE` и путь бинарника из `.studio/tools/figma-mcp/node_modules/.bin/` как `STUDIO_FIGMA_MCP`.
3. Примените фрагмент к рабочим профилям, включите сервер и toolset `mcp-figma` в CLI. Проверьте `hermes -p ROLE mcp test figma`, затем вызов `get_figma_data` по ссылке на доступный фрейм. Для квитанции онлайн-макета сохраните ссылку с `node-id` и результат чтения структуры по [правилам Studio](profiles/design-director/skills/motion-art-direction/DECISIONS.md#доказательства-поиска-и-показа).

### Обновление и откат

Проверяйте записанный `Source` через `hermes profile info ROLE`. В выделенном checkout этого источника выберите проверенную ревизию и выполните `hermes profile update ROLE`. Навыки обновятся из дистрибутива, локальный `config.yaml` сохранится. Применяйте изменившиеся ключи роли точечно. Если прежняя установка включила стандартный Hermes Mobile App Connector, отключите его в каждой студийной роли штатной командой `hermes -p ROLE plugins disable hermes-mobile-app-connector` и проверьте список инструментов в новой сессии. Для отката отключите выбранные плагины и MCP, верните предыдущий снимок `Source`, обновите профили и восстановите изменённые ключи. Для снятого управляемого навыка сверяйте происхождение копии перед её удалением. [Критерии чистой установки, обновления и отката](docs/EXECUTION_PLAN.md#p3-04-принять-чистую-установку-обновление-и-откат)

## Поставка P4 для иллюстраций

В пробном студийном `HERMES_HOME` установите профиль из checkout и сверьте `Source`. Для обработки пакета проверьте доступность `ffmpeg` и `ffprobe` из сессии роли. Для генерации изображений в `hermes -p visual-designer tools` выберите провайдер и модель в разделе Image Generation. Эта настройка делается в профиле Hermes. Возможность редактирования по опорному кадру проверьте в эффективной схеме `image_generate`. [Image Generation в Hermes](https://hermesagent.com/docs/user-guide/features/image-generation)

```sh
hermes profile install ./profiles/visual-designer --yes
hermes profile info visual-designer
hermes -p visual-designer skills list --enabled-only
```

Директор передаёт `asset-production` в назначенной карточке. Визуальный дизайнер сохраняет исходник, файлы для сайта, PNG для ревью и `ASSETS.md` в `assets/incoming/<ID карточки>/`. Для проверки генерации сопоставьте провайдера из результата `image_generate`, размеры файла и путь в результате той же карточки. [План P4](docs/P4_EXECUTION_PLAN.md#этапы-реализации-и-приёмки)

Для послойной сборки или смены состояний одного предмета поручите дизайнеру подготовить полную серию до работы над интерактивом. В брифе укажите последовательность, неизменную сцену и допустимый способ получения. Дизайнер проверяет полноту готового источника, при необходимости использует согласованную генерацию и сравнивает кадры в размерах сайта. Для Nano Banana используйте предусмотренный в Hermes маршрут после согласования доступа. [Порядок подготовки серии](profiles/visual-designer/skills/asset-production/IMAGE_SERIES.md)

Визуальный дизайнер фиксирует пути, SHA-256 и ID сцен в [квитанции пакета](profiles/visual-designer/skills/asset-production/SKILL.md) и публикует доказательства через `npm run qa -- --publish-package <receipt.json>`. Повтор с неизменённой квитанцией возвращает тот же снимок. Для пакета прежнего формата дизайнер переиздаёт утверждённые файлы в новой карточке. Инженер B1 передаёт `metadata.asset_receipt` без изменений через `npm run qa -- --asset-manifest <receipt.json>`. Основная сцена `house-on-slope` проверяется внутри `.hero .project`. При разных файлах по размерам квитанция указывает `viewport`. [Регрессии B1](examples/landing/qa-series.test.mjs)

## Расширение P5

Поставка P5 добавляет закреплённые Skills для концепций, интерактивной графики, React, движения и независимого ревью. Выбирайте профильный Skill в поле `skills` назначенной карточки. [План и проверки P5](docs/P5_EXECUTION_PLAN.md)

Пакеты MCP для инженера и критика устанавливаются из манифестов их ролей в локальный `.studio/tools`. Chromium и Playwright MCP берутся из прежней поставки.

```sh
mkdir -p .studio/tools/engineer-mcp .studio/tools/critic-mcp
cp profiles/frontend-engineer/integrations/mcp/package*.json .studio/tools/engineer-mcp/
cp profiles/design-critic/integrations/mcp/package*.json .studio/tools/critic-mcp/
npm ci --prefix .studio/tools/engineer-mcp --ignore-scripts
npm ci --prefix .studio/tools/critic-mcp --ignore-scripts
```

Для активных маршрутов подключите [Playwright](profiles/design-director/integrations/mcp/playwright.yaml) и [Context7](profiles/frontend-engineer/integrations/mcp/context7.yaml). Для публичного Context7 используйте endpoint без `headers`. Директор ищет референсы через нативный `find` 21st или методы поиска, объявленные подключённым сервером. Для инженерного 21st Build используйте `.studio/tools/engineer-mcp/node_modules/.bin/21st` версии 1.18.1 из этого же lockfile.

### Чистая установка review-files

После установки дистрибутива `design-critic` и зависимостей MCP выполните из корня checkout. Команды подставляют в [фрагмент review-files](profiles/design-critic/integrations/mcp/review-files.yaml) абсолютные пути и включают его только на CLI критика.

```sh
export HERMES_HOME="${HERMES_HOME:-$PWD/.studio/hermes}"
export STUDIO_REVIEW_FILES_MCP="$PWD/.studio/tools/critic-mcp/node_modules/.bin/mcp-server-filesystem"
export STUDIO_REVIEW_SOURCES="$PWD/.studio/p5/review-sources"
export STUDIO_REVIEW_SKILLS="$HERMES_HOME/profiles/design-critic/skills"
mkdir -p "$STUDIO_REVIEW_SOURCES"
studio_review_config="$(ruby -ryaml -rjson -e '
  config = YAML.safe_load(File.read(ARGV.fetch(0))).fetch("mcp_servers").fetch("review-files")
  expand = ->(value) { value.gsub(/\$\{([A-Z_]+)\}/) { ENV.fetch(Regexp.last_match(1)) } }
  config["enabled"] = true
  config["command"] = expand.call(config.fetch("command"))
  config["args"] = config.fetch("args").map(&expand)
  puts JSON.generate(config)
' profiles/design-critic/integrations/mcp/review-files.yaml)" &&
hermes -p design-critic config set mcp_servers.review-files "$studio_review_config"
ruby scripts/studio-review-access.rb "$HERMES_HOME" restrict
hermes -p design-critic mcp test review-files &&
printf '%s\n' "$STUDIO_REVIEW_SOURCES" > "$HERMES_HOME/studio-review-sources.path"
```

### Подготовка материалов ревью

Успешный QA публикует `review.json`, полный `qa.json` и PNG в одном снимке. Передайте критику `metadata.review_snapshot`.

Перед запуском нового проектного browser-ревью оставьте карточку в `blocked` и подготовьте [компактное разрешение](profiles/design-director/skills/motion-art-direction/CONCEPT_REVIEW.md#допуск-критика). В JSON-запросе preflight укажите те же `board`, `root`, `round`, `revision`, `review_task`, `scope`, `build_sha256`, для производства также `direction` и согласованный `comparison_sha256`, если он задан. Добавьте `approval_card` с ID разрешения. В `reviews` укажите для каждого снимка `{manifest, frames}` с абсолютным путём и ключами PNG из манифеста. Для motion-снимка добавьте `gestures: [{id, viewport, before, accent, after}]` с ключами кадров. Для мгновенного шага укажите `instant: true` и опустите `accent`. Выберите кадры для всех критериев из карточки, включая узкий экран, если он входит в бриф.

Укажите в `reviews[].inputs` дополнительные документы, исходники и сравнительные кадры, на которые ссылается карточка. Каждый вход содержит `{path, sha256, kind}`, где `path` указан относительно каталога снимка, а `kind` равен `text` или `image`. Baseline можно положить в отдельный подкаталог снимка. Опубликованные `PRODUCT.md` и `DESIGN.md` preflight проверяет автоматически.

Preflight проверяет разрешение, хеши и доступность входов через тот же файловый MCP с ограниченными корнями. При необходимости он готовит части исторических отчётов. После успеха можно открыть временный доступ и разблокировать карточку. Закрытие сверяет владельца доступа. Если worker держит соединение, дождитесь его завершения и повторите `close`.

```sh
ruby scripts/studio-review-access.rb "$HERMES_HOME" open "$studio_board" "$studio_critic_task" \
  --evidence "$studio_evidence_json" "$studio_review_json" &&
hermes kanban --board "$studio_board" unblock "$studio_critic_task" --reason "Доказательства и доступ проверены"
# После завершения карточки и её worker
ruby scripts/studio-review-access.rb "$HERMES_HOME" close "$studio_board" "$studio_critic_task"
```

Для нескольких снимков перечислите все манифесты и в команде, и в запросе. Для самостоятельного пакета ассетов штатная форма `open … package.json` сохраняется. `restrict` восстанавливает узкий CLI критика после обновления профиля с сохранением локального конфига.

```sh
npm run qa -- --review-source index.html --review-source style.css
npm run qa:b3 -- --review-source src/style.css
```

Для финального ревью передайте `--brief-dir <каталог-утверждённого-брифа>`. Runner копирует `PRODUCT.md` и `DESIGN.md` как неизменяемые файлы в тот же снимок, где лежат отчёт и PNG. Ранняя проба A/B публикуется без этого аргумента.

В Hermes QA берёт общий корень из `studio-review-sources.path`. Для автономной пробы без Home можно задать `--review-sources-root`. Символические ссылки во входном снимке отклоняются до сборки. B5 учитывает встроенный JavaScript и скрипты, которые Chromium запросил до первого ввода. B1 проверяет восстановление формы, переполнение, axe и reduced motion в состояниях ошибки и подтверждения. B3 публикует наблюдения сценария и кадр первого экрана на 320 px.

### Откат P5

Перед установкой создайте архив текущих профилей с остановленным шлюзом. Подготовьте следующий Git Source отдельно от прежних Source. Скрипт запишет физический Home, прежние Source и управляемые пути двух поставок.

```sh
export HERMES_HOME="$PWD/.studio/hermes"
export STUDIO_HERMES="$PWD/.studio/bin/hermes"
studio_p5_source='<абсолютный путь к закреплённому Git Source>'
studio_rollback="$PWD/.studio/p5/rollback-revision"
ruby scripts/rollback-p5.rb --prepare "$studio_rollback" "$studio_p5_source"
```

Для отката запустите `ruby scripts/rollback-p5.rb "$studio_rollback"` с тем же Home и остановленным шлюзом. Скрипт сверяет привязку до запуска Hermes. Архивы прежнего формата без записи Home отклоняются. После проверки снимка скрипт сохраняет незавершённый перенос в `retired-*/pending.json` и по завершении переименовывает его в `completed.json`.

**Возобновление после прерывания.** Повторите ту же команду с тем же архивом и Home. Скрипт проверит уже перенесённые пути и продолжит с оставшихся. Если запланированный файл изменился, скрипт остановится и укажет путь.

**Восстановление после ручного понижения или отката без журнала.** Передайте проверенный Git Source P5, чтобы подтвердить байты оставшихся путей. При наличии таких путей без Git Source скрипт завершится с ошибкой.

```sh
ruby scripts/rollback-p5.rb "$studio_rollback" "$studio_p5_source"
```

Для более поздней поставки передайте её Git Source вторым аргументом и полный проверенный SHA третьим. Скрипт берёт содержимое из указанного коммита. Он сохраняет пути, которые отличаются от эталона, и пользовательские Skills, появившиеся после предыдущего переноса в рамках того же цикла.

### Проверка Hairline Adopt

Выполните `npm ci`, `npm run qa:install` и `npm run qa:hairline` из корня checkout. Сценарий читает [синтетический SVG](examples/hairline/studio-mark.svg), собирает из его двух фигур автономный HTML и проверяет его без сети. При запуске из других каталогов укажите `HAIRLINE_LOOK_CACHE` на checkout студии и `PLAYWRIGHT_BROWSERS_PATH` на его абсолютный путь к `.studio/browsers`.

У shadcn используйте локальный CLI из `.studio/tools/engineer-mcp/node_modules/.bin`. Для Impeccable укажите `IMPECCABLE_BIN` на проверенный бинарник с контрольной суммой из `config/tools.lock.yaml`. Для Blender используйте отдельный экземпляр с тестовой сценой и портом loopback.
