# Инструменты и библиотеки из роликов

| Потребность | Что открыть и проверить |
| --- | --- |
| 3D с камерой | В vanilla используй имеющийся Three.js и опыт B5. Для React проверь [React Three Fiber](https://github.com/pmndrs/react-three-fiber). R3F 9 соответствует React 19. Проверь peer-версии целевого проекта и управление по touch. |
| Преломление | Название из Reel `liquid-glass-js` неоднозначно. Практический вариант для пробы — [`@liquidglassjs/core`](https://github.com/Amir-Abushanab/liquid-glass-js), SVG-first, с CSS-вариантом для простого матового стекла. Сверь доступный renderer, читаемость, hit-testing и dispose в каждом нужном движке. |
| Движущийся градиент | [`@shadergradient/react`](https://github.com/ruucm/shadergradient) в React с совместимым R3F и Three.js. Проверь локальное происхождение текстур, статический цвет и отключение движения. |
| Жидкий металл | [Paper Liquid Logo](https://github.com/paper-design/liquid-logo) служит демо, его [LICENSE](https://github.com/paper-design/liquid-logo/blob/main/LICENSE) — PolyForm Shield. Для адаптации используй `LiquidMetal` из [Paper Shaders](https://github.com/paper-design/shaders), библиотека Apache-2.0, варианты для vanilla и React. Передай собственный знак и статичный эквивалент. |
| GitHub | Открой первичный репозиторий и возьми permalink, лицензию и оригинальный пример. Для просмотра публичного кода достаточно браузера, `git` или `gh`; при наличии штатного Skill `github` используй его раздел чтения. |
| Claude Code | Штатный frontend-инженер работает на Codex. Если карточка прямо выбирает Claude Code и настроены CLI и доступ, примени штатный Skill `claude-code`, когда он доступен, или [CLI](https://code.claude.com/docs/en/cli-reference). Запускай из согласованного изолированного каталога. Для `claude -p` выбирай через `--tools` только инструменты задачи, например `Read,Edit,Write`. Передай нужный фрагмент. Проверь diff и браузер тем же способом, что для результата Codex. |
| Obsidian и Textura starter | Когда получен vault из [starter Textura](https://github.com/textura-agency/next16-claude-starter), выбери нужные Markdown-заметки о сцене, ассетах и токенах. Согласованные решения перенеси в версию `DESIGN.md` проекта. Если нужен пользовательский vault, используй штатный `obsidian` при его доступности. |

Устанавливай только выбранный пакет в самом проекте по результату пробы. Закрепи фактическую версию lockfile проекта. Для стилистического референса достаточно публичного preview.

## Timeline и ScrollTrigger

Для сложной сцены используй Timeline + ScrollTrigger с нативным скроллером как вариант пилота. Сравни тот же контент и действие с CSS/WAAPI. Проверь фактический прогресс при прокрутке в обе стороны, resize, мобильный свайп, клавиатуру, видимость CTA при отключённом движении и `revert()` при смене media или уходе со сцены. Пинь контейнер, анимируй его дочерние слои. Если принят GSAP, используй `gsap-scrolltrigger` и закрепи зависимость в lockfile проекта. [ScrollTrigger](https://gsap.com/docs/v3/Plugins/ScrollTrigger/) · [Стандартная лицензия GSAP](https://gsap.com/community/standard-license/).

В шаблоне конкретного проекта оставь одного владельца скролла и один цикл обновления. Удали дублирующее сглаживание, повторяющиеся reveal и фоновые циклы, если они не передают информацию. Для сценария с удержанием сохрани обычное подтверждение без заданной длительности нажатия. Прикладные формы используют штатные эффекты CSS и нативное управление.

## React Bits

1. Выбери один компонент под утверждённую сцену. Для React-проекта с shadcn добавь `"@react-bits": "https://reactbits.dev/r/{name}.json"` в существующий объект `registries` файла `components.json`. Поставляемый фрагмент находится в `integrations/mcp/react-bits.registry.json` роли. Используй `view_items_in_registries` либо закреплённый shadcn CLI: `view @react-bits/SplitText-TS-CSS`, затем `add @react-bits/SplitText-TS-CSS --dry-run`. Выбери TS/JS и CSS/Tailwind по проекту; посмотри, какие файлы и зависимости появятся, перед записью. Если endpoint недоступен, возьми этот же item с закреплённой ревизии в [`public/r`](https://github.com/DavidHDev/react-bits/tree/c58b18c20c0ef0e22a22b01fec3ae2ff59f5d5e3/public/r). [Настройка реестра](https://reactbits.dev/get-started/mcp) · [Установка](https://reactbits.dev/get-started/installation).
2. Сохрани в целевом проекте ссылку на точный upstream revision, название item, notice и текст лицензии. Проверяй фактический diff и peer-зависимости после `add`. Лицензия MIT + Commons Clause позволяет включать эффект в проект с сохранением условий; профили распространяют ссылку и рецепт. [Условия](https://github.com/DavidHDev/react-bits/blob/c58b18c20c0ef0e22a22b01fec3ae2ff59f5d5e3/LICENSE.md).
3. Для Split Text начни с одного заголовка; сохраняй `h1`, цельное accessible name и видимый статический вариант при reduce и поздней загрузке. Star Border оставляет нативную кнопку и её фокус; отключи декоративный pulse для reduce. Aurora рассматривай, когда нужен именно фон, и проверяй читаемый статичный фон при reduce и недоступном WebGL. [Split Text](https://reactbits.dev/text-animations/split-text) · [Star Border](https://reactbits.dev/animations/star-border) · [Aurora](https://reactbits.dev/backgrounds/aurora).

## Lenis по результату сравнения

Сравни A с нативной прокруткой и B с Lenis при неизменных GSAP-сцене, CTA и данных. Переиспользуй `examples/motion-stories/scroll-pilot/README.md` из checkout студии. Для первого прогона оставь настоящий touch и нативный скролл в reduced motion. Зафиксируй влияние на жест, якорь с фокусом, PageDown, вложенный список, возврат из вкладки и повторный вход. Если сравнение не показывает пользы для конкретной страницы, её режим остаётся нативным.

- Самостоятельный Lenis — `autoRaf: true`, рекомендованный CSS, при уходе `destroy()`. Режим простоя живёт в Lenis.
- Lenis с GSAP — `autoRaf: false`, единый `gsap.ticker`, секунды умножаются на 1000 для `lenis.raf()`. Подписка на scroll обновляет `ScrollTrigger`. Удаляй callback из ticker, отписывайся и уничтожай экземпляр при смене media или уходе. Для обычного document scroll `scrollerProxy` не нужен. Если проект уже использует ScrollSmoother, оставь один фактический механизм сглаживания.

`anchors: true` проверяй на URL и переносе фокуса. Когда сглаженный якорь перехватывает следующий PageDown, вызови `lenis.reset()` перед нативным действием клавиши и сохрани её браузерное поведение. Сними этот обработчик при очистке. Для внутренних списков используй отдельное нативное управление, например `data-lenis-prevent`. [Lenis 1.3.30](https://github.com/darkroomengineering/lenis/blob/v1.3.30/README.md) · [ScrollSmoother](https://gsap.com/docs/v3/Plugins/ScrollSmoother/).
