# Осмотр крепления фасада

Три позы одного учебного фасада Ф–01 объясняют положение кронштейна. Сначала доступен статичный кадр. После явного открытия 3D можно разнести детали и вернуть их на место. `?view=static` открывает те же три шага с WebP. Подписи и текстовый разбор доступны без WebGL. Прокрутка нативная, рендер в покое останавливается. [Раскадровка](DESIGN.md) · [Рецепт профиля](../../../profiles/frontend-engineer/skills/motion-effect-adoption/3D_NARRATIVE.md).

## Сборка и запись

Из checkout студии после `npm ci` и `npm run qa:install` выполните:

```sh
study="$PWD/examples/motion-stories/fastening"
dist="$(mktemp -d "${TMPDIR:-/tmp}/studio-fastening.XXXXXX")"
./node_modules/.bin/vite build "$study" --base ./ --outDir "$dist"
PLAYWRIGHT_BROWSERS_PATH=.studio/browsers node "$study/qa.mjs" "$dist" fastening
```

Для финального пакета из согласованной Git-ревизии runner строит замороженный кандидат сам:

```sh
PLAYWRIGHT_BROWSERS_PATH=.studio/browsers node "$study/qa.mjs" --git-build fastening "$(git rev-parse HEAD)"
```

Отчёт указывает замороженный `build_path`, `build_sha256` и манифест `review.json`. Снимок публикует кадры A/B, реальный ввод в normal и reduce на desktop и mobile, fallback без WebGL, записи и числовой отчёт по запросам. Для регенерации трёх собственных постеров запустите `render-posters.mjs "$dist" <выходной-каталог>` с `PLAYWRIGHT_BROWSERS_PATH=.studio/browsers` и доступным `cwebp`. Кадры повторяют позы из сборки. После замены файлов в `public/posters/` пересоберите пилот.

В `/?study=lighting` сравните ровный и боковой свет на собранном фасаде. Правый торец после переключения выделяется на фоне более тёмной лицевой панели. Та же кнопка меняет свет в WebGL, закрытие возвращает выбранный poster и фокус. Для регенерации световых кадров добавьте к команде рендера третий аргумент `lighting`. Происхождение, кадрирование и карта поз приведены в [ASSETS.md](ASSETS.md). Браузерный QA снимает оба света на desktop и mobile и проверяет mobile в режиме без WebGL.

## Замер на устройстве

Для замера на Mac передайте `STORY_CHROME` с путём к установленному Chrome, затем вызовите `node "$study/profile-device.mjs" <build_path> <каталог-отчёта>`. Скрипт открывает обычный Chrome, записывает GPU и отдельно помечает мобильную эмуляцию. Он сравнивает A/B на одной сборке, сохраняет пять циклов разнесения и сборки, время до отправки первого 3D-кадра, p95 интервалов между `requestAnimationFrame` во время движения и счётчик лишних отрисовок в простое.

Для приёмки P2 отчёт о производительности берётся с Mac с аппаратным WebGL. Мобильная эмуляция Chromium подтверждает компоновку и touch-ввод. Локальный preview отдаёт ресурсы без сжатия, gzip в QA указан как величина для сравнения пакетов.
