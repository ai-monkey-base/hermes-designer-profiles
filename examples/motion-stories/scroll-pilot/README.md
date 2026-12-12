# Пилот ScrollTrigger на нативной прокрутке

Один сайт и общий контент «Свет по пути». По умолчанию открывается вариант `?engine=native` с CSS sticky. `?engine=gsap` добавляет согласованный Timeline и pin. Пакет `gsap@3.15.1` закреплён в этом примере и импортируется динамически для B. Текст, порядок глав и CTA общие. [Бриф движения](DESIGN.md).

Команды из checkout студии после `npm ci` и `npm run qa:install`:

```sh
pilot="$PWD/examples/motion-stories/scroll-pilot"
dest="$(mktemp -d "${TMPDIR:-/tmp}/studio-scroll.XXXXXX")"
npm --prefix "$pilot" ci --ignore-scripts
npm --prefix "$pilot" run build -- --outDir "$dest"
review_sources=(--review-source index.html)
for asset in "$dest"/assets/*; do
  review_sources+=(--review-source "assets/${asset##*/}")
done
npm run qa -- --build "$dest" --motion-spec "$pilot/motion-scenes.json" \
  --brief-dir "$pilot" --label p0-native-scroll "${review_sources[@]}"
PLAYWRIGHT_BROWSERS_PATH=.studio/browsers node "$pilot/qa.mjs" "$dest"
```

Штатный QA сверяет активный GSAP в normal и нативный fallback в reduce, публикует кадры и WebM на 1440 и 390 px при прямом и обратном вводе; дополнение проверяет 320 px, фокус после Enter, touch-свайп и очистку pin/transform при смене reduced motion. Свайп в Chromium эмулируется через CDP, физический телефон требуется для оценки ощущаемой плавности. Текущий простой раздел оставляет нативный вариант по умолчанию. [Условия GSAP](https://gsap.com/community/standard-license/).

## Сравнение Lenis

Сравнение включает `?engine=native&scroll=native`, `?engine=gsap&scroll=native` и `?engine=gsap&scroll=lenis`. Во всех трёх совпадают главы, CTA и вложенный список. GSAP-ветки запускают один таймлайн. Lenis активируется на desktop с fine pointer и `no-preference`; на touch и в reduce браузер управляет прокруткой. `?scroll=lenis` демонстрирует самостоятельный режим `autoRaf`.

После сборки выполните:

```sh
npm run qa -- --build "$dest" --motion-spec "$pilot/lenis-scenes.json" \
  --brief-dir "$pilot" --label p1-lenis-swipe "${review_sources[@]}"
evidence_dir="$(mktemp -d "${TMPDIR:-/tmp}/studio-lenis-evidence.XXXXXX")"
PLAYWRIGHT_BROWSERS_PATH=.studio/browsers node "$pilot/qa-lenis.mjs" \
  "$dest" "$evidence_dir" "$pilot/lenis-scenes.json" > "$evidence_dir/lenis-controls.json"
```

Первая команда записывает wheel на desktop, touch-swipe на mobile и обратный жест. Отдельные кадры показывают normal и reduce. Вторая проверяет якорь с фокусом, PageDown, вложенный список, возврат к Chromium-вкладке с `frozen → active`, переключение media и запросы зависимостей. Для каждой сцены она проверяет, что после одного жеста и остановки прокрутки заголовок и длительность целиком видны ниже плашки. В исходном кандидате остаётся нативная ветка, которая достигает того же содержательного акцента одним вводом и обходится без загрузки библиотек. Эмуляция в Chromium подтверждает маршрут ввода.

Отчёт `qa-lenis.mjs` также содержит `opening_frames` для 1440×900 и 390×844. Это локальные PNG до перехода к якорю или прокрутки, с границами CTA и SHA-256 каждого кадра. Они дополняют записи, которые начинаются в `#atlas`.

## Сравнение заголовка с React Bits

Изолированный [hero](headline/index.html) использует одинаковый заголовок, описание и CTA в `?title=plain` и `?title=split`. В пробе Split Text запускается по «Повторить показ». Кнопка возврата восстанавливает исходное состояние и фокус. При reduced motion остаётся цельный заголовок. Зафиксирован [исходник реестра](https://raw.githubusercontent.com/DavidHDev/react-bits/c58b18c20c0ef0e22a22b01fec3ae2ff59f5d5e3/public/r/SplitText-JS-CSS.json) и [лицензия для приложения](https://raw.githubusercontent.com/DavidHDev/react-bits/c58b18c20c0ef0e22a22b01fec3ae2ff59f5d5e3/LICENSE.md).

```sh
pilot="$PWD/examples/motion-stories/scroll-pilot"
vendor="$pilot/node_modules/.cache/react-bits"
react_bits="https://raw.githubusercontent.com/DavidHDev/react-bits/c58b18c20c0ef0e22a22b01fec3ae2ff59f5d5e3"
headline_dist=$(mktemp -d "${TMPDIR:-/tmp}/studio-headline.XXXXXX")
headline_qa=$(mktemp -d "${TMPDIR:-/tmp}/studio-headline-qa.XXXXXX")
npm --prefix "$pilot" ci --ignore-scripts &&
mkdir -p "$vendor" &&
curl -fsSL "$react_bits/public/r/SplitText-JS-CSS.json" -o "$vendor/item.json" &&
jq -j '.files[0].content' "$vendor/item.json" > "$vendor/SplitText.jsx" &&
test "$(shasum -a 256 "$vendor/SplitText.jsx" | cut -d ' ' -f 1)" = f3b9433ce28aa703f4ea6c4e7a7d023aa91de3f4b21002fc99477ea095c932b1 &&
./node_modules/.bin/vite build "$pilot/headline" --base ./ --outDir "$headline_dist" &&
curl -fsSL "$react_bits/LICENSE.md" -o "$headline_dist/REACT-BITS-LICENSE.md" &&
PLAYWRIGHT_BROWSERS_PATH=.studio/browsers node "$pilot/headline/qa.mjs" "$headline_dist" "$headline_qa" > "$headline_qa/qa.json"
```

Проверка записывает клавиатуру и эмулированное касание в normal и reduce, выделяет кадр акцента, проверяет возврат и переход по CTA. Обычный заголовок сохранён в кандидате, поскольку разбиение букв не помогает найти ближайший маршрут.
